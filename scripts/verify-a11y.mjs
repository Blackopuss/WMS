// Accessibility, small screens and error messages of the main flows (PIL-07).
// Needs `npm run dev` (or `next start`) running and the demo account
// (`npm run db:seed`). Usage: npm run verify:a11y
//   UI_BASE_URL   other address (default http://localhost:3000)
//   UI_BROWSER    browser channel (default msedge; "chromium" for the bundled one)
//
// For every screen, in a phone and a desktop: axe-core (WCAG 2.1 A/AA) with
// no serious or critical violations, no horizontal overflow, every keyboard
// stop with a visible focus indicator and touch targets of at least 44 px on
// the phone. For the main forms: sending them empty moves the focus to the
// first error, which says what is wrong and is linked to its field.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { chromium } from "playwright";

import { totpCode, totpStep } from "./totp.mjs";

process.loadEnvFile?.(".env.local");
const BASE = process.env.UI_BASE_URL ?? "http://localhost:3000";
const DEMO = {
  email: process.env.DEMO_EMAIL ?? "demo@almacen.test",
  password: process.env.DEMO_PASSWORD ?? "",
  totpSecret: process.env.DEMO_TOTP_SECRET ?? "",
};
if (!DEMO.password || !DEMO.totpSecret) {
  console.error(
    "Falta DEMO_PASSWORD o DEMO_TOTP_SECRET: corre npm run env:setup y npm run db:seed.",
  );
  process.exit(1);
}
const AXE = readFileSync(
  createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  "utf8",
);

