import { amzDateOf, sha256Hex, signV4 } from "@/platform/files";

import { MonitoringError, sendRequest } from "./aws-http";
import {
  MAX_XML_BYTES,
  parseAwsError,
  parseGetMetricData,
  parseListMetrics,
  type ListedMetric,
  type MetricDataResult,
  XmlError,
} from "./aws-xml";
import type { InstanceCredentials } from "./imds";

export const CLOUDWATCH_API_VERSION = "2010-08-01";
const ATTEMPTS = 2;
const MAX_PAGES = 3;

export type CloudWatchTarget = {
  endpoint: URL;
  region: string;
  credentials: InstanceCredentials;
  timeoutMs: number;
};

export type MetricQuery = {
  id: string;
  namespace: string;
  metricName: string;
  dimensions: { name: string; value: string }[];
  stat: "Average" | "Sum" | "Maximum";
  periodSeconds: number;
};

function formBody(pairs: [string, string][]): string {
  return pairs
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    )
    .join("&");
}

function readResponse<T>(
  operation: string,
  parse: (xml: string) => T,
): (xml: string) => T {
  return (xml) => {
    try {
      return parse(xml);
    } catch (error) {
      if (error instanceof XmlError) {
        throw new MonitoringError(operation, 200, "MalformedResponse", false);
      }
      throw error;
    }
  };
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function call(
  target: CloudWatchTarget,
  operation: string,
  params: [string, string][],
): Promise<string> {
  const body = formBody([
    ["Action", operation],
    ["Version", CLOUDWATCH_API_VERSION],
    ...params,
  ]);
  let lastError: MonitoringError | null = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const amzDate = amzDateOf(new Date());
    const headers: Record<string, string> = {
      host: target.endpoint.host,
      "content-type": "application/x-www-form-urlencoded; charset=utf-8",
      "x-amz-date": amzDate,
      "x-amz-security-token": target.credentials.sessionToken,
    };
    const signature = signV4({
      method: "POST",
      path: "/",
      headers,
      payloadHash: sha256Hex(body),
      region: target.region,
      service: "monitoring",
      amzDate,
      credentials: target.credentials,
    });
    try {
      const answer = await sendRequest({
        operation,
        url: new URL("/", target.endpoint),
        method: "POST",
        headers: {
          ...headers,
          authorization: signature.authorization,
          "content-length": String(Buffer.byteLength(body)),
        },
        body,
        timeoutMs: target.timeoutMs,
        maxBytes: MAX_XML_BYTES,
      });
      if (answer.status === 200) return answer.body.toString("utf8");
      const { code } = parseAwsError(answer.body.toString("utf8"));
      const retriable = answer.status === 429 || answer.status >= 500;
      lastError = new MonitoringError(
        operation,
        answer.status,
        code,
        retriable,
      );
    } catch (error) {
      if (!(error instanceof MonitoringError)) throw error;
      lastError = error;
    }
    if (!lastError.retriable || attempt === ATTEMPTS) throw lastError;
    await sleep(200 * attempt);
  }
  throw lastError ?? new MonitoringError(operation, null, "Unknown", false);
}

export async function getMetricData(
  target: CloudWatchTarget,
  queries: readonly MetricQuery[],
  from: Date,
  to: Date,
): Promise<MetricDataResult[]> {
  const base: [string, string][] = [
    ["StartTime", from.toISOString()],
    ["EndTime", to.toISOString()],
    ["ScanBy", "TimestampAscending"],
  ];
  queries.forEach((query, index) => {
    const prefix = `MetricDataQueries.member.${index + 1}`;
    base.push(
      [`${prefix}.Id`, query.id],
      [`${prefix}.ReturnData`, "true"],
      [`${prefix}.MetricStat.Metric.Namespace`, query.namespace],
      [`${prefix}.MetricStat.Metric.MetricName`, query.metricName],
      [`${prefix}.MetricStat.Period`, String(query.periodSeconds)],
      [`${prefix}.MetricStat.Stat`, query.stat],
    );
    query.dimensions.forEach((dimension, at) => {
      base.push(
        [
          `${prefix}.MetricStat.Metric.Dimensions.member.${at + 1}.Name`,
          dimension.name,
        ],
        [
          `${prefix}.MetricStat.Metric.Dimensions.member.${at + 1}.Value`,
          dimension.value,
        ],
      );
    });
  });
  const merged = new Map<string, MetricDataResult>();
  let nextToken = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = nextToken
      ? [...base, ["NextToken", nextToken] as [string, string]]
      : base;
    const parsed = readResponse(
      "GetMetricData",
      parseGetMetricData,
    )(await call(target, "GetMetricData", params));
    for (const result of parsed.results) {
      const known = merged.get(result.id);
      if (known) known.points.push(...result.points);
      else merged.set(result.id, result);
    }
    nextToken = parsed.nextToken;
    if (!nextToken) break;
  }
  for (const result of merged.values()) {
    result.points.sort((a, b) => a.at.getTime() - b.at.getTime());
  }
  return [...merged.values()];
}

export async function listMetrics(
  target: CloudWatchTarget,
  filter: {
    namespace: string;
    metricName: string;
    dimensions: { name: string; value: string }[];
  },
): Promise<ListedMetric[]> {
  const base: [string, string][] = [
    ["Namespace", filter.namespace],
    ["MetricName", filter.metricName],
  ];
  filter.dimensions.forEach((dimension, at) => {
    base.push(
      [`Dimensions.member.${at + 1}.Name`, dimension.name],
      [`Dimensions.member.${at + 1}.Value`, dimension.value],
    );
  });
  const found: ListedMetric[] = [];
  let nextToken = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = nextToken
      ? [...base, ["NextToken", nextToken] as [string, string]]
      : base;
    const parsed = readResponse(
      "ListMetrics",
      parseListMetrics,
    )(await call(target, "ListMetrics", params));
    found.push(...parsed.metrics);
    nextToken = parsed.nextToken;
    if (!nextToken) break;
  }
  return found;
}
