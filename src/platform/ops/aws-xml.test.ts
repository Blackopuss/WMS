import { describe, expect, it } from "vitest";
import {
  MAX_XML_BYTES,
  XmlError,
  decodeXmlText,
  parseAwsError,
  parseGetMetricData,
  parseListMetrics,
  parseXml,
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

  it("keeps nested members apart from their parent", () => {
    const root = parseXml("<a><b><b>x</b></b><b>y</b></a>");
    const a = root.children[0]!;
    expect(a.children.map((child) => child.name)).toEqual(["b", "b"]);
    expect(a.children[0]!.children[0]!.text).toBe("x");
    expect(a.children[1]!.text).toBe("y");
  });

  it("ignores unknown entities and refuses unbalanced markup", () => {
    expect(decodeXmlText(" a &foo; b &lt; ")).toBe("a &foo; b <");
    expect(() => parseXml("<a>sin cierre")).toThrow(XmlError);
    expect(() => parseXml("<a><b></a></b>")).toThrow(XmlError);
  });

  it("refuses deep nesting right away instead of walking it", () => {
    const count = 110_000;
    const deep = "<member>".repeat(count) + "</member>".repeat(count);
    const started = performance.now();
    expect(() => parseXml(deep)).toThrow(XmlError);
    expect(() => parseGetMetricData(deep)).toThrow(XmlError);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("stays linear on large inputs within the limit", () => {
    const ampersands = "&".repeat(1_000_000);
    let started = performance.now();
    expect(decodeXmlText(ampersands)).toHaveLength(1_000_000);
    expect(performance.now() - started).toBeLessThan(500);
    const member = "<member>1</member>";
    const values = member.repeat(
      Math.floor((MAX_XML_BYTES - 400) / member.length / 2),
    );
    const flat = `<GetMetricDataResponse><GetMetricDataResult><MetricDataResults><member><Timestamps>${values}</Timestamps><Values>${values}</Values><Id>cpu</Id></member></MetricDataResults></GetMetricDataResult></GetMetricDataResponse>`;
    started = performance.now();
    const parsed = parseGetMetricData(flat);
    expect(parsed.results[0]!.points.length).toBeGreaterThan(20_000);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(() => parseXml("x".repeat(MAX_XML_BYTES + 1))).toThrow(XmlError);
    expect(() => parseXml(`<r>${"<a/>".repeat(100_001)}</r>`)).toThrow(
      XmlError,
    );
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
        "<ErrorResponse><Error><Type>Sender</Type><Code>Access Denied&amp;!</Code><Message>No</Message></Error></ErrorResponse>",
      ),
    ).toEqual({ code: "AccessDenied", message: "No" });
    expect(parseAwsError("<ErrorResponse><Error>")).toEqual({
      code: "",
      message: "",
    });
  });
});
