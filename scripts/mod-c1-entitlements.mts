import { existsSync } from "node:fs";
import { userInfo } from "node:os";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const serverOnly = pathToFileURL("scripts/server-only-stub.mjs").href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: serverOnly, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const apply = process.argv.includes("--aplicar");

const { db } = await import("@/server/db");
const { applyModulesGrantedWith, insertStatementOf, planModulesGrantedWith } =
  await import("@/platform/billing/granted-with");

async function main(): Promise<number> {
  const planned = await planModulesGrantedWith("inventory", [
    "warehouse",
    "analytics",
  ]);
  const companies = new Map<string, string>();
  for (const row of planned) {
    companies.set(row.organizationId, row.organizationName);
  }
  console.log(
    `Derechos por agregar: ${planned.length}, en ${companies.size} empresa(s).`,
  );
  for (const [id, name] of companies) {
    const rows = planned.filter((row) => row.organizationId === id);
    const until = rows[0]!.validUntil?.toISOString() ?? "sin fin";
    console.log(
      `  ${id} (${name}): ${rows.map((row) => row.key).join(", ")} hasta ${until}, suscripción ${rows[0]!.subscriptionId ?? "ninguna"}`,
    );
  }
  for (const row of planned) console.log(insertStatementOf(row));
  if (!apply) {
    console.log(
      "Solo se mostró. Para escribir, vuelve a correrlo con --aplicar.",
    );
    return 0;
  }
  const result = await applyModulesGrantedWith(planned, {
    baseKey: "inventory",
    systemAccount: {
      name: userInfo().username,
      sudoUser: process.env.SUDO_USER ?? null,
    },
  });
  console.log(
    `Se agregaron ${result.inserted} derecho(s); ${result.skipped} ya existían. Bitácora de plataforma: ${result.correlationId}.`,
  );
  return 0;
}

try {
  process.exitCode = await main();
} finally {
  await db.$disconnect();
}
