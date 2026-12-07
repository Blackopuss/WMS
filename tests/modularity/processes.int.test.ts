import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";

import { afterAll, afterEach, describe, expect, it } from "vitest";

import { moduleRegistry } from "@/modules/registry";
import { activateModule, deactivateModule } from "@/platform/billing";
import {
  ENTITLEMENT_CACHE_MS,
  getEntitlements,
  invalidateEntitlements,
} from "@/platform/entitlements";
import { db } from "@/server";

import { companyWith, staffUser } from "../setup/modules";

type Answer = { ok?: boolean; state?: string; error?: string; ready?: boolean };

type Probe = {
  pid: number;
  ask(command: object): Promise<Answer>;
  stop(): Promise<void>;
};

const probes: Probe[] = [];

async function startProbe(...flags: string[]): Promise<Probe> {
  const child: ChildProcessWithoutNullStreams = spawn(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "tests/modularity/entitlement-probe.mts",
      ...flags,
    ],
    { env: process.env, stdio: ["pipe", "pipe", "pipe"] },
  );
  let errors = "";
  child.stderr.on("data", (chunk) => (errors += String(chunk)));
  const waiting: ((answer: Answer) => void)[] = [];
  const pending: Answer[] = [];
  createInterface({ input: child.stdout }).on("line", (line) => {
    const answer = JSON.parse(line) as Answer;
    const next = waiting.shift();
    if (next) next(answer);
    else pending.push(answer);
  });
  const exited = new Promise<void>((resolve) =>
    child.on("exit", () => resolve()),
  );
  const next = () =>
    new Promise<Answer>((resolve, reject) => {
      const ready = pending.shift();
      if (ready) return resolve(ready);
      const timer = setTimeout(
        () => reject(new Error(`probe did not answer: ${errors}`)),
        60_000,
      );
      waiting.push((answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
    });
  expect(await next()).toMatchObject({ ready: true });
  const probe: Probe = {
    pid: child.pid ?? 0,
    ask: (command) => {
      child.stdin.write(`${JSON.stringify(command)}\n`);
      return next();
    },
    stop: async () => {
      child.stdin.write(`${JSON.stringify({ op: "stop" })}\n`);
      child.stdin.end();
      await exited;
    },
  };
  probes.push(probe);
  return probe;
}

afterEach(async () => {
  invalidateEntitlements();
  await Promise.all(probes.splice(0).map((probe) => probe.stop()));
});
afterAll(() => db.$disconnect());

const stateHere = async (organizationId: string, moduleId: string) =>
  (await getEntitlements(organizationId)).moduleState(moduleId);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const change = async (organizationId: string, moduleId: string) => ({
  organizationId,
  moduleId,
  actorUserId: await staffUser(),
});

describe("rights seen from two server processes", () => {
  it("a dependency that ends by date stops the dependent in both processes at that moment, with no invalidation and with the cache warm", async () => {
    const actor = await companyWith([
      "inventory",
      "warehouse",
      "production",
      "quality",
    ]);
    const other = await startProbe();
    expect(other.pid).not.toBe(process.pid);
    const productionEnds = new Date(Date.now() + 4_000);
    const inventoryEnds = new Date(Date.now() + 8_000);
    const set = await activateModule(moduleRegistry, {
      ...(await change(actor.organizationId, "production")),
      validUntil: productionEnds,
    });
    expect(set.ok).toBe(true);
    const base = await activateModule(moduleRegistry, {
      ...(await change(actor.organizationId, "inventory")),
      validUntil: inventoryEnds,
    });
    expect(base.ok).toBe(true);

    const ask = { op: "state", organizationId: actor.organizationId };
    for (const moduleId of ["quality", "warehouse"]) {
      expect(await other.ask({ ...ask, module: moduleId })).toMatchObject({
        state: "active",
      });
      expect(await stateHere(actor.organizationId, moduleId)).toBe("active");
    }

    await wait(productionEnds.getTime() - Date.now() + 300);

    expect(await other.ask({ ...ask, module: "production" })).toMatchObject({
      state: "read_only",
    });
    expect(await other.ask({ ...ask, module: "quality" })).toMatchObject({
      state: "active",
    });
    expect(await stateHere(actor.organizationId, "quality")).toBe("active");

    await wait(inventoryEnds.getTime() - Date.now() + 300);

    for (const moduleId of ["inventory", "warehouse", "quality"]) {
      expect(
        await other.ask({ ...ask, module: moduleId }),
        moduleId,
      ).toMatchObject({
        state: "read_only",
      });
      expect(await stateHere(actor.organizationId, moduleId), moduleId).toBe(
        "read_only",
      );
    }
  }, 120_000);

  it("a change made by hand in one process reaches the other only when its cache expires (E-58): never later than ENTITLEMENT_CACHE_MS", async () => {
    const actor = await companyWith(["inventory", "purchasing"]);
    const other = await startProbe();
    const ask = {
      op: "state",
      organizationId: actor.organizationId,
      module: "purchasing",
    };
    expect(await other.ask(ask)).toMatchObject({ state: "active" });

    const removed = await deactivateModule(
      moduleRegistry,
      await change(actor.organizationId, "purchasing"),
    );
    expect(removed.ok).toBe(true);
    expect(await stateHere(actor.organizationId, "purchasing")).toBe(
      "read_only",
    );
    expect(await other.ask(ask)).toMatchObject({ state: "active" });

    await other.ask({ op: "advance", ms: ENTITLEMENT_CACHE_MS });
    expect(await other.ask(ask)).toMatchObject({ state: "read_only" });

    const given = await activateModule(
      moduleRegistry,
      await change(actor.organizationId, "purchasing"),
    );
    expect(given.ok).toBe(true);
    expect(await stateHere(actor.organizationId, "purchasing")).toBe("active");
    expect(await other.ask(ask)).toMatchObject({ state: "read_only" });
    await other.ask({ op: "advance", ms: ENTITLEMENT_CACHE_MS });
    expect(await other.ask(ask)).toMatchObject({ state: "active" });
  }, 120_000);

  it("a process that did not load the modules refuses to evaluate rights instead of ignoring the dependencies", async () => {
    const actor = await companyWith(["inventory", "production", "quality"]);
    const other = await startProbe("--without-registry");
    expect(
      await other.ask({
        op: "state",
        organizationId: actor.organizationId,
        module: "quality",
      }),
    ).toEqual({ ok: false, error: "ModuleDependenciesNotDeclaredError" });
  }, 120_000);
});
