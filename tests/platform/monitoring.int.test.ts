import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { newId } from "@/lib";
import { getServerMonitoring } from "@/platform/ops";
import { resetMonitoringCaches } from "@/platform/ops/monitoring";
import { db } from "@/server";
import {
  listMetricsXml,
  metricDataXml,
  startFakeCloudWatch,
  startFakeImds,
  type FakeCloudWatch,
  type FakeImds,
} from "../setup/fake-aws";

type Role = "ADMIN" | "SUPPORT" | "BILLING" | "VIEWER";
const stamp = Date.now();
let counter = 0;
const ENV_KEYS = [
  "MONITORING_DRIVER",
  "MONITORING_REGION",
  "MONITORING_INSTANCE_ID",
  "MONITORING_TIMEOUT_MS",
  "MONITORING_IMDS_ENDPOINT",
  "MONITORING_CLOUDWATCH_ENDPOINT",
] as const;
const saved = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]]),
);

async function staffRow(role: Role | null): Promise<string> {
  counter += 1;
  const user = await db.user.create({
    data: {
      id: newId(),
      name: `Monitoreo ${counter}`,
      email: `monitoreo.${stamp}.${counter}@example.test`,
      emailVerified: true,
    },
  });
  if (role) await db.platformStaff.create({ data: { userId: user.id, role } });
  return user.id;
}

let imds: FakeImds;
let cloudWatch: FakeCloudWatch;
let admin: string;
const now = new Date();

function points(count: number, value: (index: number) => number) {
  const end = Math.floor(now.getTime() / 300_000) * 300_000;
  return Array.from({ length: count }, (_, index) => ({
    at: new Date(end - (count - 1 - index) * 300_000),
    value: value(index),
  }));
}

function useFakes() {
  process.env.MONITORING_DRIVER = "cloudwatch";
  process.env.MONITORING_IMDS_ENDPOINT = imds.url;
  process.env.MONITORING_CLOUDWATCH_ENDPOINT = cloudWatch.url;
  process.env.MONITORING_TIMEOUT_MS = "2000";
  delete process.env.MONITORING_REGION;
  delete process.env.MONITORING_INSTANCE_ID;
}

beforeAll(async () => {
  admin = await staffRow("ADMIN");
});

beforeEach(async () => {
  resetMonitoringCaches();
  imds = await startFakeImds();
  cloudWatch = await startFakeCloudWatch();
  cloudWatch.acceptCredentials({
    accessKeyId: imds.credentials.accessKeyId,
    secretAccessKey: imds.credentials.secretAccessKey,
    sessionToken: imds.credentials.sessionToken,
  });
  cloudWatch.respond("ListMetrics", listMetricsXml([]));
  cloudWatch.respond(
    "GetMetricData",
    metricDataXml([
      { id: "cpu", points: points(3, (i) => 10 + i) },
      { id: "netin", points: points(3, () => 307_200) },
      { id: "netout", points: points(3, () => 153_600) },
      { id: "status", points: points(3, () => 0) },
    ]),
  );
});

afterEach(async () => {
  await imds.close();
  await cloudWatch.close();
  vi.restoreAllMocks();
});

afterAll(async () => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  resetMonitoringCaches();
  await db.$disconnect();
});

