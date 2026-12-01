export const MAX_XML_BYTES = 1024 * 1024;

const ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&amp;": "&",
};

export function decodeXmlText(text: string): string {
  let out = "";
  let at = 0;
  while (at < text.length) {
    const amp = text.indexOf("&", at);
    if (amp < 0) {
      out += text.slice(at);
      break;
    }
    out += text.slice(at, amp);
    const end = text.indexOf(";", amp);
    const entity = end < 0 ? "" : text.slice(amp, end + 1);
    const known = ENTITIES[entity];
    if (known !== undefined) {
      out += known;
      at = end + 1;
    } else {
      out += "&";
      at = amp + 1;
    }
  }
  return out.trim();
}

export function childElements(xml: string, tag: string): string[] {
  const open = `<${tag}>`;
  const close = `</${tag}>`;
  const found: string[] = [];
  let at = 0;
  while (at < xml.length) {
    const start = xml.indexOf(open, at);
    if (start < 0) break;
    let depth = 1;
    let cursor = start + open.length;
    let innerEnd = -1;
    while (depth > 0) {
      const nextOpen = xml.indexOf(open, cursor);
      const nextClose = xml.indexOf(close, cursor);
      if (nextClose < 0) return found;
      if (nextOpen >= 0 && nextOpen < nextClose) {
        depth += 1;
        cursor = nextOpen + open.length;
      } else {
        depth -= 1;
        cursor = nextClose + close.length;
        if (depth === 0) innerEnd = nextClose;
      }
    }
    found.push(xml.slice(start + open.length, innerEnd));
    at = cursor;
  }
  return found;
}

export function firstElement(xml: string, tag: string): string | null {
  return childElements(xml, tag)[0] ?? null;
}

export function textOf(xml: string, tag: string): string {
  const inner = firstElement(xml, tag);
  return inner === null ? "" : decodeXmlText(inner);
}

export function membersOf(xml: string, listTag: string): string[] {
  const list = firstElement(xml, listTag);
  return list === null ? [] : childElements(list, "member");
}

export type MetricDataResult = {
  id: string;
  label: string;
  statusCode: string;
  points: { at: Date; value: number }[];
};

export function parseGetMetricData(xml: string): {
  results: MetricDataResult[];
  nextToken: string;
} {
  const result = firstElement(xml, "GetMetricDataResult") ?? "";
  const results = membersOf(result, "MetricDataResults").map((member) => {
    const ownLists = stripNested(member, ["Timestamps", "Values"]);
    const timestamps = membersOf(member, "Timestamps").map(decodeXmlText);
    const values = membersOf(member, "Values").map(decodeXmlText);
    const points: { at: Date; value: number }[] = [];
    const count = Math.min(timestamps.length, values.length);
    for (let i = 0; i < count; i += 1) {
      const at = new Date(timestamps[i]!);
      const value = Number(values[i]);
      if (!Number.isNaN(at.getTime()) && Number.isFinite(value)) {
        points.push({ at, value });
      }
    }
    points.sort((a, b) => a.at.getTime() - b.at.getTime());
    return {
      id: textOf(ownLists, "Id"),
      label: textOf(ownLists, "Label"),
      statusCode: textOf(ownLists, "StatusCode"),
      points,
    };
  });
  return {
    results,
    nextToken: textOf(stripNested(result, ["MetricDataResults"]), "NextToken"),
  };
}

export type ListedMetric = {
  namespace: string;
  metricName: string;
  dimensions: { name: string; value: string }[];
};

export function parseListMetrics(xml: string): {
  metrics: ListedMetric[];
  nextToken: string;
} {
  const result = firstElement(xml, "ListMetricsResult") ?? "";
  const metrics = membersOf(result, "Metrics").map((member) => {
    const own = stripNested(member, ["Dimensions"]);
    return {
      namespace: textOf(own, "Namespace"),
      metricName: textOf(own, "MetricName"),
      dimensions: membersOf(member, "Dimensions").map((dimension) => ({
        name: textOf(dimension, "Name"),
        value: textOf(dimension, "Value"),
      })),
    };
  });
  return {
    metrics,
    nextToken: textOf(stripNested(result, ["Metrics"]), "NextToken"),
  };
}

export function parseAwsError(xml: string): { code: string; message: string } {
  const error = firstElement(xml, "Error") ?? "";
  return {
    code: textOf(error, "Code")
      .replace(/[^A-Za-z0-9.]/g, "")
      .slice(0, 80),
    message: textOf(error, "Message").slice(0, 300),
  };
}

function stripNested(xml: string, tags: readonly string[]): string {
  let out = xml;
  for (const tag of tags) {
    const open = `<${tag}>`;
    const close = `</${tag}>`;
    for (const inner of childElements(out, tag)) {
      out = out.replace(`${open}${inner}${close}`, "");
    }
  }
  return out;
}