/** Screens of the app, in the order a new person meets them. */
const SCREENS = [
  "/inicio",
  "/inventario",
  "/inventario/nuevo",
  "/inventario/sin-acomodar",
  "/inventario/por-caducar",
  "/inventario/rastrear",
  "/inventario/tarimas",
  "/inventario/tarimas/armar",
  "/inventario/tarimas/mover",
  "/movimientos",
  "/movimientos/entrada",
  "/movimientos/salida-rapida",
  "/inventario/importar",
  "/inventario/exportar",
  "/conteos",
  // WMS-55: cycle count programs and inventory accuracy.
  "/conteos/programas",
  "/conteos/programas/nuevo",
  "/conteos/exactitud",
  // WMS-32: warehouse indicators.
  "/inventario/indicadores",
  // WMS-34: dashboards (comparison by warehouse; with one warehouse it
  // falls back to the indicators of the active one).
  "/inventario/indicadores?vista=almacenes",
  "/tareas?vista=open&persona=nadie",
  "/inventario/reubicaciones",
  "/tareas",
  "/tareas/nueva",
  "/recepcion",
  "/pedidos",
  "/pedidos/nuevo",
  "/pedidos/importar",
  // WMS-28: production orders and starting one.
  "/produccion",
  "/produccion/nueva",
  // WMS-16: shipments and putting one together.
  "/pedidos/embarques",
  "/pedidos/embarques/nuevo",
  // WMS-17: customer returns and registering one.
  "/pedidos/devoluciones",
  "/pedidos/devoluciones/nueva",
  // WMS-25: picking waves and starting one.
  "/pedidos/olas",
  "/pedidos/olas/nueva",
  // WMS-19: transfers between warehouses and starting one.
  "/movimientos/traslados",
  "/movimientos/traslados/nuevo",
  // WMS-23/24: replenishment rules and adding one.
  "/inventario/reposicion",
  "/inventario/reposicion/nueva",
  "/configuracion/operacion",
  // WMS-43: the setup guide, whole and with its settings open.
  "/configuracion/inicial",
  "/configuracion/inicial?paso=operacion",
  // WMS-58: custom fields of products, locations and suppliers.
  "/configuracion/campos",
  "/configuracion/almacenes",
  // WMS-42: equipment of the warehouse, its types and registering one.
  "/configuracion/equipos-del-almacen",
  "/configuracion/equipos-del-almacen/tipos",
  "/configuracion/equipos-del-almacen/nuevo",
  "/compras",
  "/compras/proveedores",
  "/compras/ordenes/nueva",
  "/compras/solicitudes",
  "/compras/solicitudes/nueva",
  // WMS-39: notices of the bell, what the person receives, and incidents.
  "/avisos",
  "/configuracion/avisos",
  "/incidencias",
  "/incidencias/nueva",
  "/configuracion",
  "/ubicaciones",
  "/ubicaciones/niveles",
  // WMS-26: labels of the locations.
  "/ubicaciones/etiquetas",
  "/configuracion/equipo",
  "/configuracion/plan",
  // WMS-56: requests to authorize and the rules of the company.
  "/aprobaciones",
  "/aprobaciones?vista=mias",
  "/configuracion/aprobaciones",
  // WMS-64: automation rules (list and the form of a new one).
  "/configuracion/automatizaciones",
  "/configuracion/automatizaciones/nueva",
  // WMS-38: shared terminals and the person's PIN.
  "/configuracion/terminales",
  "/configuracion/pin",
  // WMS-60: API keys and webhook destinations.
  "/configuracion/api",
  // WMS-78A: access and Configuración screens that were missing.
  "/configuracion/accesos",
  "/configuracion/bitacora",
  "/configuracion/procesos",
  "/configuracion/procesos/inventory.shipment",
  "/configuracion/defectos",
  // WMS-90: transfer of the company (the demo account is its titular).
  "/configuracion/titularidad",
  "/configuracion/soporte",
  "/configuracion/soporte?vista=cerrados",
  "/configuracion/soporte/nuevo",
  "/no-existe-esta-pagina",
  // WMS-78B (operación de almacén): screens of the area not listed above.
  "/tareas?vista=available",
  "/tareas?vista=open",
  "/tareas?vista=closed",
  "/inventario/bajas",
  "/inventario/por-inspeccionar",
  "/inventario/en-restauracion",
  "/inventario/importar/salidas",
  "/movimientos/salida",
  "/movimientos/reubicar",
  "/movimientos/ajuste",
  "/movimientos/saldo-inicial",
  // WMS-78C (Compras, Producción y Calidad): screens of the area not listed above.
  "/compras?estado=borrador",
  "/compras/sugerencias",
  "/compras/reportes",
  "/compras/reportes?vista=proveedores",
  "/produccion?estado=all",
  "/produccion/solicitudes",
  "/produccion/solicitudes/nueva",
  "/produccion/reproceso/nuevo",
  // WMS-29: how the lots produced are named.
  "/configuracion/lotes-de-produccion",
  // WMS-66: the global search, empty, with results and with none.
  "/buscar",
  "/buscar?q=a",
  "/buscar?q=sin-resultado-wms66",
  // WMS-87: the two lists of stock that waits for a decision.
  "/inventario/por-inspeccionar",
  "/inventario/en-restauracion",
  // WMS-87: the list filtered by the state of the stock (folded filter open).
  "/inventario?existencias=DAMAGED",
  // WMS-30B: the verifications of Calidad.
  "/calidad/verificaciones",
  "/calidad/verificaciones?vista=closed",
  "/produccion/indicadores",
  "/produccion/indicadores?periodo=90",
  "/calidad/indicadores",
];
/** Screens before signing in. */
// WMS-35: the offline page (shown by the service worker) is public too.
const PUBLIC = [
  // WMS-77: the public site.
  "/",
  "/funciones",
  "/precios",
  "/nosotros",
  "/privacidad",
  "/terminos",
  "/ingresar",
  // WMS-38: «¿Quién eres?» (on a browser that is not a terminal it says so).
  "/terminal",
  "/registro",
  "/recuperar-contrasena",
  "/sin-conexion",
  // WMS-78A: the other screens before signing in, and a missing page.
  "/restablecer-contrasena",
  "/verifica-tu-correo",
  "/invitacion",
  "/no-existe-esta-pagina",
  // WMS-88: the page to stop notices by mail, with an invented link and,
  // when given (scripts/verify-unsubscribe-links.mts), a working and an
  // expired one. Opening it changes nothing.
  `/baja-de-avisos?t=00000000-0000-4000-8000-000000000000.${"A".repeat(43)}`,
  ...[
    process.env.VERIFY_UNSUBSCRIBE_VALID,
    process.env.VERIFY_UNSUBSCRIBE_EXPIRED,
  ]
    .filter(Boolean)
    .map((token) => `/baja-de-avisos?t=${encodeURIComponent(token)}`),
];

