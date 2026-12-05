import { registerHooks } from "node:module";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const serverOnly = pathToFileURL("scripts/server-only-stub.mjs").href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: serverOnly, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

if (!process.argv.includes("--without-registry")) {
  await import("@/modules/registry");
}
const { getEntitlements, setEntitlementClock } =
  await import("@/platform/entitlements");
const { db } = await import("@/server/db");

let shift = 0;
setEntitlementClock(() => Date.now() + shift);

const reply = (answer: object) =>
  process.stdout.write(`${JSON.stringify(answer)}\n`);

reply({ ready: true, pid: process.pid });
for await (const line of createInterface({ input: process.stdin })) {
  const command = JSON.parse(line) as {
    op: "state" | "advance" | "stop";
    organizationId?: string;
    module?: string;
    ms?: number;
  };
  if (command.op === "stop") break;
  try {
    if (command.op === "advance") {
      shift += command.ms ?? 0;
      reply({ ok: true });
    } else {
      const entitlements = await getEntitlements(command.organizationId ?? "");
      reply({
        ok: true,
        state: entitlements.moduleState(command.module ?? ""),
      });
    }
  } catch (error) {
    reply({
      ok: false,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}
await db.$disconnect();
