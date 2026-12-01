export const MAX_XML_BYTES = 1024 * 1024;
export const MAX_XML_DEPTH = 32;
export const MAX_XML_NODES = 100_000;
const MAX_ENTITY_LENGTH = 8;

export class XmlError extends Error {
  constructor(readonly reason: string) {
    super(`Malformed XML: ${reason}`);
    this.name = "XmlError";
  }
}

export type XmlNode = {
  name: string;
  children: XmlNode[];
  text: string;
};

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
    const nearby = text.slice(amp, amp + MAX_ENTITY_LENGTH);
    const semicolon = nearby.indexOf(";");
    const known =
      semicolon < 0 ? undefined : ENTITIES[nearby.slice(0, semicolon + 1)];
    if (known !== undefined) {
      out += known;
      at = amp + semicolon + 1;
    } else {
      out += "&";
      at = amp + 1;
    }
  }
  return out.trim();
}

function tagName(inside: string): string {
  let end = 0;
  while (end < inside.length) {
    const char = inside.charCodeAt(end);
    if (
      char === 32 ||
      char === 9 ||
      char === 10 ||
      char === 13 ||
      char === 47
    ) {
      break;
    }
    end += 1;
  }
  return inside.slice(0, end);
}

export function parseXml(xml: string): XmlNode {
  if (xml.length > MAX_XML_BYTES) throw new XmlError("too large");
  const root: XmlNode = { name: "", children: [], text: "" };
  const stack: XmlNode[] = [root];
  let nodes = 0;
  let at = 0;
  while (at < xml.length) {
    const open = xml.indexOf("<", at);
    const current = stack[stack.length - 1]!;
    if (open < 0) {
      current.text += xml.slice(at);
      break;
    }
    if (open > at) current.text += xml.slice(at, open);
    if (xml.startsWith("<?", open)) {
      const end = xml.indexOf("?>", open + 2);
      if (end < 0) throw new XmlError("unterminated declaration");
      at = end + 2;
      continue;
    }
    if (xml.startsWith("<!", open)) {
      const end = xml.indexOf(">", open + 2);
      if (end < 0) throw new XmlError("unterminated declaration");
      at = end + 1;
      continue;
    }
    const close = xml.indexOf(">", open + 1);
    if (close < 0) throw new XmlError("unterminated tag");
    const inside = xml.slice(open + 1, close);
    at = close + 1;
    if (inside.startsWith("/")) {
      const name = tagName(inside.slice(1));
      if (stack.length === 1 || current.name !== name) {
        throw new XmlError("unbalanced tag");
      }
      stack.pop();
      continue;
    }
    const name = tagName(inside);
    if (!name) throw new XmlError("empty tag");
    nodes += 1;
    if (nodes > MAX_XML_NODES) throw new XmlError("too many elements");
    const node: XmlNode = { name, children: [], text: "" };
    current.children.push(node);
    if (!inside.endsWith("/")) {
      if (stack.length > MAX_XML_DEPTH) throw new XmlError("too deep");
      stack.push(node);
    }
  }
  if (stack.length !== 1) throw new XmlError("unclosed tag");
  return root;
}

export function childrenNamed(node: XmlNode | null, name: string): XmlNode[] {
  return node ? node.children.filter((child) => child.name === name) : [];
}

export function firstChild(node: XmlNode | null, name: string): XmlNode | null {
  return childrenNamed(node, name)[0] ?? null;
}

export function textOf(node: XmlNode | null, name: string): string {
  const child = firstChild(node, name);
  return child ? decodeXmlText(child.text) : "";
}

export function membersOf(node: XmlNode | null, listName: string): XmlNode[] {
  return childrenNamed(firstChild(node, listName), "member");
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
  const response = firstChild(parseXml(xml), "GetMetricDataResponse");
  const result = firstChild(response, "GetMetricDataResult");
  const results = membersOf(result, "MetricDataResults").map((member) => {
    const timestamps = membersOf(member, "Timestamps").map((node) =>
      decodeXmlText(node.text),
    );
    const values = membersOf(member, "Values").map((node) =>
      decodeXmlText(node.text),
    );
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
      id: textOf(member, "Id"),
      label: textOf(member, "Label"),
      statusCode: textOf(member, "StatusCode"),
      points,
    };
  });
  return { results, nextToken: textOf(result, "NextToken") };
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
  const response = firstChild(parseXml(xml), "ListMetricsResponse");
  const result = firstChild(response, "ListMetricsResult");
  const metrics = membersOf(result, "Metrics").map((member) => ({
    namespace: textOf(member, "Namespace"),
    metricName: textOf(member, "MetricName"),
    dimensions: membersOf(member, "Dimensions").map((dimension) => ({
      name: textOf(dimension, "Name"),
      value: textOf(dimension, "Value"),
    })),
  }));
  return { metrics, nextToken: textOf(result, "NextToken") };
}

export function parseAwsError(xml: string): { code: string; message: string } {
  let root: XmlNode;
  try {
    root = parseXml(xml);
  } catch {
    return { code: "", message: "" };
  }
  const response =
    firstChild(root, "ErrorResponse") ?? firstChild(root, "Response");
  const error =
    firstChild(response, "Error") ??
    firstChild(firstChild(response, "Errors"), "Error");
  return {
    code: textOf(error, "Code")
      .replace(/[^A-Za-z0-9.]/g, "")
      .slice(0, 80),
    message: textOf(error, "Message").slice(0, 300),
  };
}
