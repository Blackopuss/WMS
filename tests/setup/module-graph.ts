import { beforeAll } from "vitest";

beforeAll(async () => {
  const { declareInstalledModules } = await import("./installed-modules");
  declareInstalledModules();
});