/** Forms sent empty: the focus must land on a described, invalid field. */
const FORMS = [
  { path: "/inventario/nuevo", submit: "Guardar producto" },
  { path: "/compras/proveedores/nuevo", submit: "Guardar proveedor" },
  { path: "/ingresar", submit: "Iniciar sesión", signedOut: true },
  // WMS-78B (operación de almacén): forms of the area.
  { path: "/pedidos/nuevo", submit: "Crear pedido" },
  { path: "/incidencias/nueva", submit: "Reportar" },
  { path: "/conteos/programas/nuevo", submit: "Crear programa" },
  { path: "/inventario/reposicion/nueva", submit: "Guardar regla" },
  // WMS-78C (Compras, Producción y Calidad): forms of the area.
  // Needs two suppliers or more: with one, the form chooses it and an empty
  // send starts an order (the sample data of `db:seed:ejemplo` has two).
  { path: "/compras/ordenes/nueva", submit: "Empezar orden" },
  { path: "/configuracion/defectos", submit: "Agregar" },
  // WMS-90: needs another active member (`db:seed:ejemplo` adds two).
  { path: "/configuracion/titularidad", submit: "Ofrecer la empresa" },
  { path: "/configuracion/soporte/nuevo", submit: "Enviar ticket" },
];

let failures = 0;
const check = (ok, label, detail = "") => {
  if (!ok) failures++;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${label}${!ok && detail ? `\n      ${detail}` : ""}`,
  );
};

const browser = await chromium.launch({
  channel: process.env.UI_BROWSER ?? "msedge",
});

async function signedIn(viewport) {
  const context = await browser.newContext({
    viewport,
    isMobile: viewport.width < 600,
    hasTouch: viewport.width < 600,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/ingresar`, { waitUntil: "networkidle" });
  await page.fill("#email", DEMO.email);
  await page.fill("#password", DEMO.password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await page.waitForURL("**/verificar-codigo**", { timeout: 30000 });
  // A code used seconds ago is refused: take the next step's.
  await page.fill("#code", totpCode(DEMO.totpSecret, totpStep() + 1));
  await page.getByRole("button", { name: "Verificar" }).click();
  await page.waitForURL(/\/(inicio|acepta-terminos)/, { timeout: 60000 });
  return page;
}

