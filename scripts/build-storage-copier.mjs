import { build } from "esbuild";

const output = process.argv[2];
if (!output) {
  console.error("Uso: node scripts/build-storage-copier.mjs <salida.mjs>");
  process.exit(2);
}

await build({
  entryPoints: ["scripts/storage-copy.mts"],
  outfile: output,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  tsconfig: "tsconfig.json",
  alias: { "server-only": "./scripts/server-only-stub.mjs" },
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: "warning",
});
console.log(`Copiador: ${output}`);
