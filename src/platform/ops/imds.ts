import { MonitoringError, sendRequest } from "./aws-http";

export type InstanceCredentials = {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  expiresAt: number;
};

export type InstanceIdentity = { region: string; instanceId: string };

export const IMDS_TOKEN_TTL_SECONDS = 21_600;
const TOKEN_REFRESH_BEFORE_MS = 30 * 60 * 1000;
const CREDENTIALS_REFRESH_BEFORE_MS = 5 * 60 * 1000;
const MAX_IMDS_BYTES = 16 * 1024;
const ROLE_NAME = /^[\w+=,.@-]{1,128}$/;

type Cache = {
  endpoint: string;
  token?: { value: string; expiresAt: number };
  credentials?: InstanceCredentials;
  identity?: InstanceIdentity;
  pending?: Promise<InstanceCredentials>;
};

let cache: Cache | null = null;

export function resetInstanceMetadataCache(): void {
  cache = null;
}

function cacheFor(endpoint: URL): Cache {
  if (!cache || cache.endpoint !== endpoint.href) {
    cache = { endpoint: endpoint.href };
  }
  return cache;
}

async function fetchToken(
  endpoint: URL,
  timeoutMs: number,
  now: number,
): Promise<string> {
  const own = cacheFor(endpoint);
  if (own.token && own.token.expiresAt - TOKEN_REFRESH_BEFORE_MS > now) {
    return own.token.value;
  }
  const answer = await sendRequest({
    operation: "imds-token",
    url: new URL("/latest/api/token", endpoint),
    method: "PUT",
    headers: {
      "x-aws-ec2-metadata-token-ttl-seconds": String(IMDS_TOKEN_TTL_SECONDS),
    },
    timeoutMs,
    maxBytes: MAX_IMDS_BYTES,
  });
  if (answer.status !== 200) {
    throw new MonitoringError(
      "imds-token",
      answer.status,
      "",
      answer.status >= 500,
    );
  }
  const value = answer.body.toString("utf8").trim();
  if (!value || value.length > 4096) {
    throw new MonitoringError("imds-token", answer.status, "EmptyToken", false);
  }
  own.token = { value, expiresAt: now + IMDS_TOKEN_TTL_SECONDS * 1000 };
  return value;
}

async function readMetadata(
  endpoint: URL,
  path: string,
  operation: string,
  timeoutMs: number,
  now: number,
): Promise<string> {
  const token = await fetchToken(endpoint, timeoutMs, now);
  const answer = await sendRequest({
    operation,
    url: new URL(path, endpoint),
    method: "GET",
    headers: { "x-aws-ec2-metadata-token": token },
    timeoutMs,
    maxBytes: MAX_IMDS_BYTES,
  });
  if (answer.status === 401) {
    const own = cacheFor(endpoint);
    delete own.token;
  }
  if (answer.status === 404) {
    throw new MonitoringError(operation, 404, "NoInstanceRole", false);
  }
  if (answer.status !== 200) {
    throw new MonitoringError(
      operation,
      answer.status,
      "",
      answer.status >= 500,
    );
  }
  return answer.body.toString("utf8").trim();
}

export async function instanceIdentity(
  endpoint: URL,
  timeoutMs: number,
  now = Date.now(),
): Promise<InstanceIdentity> {
  const own = cacheFor(endpoint);
  if (own.identity) return own.identity;
  const region = await readMetadata(
    endpoint,
    "/latest/meta-data/placement/region",
    "imds-region",
    timeoutMs,
    now,
  );
  const instanceId = await readMetadata(
    endpoint,
    "/latest/meta-data/instance-id",
    "imds-instance",
    timeoutMs,
    now,
  );
  own.identity = { region, instanceId };
  return own.identity;
}

async function loadCredentials(
  endpoint: URL,
  timeoutMs: number,
  now: number,
): Promise<InstanceCredentials> {
  const listing = await readMetadata(
    endpoint,
    "/latest/meta-data/iam/security-credentials/",
    "imds-role",
    timeoutMs,
    now,
  );
  const role = listing.split("\n")[0]?.trim() ?? "";
  if (!ROLE_NAME.test(role)) {
    throw new MonitoringError("imds-role", null, "NoInstanceRole", false);
  }
  const raw = await readMetadata(
    endpoint,
    `/latest/meta-data/iam/security-credentials/${encodeURIComponent(role)}`,
    "imds-credentials",
    timeoutMs,
    now,
  );
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new MonitoringError(
      "imds-credentials",
      null,
      "MalformedCredentials",
      false,
    );
  }
  const accessKeyId = parsed.AccessKeyId;
  const secretAccessKey = parsed.SecretAccessKey;
  const sessionToken = parsed.Token;
  const expiresAt = Date.parse(String(parsed.Expiration ?? ""));
  if (
    parsed.Code !== "Success" ||
    typeof accessKeyId !== "string" ||
    typeof secretAccessKey !== "string" ||
    typeof sessionToken !== "string" ||
    !accessKeyId ||
    !secretAccessKey ||
    !sessionToken ||
    Number.isNaN(expiresAt)
  ) {
    throw new MonitoringError(
      "imds-credentials",
      null,
      "MalformedCredentials",
      false,
    );
  }
  return { accessKeyId, secretAccessKey, sessionToken, expiresAt };
}

export async function instanceCredentials(
  endpoint: URL,
  timeoutMs: number,
  now = Date.now(),
): Promise<InstanceCredentials> {
  const own = cacheFor(endpoint);
  if (
    own.credentials &&
    own.credentials.expiresAt - CREDENTIALS_REFRESH_BEFORE_MS > now
  ) {
    return own.credentials;
  }
  if (!own.pending) {
    own.pending = loadCredentials(endpoint, timeoutMs, now)
      .then((credentials) => {
        own.credentials = credentials;
        return credentials;
      })
      .finally(() => {
        own.pending = undefined;
      });
  }
  return own.pending;
}
