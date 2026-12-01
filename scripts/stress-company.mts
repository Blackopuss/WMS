import { existsSync } from "node:fs";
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

const USAGE =
  "Uso:\n" +
  "  almacen stress:company crear <correo de personal ADMIN> [personas=10]\n" +
  "  almacen stress:company desactivar <id de empresa> <correo de personal ADMIN>";

const [command, first, second] = process.argv.slice(2);

const { db } = await import("@/server/db");
const { DEMO_DATASET_KEYS, moduleRegistry } =
  await import("@/modules/registry");
const { createLoadTestCompany, disableLoadTestCompany } =
  await import("@/platform/billing/load-test");

async function main(): Promise<number> {
  if (command === "crear" && first) {
    const people = second === undefined ? 10 : Number(second);
    const result = await createLoadTestCompany(moduleRegistry, first, {
      people,
      datasets: DEMO_DATASET_KEYS,
    });
    if (!result.ok) {
      console.error(result.error);
      return 1;
    }
    console.log(`Empresa: ${result.organizationName}`);
    console.log(`Id de empresa: ${result.organizationId}`);
    console.log(`Titular (nadie entra con ella): ${result.ownerEmail}`);
    console.log("Cuentas:");
    for (const person of result.people) {
      console.log(`  ${person.email}  ${person.role}`);
    }
    console.log(`Contraseña de todas las cuentas: ${result.password}`);
    console.log(
      "Se muestra solo esta vez. Los datos de ejemplo los carga el worker en un par de minutos.",
    );
    return 0;
  }
  if (command === "desactivar" && first && second) {
    const result = await disableLoadTestCompany(first, second);
    if (!result.ok) {
      console.error(result.error);
      return 1;
    }
    console.log(
      `Se desactivaron ${result.disabled.length} cuentas` +
        (result.alreadyDisabled > 0
          ? ` (${result.alreadyDisabled} ya estaban desactivadas).`
          : "."),
    );
    for (const email of result.disabled) console.log(`  ${email}`);
    console.log(
      `Se cambió la contraseña de ${result.passwordsChanged} cuentas y se cerraron todas sus sesiones: la contraseña impresa ya no sirve.`,
    );
    return 0;
  }
  console.error(USAGE);
  return 1;
}

const code = await main();
await db.$disconnect();
process.exit(code);
