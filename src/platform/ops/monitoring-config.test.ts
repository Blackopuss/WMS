import { describe, expect, it } from "vitest";
import { readMonitoringConfig } from "./monitoring-config";

describe("monitoring config", () => {
  it("is off without a driver", () => {
    expect(readMonitoringConfig({ NODE_ENV: "test" })).toEqual({
      driver: "off",
    });
  });

  it("reads region and instance from the metadata when not set", () => {
    const config = readMonitoringConfig({
      NODE_ENV: "production",
      MONITORING_DRIVER: "cloudwatch",
    });
    expect(config).toMatchObject({
      driver: "cloudwatch",
      region: null,
      instanceId: null,
      timeoutMs: 5000,
      cloudWatchEndpoint: null,
    });
    if (config.driver !== "cloudwatch") throw new Error("expected cloudwatch");
    expect(config.imdsEndpoint.href).toBe("http://169.254.169.254/");
  });

  it("refuses a bad driver, region, instance or timeout", () => {
    for (const env of [
      { MONITORING_DRIVER: "aws" },
      { MONITORING_DRIVER: "cloudwatch", MONITORING_REGION: "ohio" },
      { MONITORING_DRIVER: "cloudwatch", MONITORING_INSTANCE_ID: "i-XYZ" },
      { MONITORING_DRIVER: "cloudwatch", MONITORING_TIMEOUT_MS: "99999" },
    ]) {
      expect(readMonitoringConfig({ NODE_ENV: "test", ...env }).driver).toBe(
        "invalid",
      );
    }
  });

  it("accepts test endpoints only on the loopback and never in production", () => {
    const base = {
      MONITORING_DRIVER: "cloudwatch",
      MONITORING_IMDS_ENDPOINT: "http://127.0.0.1:9999",
    };
    expect(readMonitoringConfig({ NODE_ENV: "test", ...base }).driver).toBe(
      "cloudwatch",
    );
    expect(
      readMonitoringConfig({ NODE_ENV: "production", ...base }).driver,
    ).toBe("invalid");
    expect(
      readMonitoringConfig({
        NODE_ENV: "test",
        MONITORING_DRIVER: "cloudwatch",
        MONITORING_CLOUDWATCH_ENDPOINT: "http://monitoring.example.com",
      }).driver,
    ).toBe("invalid");
  });
});