/** axe-core on the current page: serious and critical violations. */
async function axe(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
      // The development indicator of Next is not part of the app.
      exclude: [["nextjs-portal"]],
    });
    return result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map(
        (v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(" ")}`,
      );
  });
}

/**
 * Walks the page with Tab: every stop must show a focus indicator (outline
 * or ring) and be on screen. Returns the stops that fail.
 */
async function keyboard(page, stops = 40) {
  await page.evaluate(() => document.activeElement?.blur());
  const bad = [];
  const seen = new Set();
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const rect = el.getBoundingClientRect();
      const drawsRing = (node) => {
        if (!node) return false;
        const look = getComputedStyle(node);
        return (
          (look.outlineStyle !== "none" && parseFloat(look.outlineWidth) > 0) ||
          (look.boxShadow && look.boxShadow !== "none")
        );
      };
      const ownLabel =
        el instanceof HTMLInputElement &&
        (el.type === "checkbox" || el.type === "radio")
          ? el.closest("label")
          : null;
      const ring = drawsRing(el) || drawsRing(ownLabel);
      const name =
        el.getAttribute("aria-label") ||
        el.textContent?.trim().slice(0, 40) ||
        el.getAttribute("name") ||
        el.tagName.toLowerCase();
      return {
        key: `${el.tagName}|${name}|${Math.round(rect.top)}`,
        name,
        ring: Boolean(ring),
        visible: rect.width > 0 && rect.height > 0,
      };
    });
    if (!stop || seen.has(stop.key)) break;
    seen.add(stop.key);
    if (!stop.ring || !stop.visible) bad.push(stop.name);
  }
  return bad;
}

/** Visible interactive elements smaller than 44 px (phone only). */
async function smallTargets(page) {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "main a, main button, main input, main select, nav a, nav button",
      ),
    ]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        if (
          el.closest("p, li, td, dd") &&
          el.tagName === "A" &&
          r.height >= 20
        ) {
          // A link inside a sentence is a text link: WCAG 2.5.8 exception.
          return false;
        }
        if (el.type === "radio" || el.type === "checkbox") return false;
        return r.height < 44;
      })
      .map(
        (el) =>
          el.getAttribute("aria-label") ||
          el.textContent?.trim().slice(0, 30) ||
          el.tagName,
      ),
  );
}

const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

try {
  for (const viewport of [
    { name: "móvil", width: 375, height: 812 },
    { name: "escritorio", width: 1280, height: 800 },
  ]) {
    const mobile = viewport.width < 600;

    // Before signing in.
    {
      const context = await browser.newContext({
        viewport,
        isMobile: mobile,
        hasTouch: mobile,
      });
      const page = await context.newPage();
      for (const path of PUBLIC) {
        await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
        const violations = await axe(page);
        check(
          violations.length === 0,
          `${viewport.name}: ${path} sin fallas graves de accesibilidad`,
          violations.join("; "),
        );
        check(
          (await overflow(page)) <= 0,
          `${viewport.name}: ${path} sin desbordamiento`,
        );
        const bad = await keyboard(page);
        check(
          bad.length === 0,
          `${viewport.name}: ${path} foco visible con teclado`,
          bad.join(", "),
        );
      }
      await context.close();
    }

    const page = await signedIn(viewport);
    for (const path of SCREENS) {
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const violations = await axe(page);
      check(
        violations.length === 0,
        `${viewport.name}: ${path} sin fallas graves de accesibilidad`,
        violations.join("; "),
      );
      check(
        (await overflow(page)) <= 0,
        `${viewport.name}: ${path} sin desbordamiento`,
      );
      const bad = await keyboard(page);
      check(
        bad.length === 0,
        `${viewport.name}: ${path} foco visible con teclado`,
        bad.join(", "),
      );
      if (mobile) {
        const small = await smallTargets(page);
        check(
          small.length === 0,
          `${viewport.name}: ${path} objetivos táctiles ≥ 44 px`,
          small.join(", "),
        );
      }
    }

    // The detail screens of what exists: the first product, order, count and lot.
    for (const [list, pattern, suffix] of [
      ["/inventario", /^\/inventario\/[0-9a-f-]{36}$/],
      // WMS-26: the labels of a product.
      ["/inventario", /^\/inventario\/[0-9a-f-]{36}$/, "/etiquetas"],
      ["/compras", /^\/compras\/ordenes\/[0-9a-f-]{36}$/],
      ["/conteos", /^\/conteos\/[0-9a-f-]{36}$/],
      // WMS-21: the card of a lot about to expire.
      ["/inventario/por-caducar", /^\/inventario\/lotes\/[0-9a-f-]{36}$/],
      // WMS-15: an order waiting to be packed, and its packing screen.
      ["/pedidos?estado=por-empacar", /^\/pedidos\/[0-9a-f-]{36}$/],
      ["/pedidos?estado=por-empacar", /^\/pedidos\/[0-9a-f-]{36}$/, "/empaque"],
      // WMS-16: a shipment, with what leaves.
      ["/pedidos/embarques", /^\/pedidos\/embarques\/[0-9a-f-]{36}$/],
      // WMS-17: a customer return, with what is still in inspection.
      ["/pedidos/devoluciones", /^\/pedidos\/devoluciones\/[0-9a-f-]{36}$/],
      // WMS-19: a transfer, with its next step.
      ["/movimientos/traslados", /^\/movimientos\/traslados\/[0-9a-f-]{36}$/],
      // WMS-25: a picking wave, with what comes next.
      ["/pedidos/olas", /^\/tareas\/olas\/[0-9a-f-]{36}$/],
      // WMS-40: a person of the team, with their sessions.
      ["/configuracion/equipo", /^\/configuracion\/equipo\/[0-9a-f-]{36}$/],
      // WMS-78A: a person's access history, a warehouse and a terminal.
      [
        "/configuracion/equipo",
        /^\/configuracion\/equipo\/[0-9a-f-]{36}$/,
        "/accesos",
      ],
      [
        "/configuracion/almacenes",
        /^\/configuracion\/almacenes\/[0-9a-f-]{36}$/,
      ],
      [
        "/configuracion/terminales",
        /^\/configuracion\/terminales\/[0-9a-f-]{36}$/,
      ],
      // WMS-78B (operación de almacén): more details of the area.
      ["/tareas?vista=available", /^\/tareas\/[0-9a-f-]{36}$/],
      ["/inventario", /^\/inventario\/[0-9a-f-]{36}$/, "/editar"],
      ["/inventario", /^\/inventario\/[0-9a-f-]{36}$/, "/estado"],
      ["/inventario", /^\/inventario\/[0-9a-f-]{36}$/, "/desechar"],
      ["/incidencias", /^\/incidencias\/[0-9a-f-]{36}$/],
      ["/conteos/programas", /^\/conteos\/programas\/[0-9a-f-]{36}$/],
      ["/inventario/tarimas", /^\/inventario\/tarimas\/[0-9a-f-]{36}$/],
      ["/inventario/reposicion", /^\/inventario\/reposicion\/[0-9a-f-]{36}$/],
      // WMS-78C (Compras, Producción y Calidad): details of the area.
      ["/compras/proveedores", /^\/compras\/proveedores\/[0-9a-f-]{36}$/],
      ["/compras/solicitudes", /^\/compras\/solicitudes\/[0-9a-f-]{36}$/],
      ["/produccion", /^\/produccion\/[0-9a-f-]{36}$/],
      [
        "/produccion/solicitudes?estado=all",
        /^\/produccion\/solicitudes\/[0-9a-f-]{36}$/,
      ],
      ["/inventario?q=KIT-001", /^\/inventario\/[0-9a-f-]{36}$/, "/receta"],
      [
        "/inventario?q=KIT-001",
        /^\/inventario\/[0-9a-f-]{36}$/,
        "/receta/versiones",
      ],
      ["/inventario?q=KIT-001", /^\/inventario\/[0-9a-f-]{36}$/, "/inspeccion"],
      // WMS-87: the steps of a process (a stage that waits for someone).
      ["/tareas", /^\/procesos\/[0-9a-f-]{36}(\?etapa=[0-9a-f-]{36})?$/],
      // WMS-87: the card of the product, with its recipe and inspection blocks.
      ["/inventario?q=KIT-001", /^\/inventario\/[0-9a-f-]{36}$/],
      // WMS-29: reporting production and the scrap of material of an order.
      ["/produccion", /^\/produccion\/[0-9a-f-]{36}$/, "/reportar"],
      ["/produccion", /^\/produccion\/[0-9a-f-]{36}$/, "/merma"],
      // WMS-31: the reconciliation and the close of an order.
      ["/produccion", /^\/produccion\/[0-9a-f-]{36}$/, "/cerrar"],
      // WMS-30B: starting a verification from the tray, and one verification.
      ["/inventario/por-inspeccionar", /^\/calidad\/verificar\?/],
      ["/calidad/verificaciones", /^\/calidad\/verificaciones\/[0-9a-f-]{36}$/],
      // WMS-79: a released order (with its block «Producción» when it
      // waits for production).
      ["/pedidos?estado=RELEASED", /^\/pedidos\/[0-9a-f-]{36}$/],
    ]) {
      await page.goto(`${BASE}${list}`, { waitUntil: "networkidle" });
      const hrefs = await page.$$eval("main a", (links) =>
        links.map((a) => a.getAttribute("href") ?? ""),
      );
      const found = hrefs.find((href) => pattern.test(href));
      if (!found) continue;
      const detail = `${found}${suffix ?? ""}`;
      await page.goto(`${BASE}${detail}`, { waitUntil: "networkidle" });
      const violations = await axe(page);
      check(
        violations.length === 0,
        `${viewport.name}: detalle de ${list}${suffix ?? ""} sin fallas graves de accesibilidad`,
        violations.join("; "),
      );
      check(
        (await overflow(page)) <= 0,
        `${viewport.name}: detalle de ${list}${suffix ?? ""} sin desbordamiento`,
      );
      const bad = await keyboard(page);
      check(
        bad.length === 0,
        `${viewport.name}: detalle de ${list}${suffix ?? ""} foco visible con teclado`,
        bad.join(", "),
      );
      if (mobile) {
        const small = await smallTargets(page);
        check(
          small.length === 0,
          `${viewport.name}: detalle de ${list}${suffix ?? ""} objetivos táctiles ≥ 44 px`,
          small.join(", "),
        );
      }
    }

    // WMS-85: an archived warehouse (only if the company has one) and its
    // «Reactivar almacén» confirmation.
    await page.goto(`${BASE}/configuracion/almacenes`, {
      waitUntil: "networkidle",
    });
    const archivedHref = await page
      .locator('section[aria-labelledby="archivados"] a')
      .first()
      .getAttribute("href", { timeout: 1000 })
      .catch(() => null);
    if (archivedHref) {
      await page.goto(`${BASE}${archivedHref}`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Reactivar almacén" }).click();
      await page.getByRole("dialog").waitFor();
      const violations = await axe(page);
      check(
        violations.length === 0,
        `${viewport.name}: almacén archivado y su confirmación sin fallas graves de accesibilidad`,
        violations.join("; "),
      );
      check(
        (await overflow(page)) <= 0,
        `${viewport.name}: confirmación de «Reactivar almacén» sin desbordamiento`,
      );
      await page.keyboard.press("Escape");
    }

    // Forms sent empty: the error is said, linked and focused.
    for (const form of FORMS) {
      const target = form.signedOut
        ? await (await browser.newContext({ viewport })).newPage()
        : page;
      await target.goto(`${BASE}${form.path}`, { waitUntil: "networkidle" });
      await target.getByRole("button", { name: form.submit }).click();
      await target.waitForTimeout(1500);
      const focused = await target.evaluate(() => {
        const el = document.activeElement;
        const ids = (el?.getAttribute("aria-describedby") ?? "")
          .split(" ")
          .filter(Boolean);
        const said = ids
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .join(" ");
        const alert =
          document.querySelector('[role="alert"]')?.textContent?.trim() ?? "";
        return {
          invalid: el?.getAttribute("aria-invalid") === "true",
          said,
          alert,
          // The browser's own check (required): it focuses and announces.
          native:
            el instanceof HTMLInputElement &&
            !el.validity.valid &&
            el.validationMessage.length > 0,
        };
      });
      check(
        (focused.invalid && focused.said.length > 0) ||
          focused.alert.length > 0 ||
          focused.native,
        `${viewport.name}: ${form.path} vacío lleva el foco al error y lo explica`,
        JSON.stringify(focused),
      );
      if (form.signedOut) await target.context().close();
    }
    await page.context().close();
  }
} finally {
  await browser.close();
}

console.log(
  failures === 0 ? "\nTodo pasó." : `\n${failures} comprobaciones fallaron.`,
);
process.exit(failures === 0 ? 0 : 1);
