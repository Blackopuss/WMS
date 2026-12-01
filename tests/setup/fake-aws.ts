import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";

export type FakeImds = {
  url: string;
  role: string | null;
  identity: { region: string; instanceId: string };
  credentials: {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken: string;
    expiration: Date;
  };
  requests: { method: string; path: string; status: number; token: boolean }[];
  issued: number;
  close(): Promise<void>;
};

export type FakeCloudWatchCall = {
  action: string;
  params: URLSearchParams;
  status: number;
  rawBody: string;
  authorization: string;
};

export type FakeCloudWatch = {
  url: string;
  region: string;
  calls: FakeCloudWatchCall[];
  respond(
    action: string,
    xml: string | ((params: URLSearchParams) => string),
  ): void;
  fail(status: number, code: string, times?: number): void;
  acceptCredentials(credentials: {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken: string;
  }): void;
  close(): Promise<void>;
};

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

function closer(server: Server): () => Promise<void> {
  return () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
}

function send(response: ServerResponse, status: number, body: string) {
  response.writeHead(status, { "content-type": "text/plain" });
  response.end(body);
}

export async function startFakeImds(
  options: {
    role?: string | null;
    region?: string;
    instanceId?: string;
  } = {},
): Promise<FakeImds> {
  const tokens = new Set<string>();
  const fake = {
    url: "",
    role: options.role === undefined ? "waresys-monitoreo" : options.role,
    identity: {
      region: options.region ?? "us-east-2",
      instanceId: options.instanceId ?? "i-013f6c72a826ac873",
    },
    credentials: {
      accessKeyId: `ASIA${randomBytes(8).toString("hex").toUpperCase()}`,
      secretAccessKey: randomBytes(20).toString("base64"),
      sessionToken: randomBytes(48).toString("base64"),
      expiration: new Date(Date.now() + 6 * 60 * 60 * 1000),
    },
    requests: [] as FakeImds["requests"],
    issued: 0,
  };
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    const token = String(request.headers["x-aws-ec2-metadata-token"] ?? "");
    const record = (status: number) =>
      fake.requests.push({
        method: request.method ?? "",
        path,
        status,
        token: token !== "",
      });
    if (path === "/latest/api/token") {
      const ttl = Number(
        request.headers["x-aws-ec2-metadata-token-ttl-seconds"],
      );
      if (
        request.method !== "PUT" ||
        !Number.isInteger(ttl) ||
        ttl < 1 ||
        ttl > 21600
      ) {
        record(400);
        return send(response, 400, "");
      }
      const value = randomBytes(24).toString("base64");
      tokens.add(value);
      record(200);
      return send(response, 200, value);
    }
    if (request.method !== "GET" || !tokens.has(token)) {
      record(401);
      return send(response, 401, "");
    }
    if (path === "/latest/meta-data/placement/region") {
      record(200);
      return send(response, 200, fake.identity.region);
    }
    if (path === "/latest/meta-data/instance-id") {
      record(200);
      return send(response, 200, fake.identity.instanceId);
    }
    const prefix = "/latest/meta-data/iam/security-credentials/";
    if (path === prefix) {
      if (!fake.role) {
        record(404);
        return send(response, 404, "");
      }
      record(200);
      return send(response, 200, fake.role);
    }
    if (fake.role && path === `${prefix}${fake.role}`) {
      fake.issued += 1;
      record(200);
      return send(
        response,
        200,
        JSON.stringify({
          Code: "Success",
          LastUpdated: new Date().toISOString(),
          Type: "AWS-HMAC",
          AccessKeyId: fake.credentials.accessKeyId,
          SecretAccessKey: fake.credentials.secretAccessKey,
          Token: fake.credentials.sessionToken,
          Expiration: fake.credentials.expiration.toISOString(),
        }),
      );
    }
    record(404);
    return send(response, 404, "");
  });
  fake.url = await listen(server);
  return Object.assign(fake, { close: closer(server) });
}

const hex = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");
const mac = (key: Buffer | string, data: string) =>
  createHmac("sha256", key).update(data).digest();