describe("server monitoring (WMS-109)", () => {
  it("is off by default and calls nobody", async () => {
    for (const key of ENV_KEYS) delete process.env[key];
    const view = await getServerMonitoring(admin, "3", now);
    expect(view.state).toBe("off");
    if (view.state !== "off") throw new Error("expected off");
    expect(view.requirements.length).toBeGreaterThan(0);
    expect(imds.requests).toEqual([]);
    expect(cloudWatch.calls).toEqual([]);
  });

  it("says what is wrong with the configuration without calling AWS", async () => {
    useFakes();
    process.env.MONITORING_REGION = "ohio";
    const view = await getServerMonitoring(admin, "3", now);
    expect(view).toEqual({
      state: "invalid",
      problem: "MONITORING_REGION no es una región de AWS",
    });
    expect(imds.requests).toEqual([]);
  });

  it("reads the series with temporary credentials of the instance role", async () => {
    useFakes();
    const view = await getServerMonitoring(admin, "3", now);
    if (view.state !== "ok") throw new Error(`expected ok, got ${view.state}`);
    expect(view.region).toBe("us-east-2");
    expect(view.instanceId).toBe("i-013f6c72a826ac873");
    expect(view.periodSeconds).toBe(300);
    expect(view.agent).toBe(false);
    expect(view.series.map((series) => series.kind)).toEqual([
      "cpu",
      "network_in",
      "network_out",
      "status",
    ]);
    const cpu = view.series.find((series) => series.kind === "cpu")!;
    expect(cpu.points.map((point) => point.value)).toEqual([10, 11, 12]);
    const networkIn = view.series.find(
      (series) => series.kind === "network_in",
    )!;
    expect(networkIn.points[0]!.value).toBe(1);
    expect(imds.requests[0]).toMatchObject({
      method: "PUT",
      path: "/latest/api/token",
    });
    expect(imds.requests.slice(1).every((request) => request.token)).toBe(true);
    const metricCall = cloudWatch.calls.find(
      (call) => call.action === "GetMetricData",
    )!;
    expect(metricCall.status).toBe(200);
    expect(
      metricCall.params.get(
        "MetricDataQueries.member.1.MetricStat.Metric.Namespace",
      ),
    ).toBe("AWS/EC2");
    expect(
      metricCall.params.get(
        "MetricDataQueries.member.1.MetricStat.Metric.Dimensions.member.1.Value",
      ),
    ).toBe("i-013f6c72a826ac873");
    expect(
      metricCall.params.get("MetricDataQueries.member.1.MetricStat.Period"),
    ).toBe("300");
    expect(cloudWatch.calls.map((call) => call.action).sort()).toEqual([
      "GetMetricData",
      "ListMetrics",
      "ListMetrics",
    ]);
  });

  it("adds memory and the root disk when CloudWatch Agent publishes them", async () => {
    useFakes();
    const instance = { name: "InstanceId", value: "i-013f6c72a826ac873" };
    cloudWatch.respond("ListMetrics", (params) =>
      params.get("MetricName") === "mem_used_percent"
        ? listMetricsXml([
            {
              namespace: "CWAgent",
              metricName: "mem_used_percent",
              dimensions: [instance],
            },
          ])
        : listMetricsXml([
            {
              namespace: "CWAgent",
              metricName: "disk_used_percent",
              dimensions: [instance, { name: "path", value: "/boot" }],
            },
            {
              namespace: "CWAgent",
              metricName: "disk_used_percent",
              dimensions: [instance, { name: "path", value: "/" }],
            },
          ]),
    );
    cloudWatch.respond(
      "GetMetricData",
      metricDataXml([
        { id: "cpu", points: points(2, () => 5) },
        { id: "mem", points: points(2, () => 61.5) },
        { id: "disk", points: points(2, () => 40) },
      ]),
    );
    const view = await getServerMonitoring(admin, "24", now);
    if (view.state !== "ok") throw new Error(`expected ok, got ${view.state}`);
    expect(view.agent).toBe(true);
    expect(view.periodSeconds).toBe(900);
    const disk = view.series.find((series) => series.kind === "disk")!;
    expect(disk.detail).toBe("/");
    expect(
      view.series.find((series) => series.kind === "memory")!.points[0]!.value,
    ).toBe(61.5);
    const metricCall = cloudWatch.calls.find(
      (call) => call.action === "GetMetricData",
    )!;
    expect(
      metricCall.params.get(
        "MetricDataQueries.member.6.MetricStat.Metric.Dimensions.member.2.Value",
      ),
    ).toBe("/");
  });

  it("keeps the view a minute and the credentials until they expire", async () => {
    useFakes();
    await getServerMonitoring(admin, "3", now);
    await getServerMonitoring(admin, "3", new Date(now.getTime() + 30_000));
    expect(
      cloudWatch.calls.filter((call) => call.action === "GetMetricData"),
    ).toHaveLength(1);
    await getServerMonitoring(admin, "3", new Date(now.getTime() + 61_000));
    expect(
      cloudWatch.calls.filter((call) => call.action === "GetMetricData"),
    ).toHaveLength(2);
    expect(imds.issued).toBe(1);
  });

  it("makes a single query when several visits arrive at once", async () => {
    useFakes();
    const views = await Promise.all(
      Array.from({ length: 5 }, () => getServerMonitoring(admin, "3", now)),
    );
    expect(views.every((view) => view.state === "ok")).toBe(true);
    expect(
      cloudWatch.calls.filter((call) => call.action === "GetMetricData"),
    ).toHaveLength(1);
    expect(
      cloudWatch.calls.filter((call) => call.action === "ListMetrics"),
    ).toHaveLength(2);
    expect(imds.issued).toBe(1);
  });

  it("says CloudWatch answered something unreadable", async () => {
    useFakes();
    cloudWatch.respond(
      "ListMetrics",
      "<ListMetricsResponse><ListMetricsResult>",
    );
    const view = await getServerMonitoring(admin, "3", now);
    if (view.state !== "error") throw new Error("expected error");
    expect(view.code).toBe("MalformedResponse");
  });

  it("explains a missing instance role without credentials in the answer", async () => {
    useFakes();
    imds.role = null;
    const view = await getServerMonitoring(admin, "3", now);
    expect(view.state).toBe("error");
    if (view.state !== "error") throw new Error("expected error");
    expect(view.code).toBe("NoInstanceRole");
    expect(cloudWatch.calls).toEqual([]);
  });

  it("explains a denied read and never leaks the credentials", async () => {
    useFakes();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    cloudWatch.fail(403, "AccessDenied", 4);
    const view = await getServerMonitoring(admin, "3", now);
    if (view.state !== "error") throw new Error("expected error");
    expect(view.code).toBe("AccessDenied");
    const shown = JSON.stringify(view);
    const logged = JSON.stringify([...warn.mock.calls, ...info.mock.calls]);
    for (const secret of [
      imds.credentials.secretAccessKey,
      imds.credentials.sessionToken,
      imds.credentials.accessKeyId,
    ]) {
      expect(shown).not.toContain(secret);
      expect(logged).not.toContain(secret);
    }
    expect(logged).not.toContain("AWS4-HMAC-SHA256");
  });

  it("is refused by CloudWatch when the signature does not match", async () => {
    useFakes();
    cloudWatch.acceptCredentials({
      accessKeyId: imds.credentials.accessKeyId,
      secretAccessKey: "otra-clave",
      sessionToken: imds.credentials.sessionToken,
    });
    const view = await getServerMonitoring(admin, "3", now);
    if (view.state !== "error") throw new Error("expected error");
    expect(view.code).toBe("SignatureDoesNotMatch");
  });

  it("retries once when CloudWatch answers a server error", async () => {
    useFakes();
    cloudWatch.fail(503, "ServiceUnavailable", 1);
    const view = await getServerMonitoring(admin, "3", now);
    expect(view.state).toBe("ok");
  });

  it("asks for new credentials after AWS says they expired", async () => {
    useFakes();
    cloudWatch.fail(403, "ExpiredToken", 2);
    const first = await getServerMonitoring(admin, "3", now);
    if (first.state !== "error") throw new Error("expected error");
    expect(first.code).toBe("ExpiredToken");
    const second = await getServerMonitoring(
      admin,
      "3",
      new Date(now.getTime() + 16_000),
    );
    expect(second.state).toBe("ok");
    expect(imds.issued).toBe(2);
  });

  it("uses the fixed region and instance without reading them from the metadata", async () => {
    useFakes();
    process.env.MONITORING_REGION = "us-east-2";
    process.env.MONITORING_INSTANCE_ID = "i-0123456789abcdef0";
    const view = await getServerMonitoring(admin, "3", now);
    if (view.state !== "ok") throw new Error("expected ok");
    expect(view.instanceId).toBe("i-0123456789abcdef0");
    expect(
      imds.requests.some((request) => request.path.includes("instance-id")),
    ).toBe(false);
  });

  it.each([
    ["ADMIN", true],
    ["SUPPORT", true],
    ["VIEWER", true],
    ["BILLING", false],
    [null, false],
  ] as const)("lets %s see it: %s", async (role, allowed) => {
    useFakes();
    const viewer = await staffRow(role);
    const view = await getServerMonitoring(viewer, "3", now);
    if (allowed) {
      expect(view.state).toBe("ok");
      return;
    }
    expect(view).toEqual({ state: "forbidden" });
    expect(cloudWatch.calls).toEqual([]);
    const denial = await db.platformAuditEvent.findFirst({
      where: {
        actorUserId: viewer,
        action: "console.permission_denied",
        targetId: "console.health.read",
      },
    });
    expect(denial).not.toBeNull();
  });
});
