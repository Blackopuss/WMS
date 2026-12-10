import { existsSync } from "node:fs";
import { userInfo } from "node:os";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

import { askHidden, closePrompts } from "./hidden-prompt.mjs";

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
  "Uso: npm run mod-c1:derechos [-- --personal <correo> [--aplicar]]\n" +
  "  Sin opciones solo muestra lo que se agregaría.\n" +
  "  --personal <correo>  confirma tu identidad (contraseña y código de dos pasos) de una cuenta de personal con rol de administración.\n" +
  "  --aplicar            escribe los derechos; exige --personal.";

function optionsOf(argv: readonly string[]) {
  let personal: string | null = null;
  let apply = false;
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index]!;
    if (value === "--aplicar") apply = true;
    else if (value === "--personal") {
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) return null;
      personal = next;
      index++;
    } else return null;
  }
  return { personal, apply };
}

const options = optionsOf(process.argv.slice(2));

const { db } = await import("@/server/db");
const {
  GRANTED_WITH_OPERATION,
  applyModulesGrantedWith,
  insertStatementOf,
  planModulesGrantedWith,
} = await import("@/platform/billing/granted-with");
const { confirmStaffAtCommandLine, discardStaffConfirmation } =
  await import("@/platform/staff/command-line");

const PROMPTS = {
  password: "Contraseña: ",
  code: "Código de dos pasos (o de recuperación): ",
} as const;

async function main(): Promise<number> {
  if (!options || (options.apply && !options.personal)) {
    console.error(
      options?.apply
        ? "Para escribir hace falta confirmar quién lo hace: agrega --personal <correo>."
        : USAGE,
    );
    return 1;
  }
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
  if (!options.personal) {
    console.log(
      "Solo se mostró. Para escribir, vuelve a correrlo con --personal <correo> --aplicar.",
    );
    return 0;
  }

  const confirmed = await confirmStaffAtCommandLine({
    email: options.personal,
    operation: GRANTED_WITH_OPERATION,
    ask: (field) => askHidden(PROMPTS[field]),
  });
  closePrompts();
  if (!confirmed.ok) {
    console.error(confirmed.message);
    return 1;
  }
  try {
    if (!options.apply) {
      console.log(
        "Identidad confirmada. No se escribió nada: para escribir agrega --aplicar.",
      );
      return 0;
    }
    const result = await applyModulesGrantedWith(planned, {
      baseKey: "inventory",
      confirmation: confirmed.confirmation,
      systemAccount: {
        name: userInfo().username,
        sudoUser: process.env.SUDO_USER ?? null,
      },
    });
    console.log(
      `Se agregaron ${result.inserted} derecho(s); ${result.skipped} ya existían. Bitácora de plataforma: ${result.correlationId}.`,
    );
    return 0;
  } catch (error) {
    console.error(
      error instanceof Error && error.name === "StaffConfirmationExpired"
        ? error.message
        : "La migración falló y se revirtió: no se agregó ningún derecho.",
    );
    return 1;
  } finally {
    await discardStaffConfirmation(confirmed.confirmation);
  }
}

try {
  process.exitCode = await main();
} finally {
  closePrompts();
  await db.$disconnect();
}
