import { describe, expect, it } from "vitest";
import {
  childElements,
  decodeXmlText,
  parseAwsError,
  parseGetMetricData,
  parseListMetrics,
} from "./aws-xml";

const METRIC_DATA = `<?xml version="1.0"?>
<GetMetricDataResponse xmlns="http://monitoring.amazonaws.com/doc/2010-08-01/">
  <GetMetricDataResult>
    <MetricDataResults>
      <member>
        <Timestamps>
          <member>2026-12-01T10:05:00Z</member>
          <member>2026-12-01T10:00:00Z</member>
        </Timestamps>
        <Values>
          <member>12.5</member>
          <member>3</member>
        </Values>
        <Id>cpu</Id>
        <Label>CPU &amp; algo</Label>
        <StatusCode>Complete</StatusCode>
      </member>
      <member>
        <Timestamps/>
        <Values/>
        <Id>mem</Id>
        <Label>mem_used_percent</Label>
        <StatusCode>Complete</StatusCode>
      </member>
    </MetricDataResults>
    <NextToken>abc</NextToken>
    <Messages/>
  </GetMetricDataResult>
  <ResponseMetadata><RequestId>r-1</RequestId></ResponseMetadata>
</GetMetricDataResponse>`;

describe("aws xml", () => {
  it("reads every metric with its points in order", () => {
    const parsed = parseGetMetricData(METRIC_DATA);
    expect(parsed.nextToken).toBe("abc");
    expect(parsed.results).toHaveLength(2);
    const [cpu, mem] = parsed.results;
    expect(cpu!.id).toBe("cpu");
    expect(cpu!.label).toBe("CPU & algo");
    expect(cpu!.statusCode).toBe("Complete");
    expect(cpu!.points.map((point) => point.value)).toEqual([3, 12.5]);
    expect(cpu!.points[0]!.at.toISOString()).toBe("2026-12-01T10:00:00.000Z");
    expect(mem!.points).toEqual([]);
  });

  it("does not take the id of a nested member", () => {
    expect(childElements("<a><a>x</a></a><a>y</a>", "a")).toEqual([
      "<a>x</a>",
      "y",
    ]);
  });

  it("ignores unknown entities and an unterminated element", () => {
    expect(decodeXmlText(" a &foo; b &lt; ")).toBe("a &foo; b <");
    expect(childElements("<a>sin cierre", "a")).toEqual([]);
  });

  it("reads the listed metrics with their dimensions", () => {
    const parsed =
      parseListMetrics(`<ListMetricsResponse><ListMetricsResult><Metrics>
      <member><Namespace>CWAgent</Namespace><MetricName>disk_used_percent</MetricName>
        <Dimensions>
          <member><Name>InstanceId</Name><Value>i-0123456789abcdef0</Value></member>
          <member><Name>path</Name><Value>/</Value></member>
        </Dimensions>
      </member>
    </Metrics></ListMetricsResult></ListMetricsResponse>`);
    expect(parsed.nextToken).toBe("");
    expect(parsed.metrics).toEqual([
      {
        namespace: "CWAgent",
        metricName: "disk_used_percent",
        dimensions: [
          { name: "InstanceId", value: "i-0123456789abcdef0" },
          { name: "path", value: "/" },
        ],
      },
    ]);
  });

  it("keeps only safe characters of an error code", () => {
    expect(
      parseAwsError(
        "<ErrorResponse><Error><Type>Sender</Type><Code>AccessDenied<x></Code><Message>No</Message></Error></ErrorResponse>",
      ),
    ).toEqual({ code: "AccessDeniedx", message: "No" });
  });
});