function encode(text: string): string {
  let out = "";
  for (const byte of Buffer.from(text, "utf8")) {
    const char = String.fromCharCode(byte);
    out += /[A-Za-z0-9\-_.~]/.test(char)
      ? char
      : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}

function verifySignature(
  request: IncomingMessage,
  body: Buffer,
  keys: { accessKeyId: string; secretAccessKey: string; sessionToken: string },
  region: string,
): string | null {
  const header = String(request.headers.authorization ?? "");
  const parts =
    /^AWS4-HMAC-SHA256 Credential=([^,]+), SignedHeaders=([^,]+), Signature=([0-9a-f]{64})$/.exec(
      header,
    );
  if (!parts) return "IncompleteSignature";
  const [access, day, scopeRegion, service, terminal] = parts[1]!.split("/");
  if (access !== keys.accessKeyId) return "InvalidClientTokenId";
  if (
    scopeRegion !== region ||
    service !== "monitoring" ||
    terminal !== "aws4_request"
  ) {
    return "SignatureDoesNotMatch";
  }
  const signed = parts[2]!.split(";");
  for (const needed of ["host", "x-amz-date", "x-amz-security-token"]) {
    if (!signed.includes(needed)) return "SignatureDoesNotMatch";
  }
  if (
    String(request.headers["x-amz-security-token"] ?? "") !== keys.sessionToken
  ) {
    return "UnrecognizedClientException";
  }
  const amzDate = String(request.headers["x-amz-date"] ?? "");
  if (!/^\d{8}T\d{6}Z$/.test(amzDate) || amzDate.slice(0, 8) !== day) {
    return "SignatureDoesNotMatch";
  }
  const values = new Map<string, string[]>();
  for (let i = 0; i < request.rawHeaders.length; i += 2) {
    const name = request.rawHeaders[i]!.toLowerCase();
    values.set(name, [
      ...(values.get(name) ?? []),
      request.rawHeaders[i + 1]!.trim().replace(/ +/g, " "),
    ]);
  }
  const canonical = [
    request.method,
    encode("/").replace("%2F", "/"),
    "",
    signed
      .map((name) => `${name}:${(values.get(name) ?? []).join(",")}\n`)
      .join(""),
    signed.join(";"),
    hex(body),
  ].join("\n");
  const toSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    `${day}/${region}/monitoring/aws4_request`,
    hex(canonical),
  ].join("\n");
  const key = mac(
    mac(mac(mac(`AWS4${keys.secretAccessKey}`, day!), region), "monitoring"),
    "aws4_request",
  );
  const expected = Buffer.from(
    createHmac("sha256", key).update(toSign).digest("hex"),
  );
  const got = Buffer.from(parts[3]!);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) {
    return "SignatureDoesNotMatch";
  }
  return null;
}

function errorXml(code: string): string {
  return `<ErrorResponse xmlns="http://monitoring.amazonaws.com/doc/2010-08-01/"><Error><Type>Sender</Type><Code>${code}</Code><Message>Fake ${code}</Message></Error><RequestId>fake</RequestId></ErrorResponse>`;
}

export async function startFakeCloudWatch(
  options: {
    region?: string;
  } = {},
): Promise<FakeCloudWatch> {
  const region = options.region ?? "us-east-2";
  const responses = new Map<
    string,
    string | ((params: URLSearchParams) => string)
  >();
  const failures: { status: number; code: string }[] = [];
  let keys = { accessKeyId: "", secretAccessKey: "", sessionToken: "" };
  const calls: FakeCloudWatchCall[] = [];
  const server = createServer(async (request, response) => {
    const body = await readBody(request);
    const rawBody = body.toString("utf8");
    const params = new URLSearchParams(rawBody);
    const action = params.get("Action") ?? "";
    const reply = (status: number, xml: string) => {
      calls.push({
        action,
        params,
        status,
        rawBody,
        authorization: String(request.headers.authorization ?? ""),
      });
      response.writeHead(status, { "content-type": "text/xml" });
      response.end(xml);
    };
    if (request.method !== "POST" || request.url !== "/") {
      return reply(400, errorXml("InvalidAction"));
    }
    if (params.get("Version") !== "2010-08-01") {
      return reply(400, errorXml("InvalidParameterValue"));
    }
    const problem = verifySignature(request, body, keys, region);
    if (problem) return reply(403, errorXml(problem));
    const failure = failures.shift();
    if (failure) return reply(failure.status, errorXml(failure.code));
    const answer = responses.get(action);
    if (!answer) return reply(400, errorXml("InvalidAction"));
    return reply(200, typeof answer === "string" ? answer : answer(params));
  });
  const url = await listen(server);
  return {
    url,
    region,
    calls,
    respond: (action, xml) => responses.set(action, xml),
    fail: (status, code, times = 1) => {
      for (let i = 0; i < times; i += 1) failures.push({ status, code });
    },
    acceptCredentials: (credentials) => {
      keys = credentials;
    },
    close: closer(server),
  };
}

export function metricDataXml(
  results: { id: string; points: { at: Date; value: number }[] }[],
): string {
  const members = results
    .map(
      (result) =>
        `<member><Timestamps>${result.points
          .map((point) => `<member>${point.at.toISOString()}</member>`)
          .join("")}</Timestamps><Values>${result.points
          .map((point) => `<member>${point.value}</member>`)
          .join(
            "",
          )}</Values><Id>${result.id}</Id><Label>${result.id}</Label><StatusCode>Complete</StatusCode></member>`,
    )
    .join("");
  return `<GetMetricDataResponse xmlns="http://monitoring.amazonaws.com/doc/2010-08-01/"><GetMetricDataResult><MetricDataResults>${members}</MetricDataResults><Messages/></GetMetricDataResult><ResponseMetadata><RequestId>fake</RequestId></ResponseMetadata></GetMetricDataResponse>`;
}

export function listMetricsXml(
  metrics: {
    namespace: string;
    metricName: string;
    dimensions: { name: string; value: string }[];
  }[],
): string {
  const members = metrics
    .map(
      (metric) =>
        `<member><Namespace>${metric.namespace}</Namespace><MetricName>${metric.metricName}</MetricName><Dimensions>${metric.dimensions
          .map(
            (dimension) =>
              `<member><Name>${dimension.name}</Name><Value>${dimension.value}</Value></member>`,
          )
          .join("")}</Dimensions></member>`,
    )
    .join("");
  return `<ListMetricsResponse xmlns="http://monitoring.amazonaws.com/doc/2010-08-01/"><ListMetricsResult><Metrics>${members}</Metrics></ListMetricsResult><ResponseMetadata><RequestId>fake</RequestId></ResponseMetadata></ListMetricsResponse>`;
}
