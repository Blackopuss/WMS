// Browser checks for the design system (BAS-12): keyboard focus, dialog
// focus management, touch targets, horizontal overflow and screenshots.
// Usage: start `npm run dev`, then `npm run verify:ui` (uses installed Edge).
import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";

import { totpCode, totpStep } from "./totp.mjs";

const BASE = process.env.UI_BASE_URL ?? "http://localhost:3000";

// Protected screens need the local demo account (npm run db:seed).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const DEMO = {
  email: process.env.DEMO_EMAIL ?? "demo@almacen.test",
  password: process.env.DEMO_PASSWORD ?? "",
  // The demo account is a titular: MFA is on (PLT-08B).
  totpSecret: process.env.DEMO_TOTP_SECRET ?? "",
};
if (!DEMO.password || !DEMO.totpSecret) {
  console.error(
    "Falta DEMO_PASSWORD o DEMO_TOTP_SECRET: corre npm run env:setup y npm run db:seed.",
  );
  process.exit(1);
}

/**
 * Browser context without the Next.js dev indicator: it only exists in
 * development and can sit on top of controls (e.g. the mobile header).
 */
async function newContext(browser, options) {
  const context = await browser.newContext(options);
  await context.addInitScript(() => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.addEventListener("DOMContentLoaded", () =>
      document.head.appendChild(style),
    );
  });
  return context;
}

async function newPage(browser, options) {
  return (await newContext(browser, options)).newPage();
}

/**
 * A fresh MFA code for the demo account. Each code works once, so every
 * sign-in uses a new 30-second step (the current one or the next, both
 * accepted), waiting when both were already used.
 */
let lastStep = 0;
async function nextDemoCode(page) {
  const step = Math.max(totpStep(), lastStep + 1);
  while (step > totpStep() + 1) await page.waitForTimeout(1000);
  lastStep = step;
  return totpCode(DEMO.totpSecret, step);
}

/** Enters the MFA code on /verificar-codigo; false if it must start over. */
async function enterDemoCode(page, target) {
  await page.waitForURL("**/verificar-codigo**", { timeout: 20000 });
  await page.fill("#code", await nextDemoCode(page));
  await page.getByRole("button", { name: "Verificar" }).click();
  const done = page.waitForURL(`**${target}`, { timeout: 20000 });
  const restart = page.getByRole("link", { name: "Volver a iniciar sesión" });
  await Promise.race([done, restart.waitFor({ timeout: 20000 })]);
  return new URL(page.url()).pathname === target;
}

/** New browser context signed in through the real sign-in form + MFA. */
async function signedInPage(browser, viewport, options = {}) {
  const context = await newContext(browser, { viewport, ...options });
  const page = await context.newPage();
  // A run right after another may hit a code used seconds ago: retry once.
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto(`${BASE}/ingresar`, { waitUntil: "networkidle" });
    await page.fill("#email", DEMO.email);
    await page.fill("#password", DEMO.password);
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    if (await enterDemoCode(page, "/inicio")) return page;
  }
  throw new Error("No se pudo entrar con la cuenta demo.");
}
const OUT = "qa/screenshots";
mkdirSync(OUT, { recursive: true });

let failures = 0;
const check = (ok, label) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
};

const browser = await chromium.launch({
  channel: process.env.UI_BROWSER ?? "msedge",
});
try {
  for (const viewport of [
    { name: "mobile", width: 375, height: 812 },
    { name: "desktop", width: 1280, height: 800 },
  ]) {
    const page = await newPage(browser, { viewport });
    await page.goto(`${BASE}/sistema-visual`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400); // let the entry animation finish

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    check(
      overflow <= 0,
      `${viewport.name}: no horizontal scroll (${overflow}px)`,
    );

    if (viewport.name === "mobile") {
      const small = await page.$$eval(
        "main button:not([disabled])",
        (buttons) =>
          buttons
            .map((b) => ({
              text: b.textContent?.trim(),
              ...b.getBoundingClientRect().toJSON(),
            }))
            .filter((r) => r.height < 44 || r.width < 44),
      );
      check(
        small.length === 0,
        `mobile: buttons ≥ 44×44 (${JSON.stringify(small)})`,
      );
    }

    // Keyboard: every focus stop shows a visible indicator.
    const missing = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(250); // let the focus-ring transition finish
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        // Skip the body and Next.js dev overlay (not present in production).
        if (!el || el === document.body || el.tagName === "NEXTJS-PORTAL") {
          return null;
        }
        const s = getComputedStyle(el);
        const outline =
          s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
        const ring =
          s.boxShadow !== "none" &&
          s.boxShadow
            .split(/,(?![^(]*\))/)
            .some((layer) => !/rgba\([^)]*,\s*0\)/.test(layer));
        return {
          label:
            el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.id,
          visible: outline || ring,
        };
      });
      if (info && !info.visible) missing.push(info.label);
    }
    check(
      missing.length === 0,
      `${viewport.name}: visible focus on every stop ${JSON.stringify(missing)}`,
    );

    await page.screenshot({
      path: `${OUT}/sistema-visual-${viewport.name}.png`,
      fullPage: true,
    });

    // Dialog: opens from keyboard, traps focus, Escape returns focus to trigger.
    const trigger = page.getByRole("button", { name: "Agregar entrada" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Agregar entrada" });
    await dialog.waitFor();
    let inside = true;
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      inside &&= await dialog.evaluate((d) =>
        d.contains(document.activeElement),
      );
    }
    check(inside, `${viewport.name}: focus stays inside the dialog`);
    await page.screenshot({ path: `${OUT}/dialogo-${viewport.name}.png` });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    check(
      await trigger.evaluate((t) => t === document.activeElement),
      `${viewport.name}: Escape closes the dialog and returns focus`,
    );

    // Toast: confirming shows a polite status message.
    await trigger.click();
    await page.getByRole("button", { name: "Confirmar entrada" }).click();
    const toast = page.getByText("Entrada registrada");
    await toast.waitFor({ timeout: 3000 });
    check(
      await toast.isVisible(),
      `${viewport.name}: confirmation toast is shown`,
    );
    await page.close();
  }

  // Application shell (BAS-13): navigation on mobile and desktop.
  const SECTIONS = [
    "/inicio",
    "/inventario",
    "/movimientos",
    "/ubicaciones",
    "/conteos",
    "/compras",
    "/configuracion",
  ];
  for (const viewport of [
    { name: "mobile", width: 375, height: 812 },
    { name: "desktop", width: 1280, height: 800 },
  ]) {
    const page = await signedInPage(browser, viewport);
    const mobile = viewport.name === "mobile";

    // «/» is the public site (ADR 0022); the app starts at Inicio.
    await page.goto(`${BASE}/inicio`, { waitUntil: "networkidle" });
    check(
      new URL(page.url()).pathname === "/inicio",
      `${viewport.name}: signed in, the app opens on /inicio`,
    );

    for (const path of SECTIONS) {
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      // Ubicaciones lives under Configuración, which stays marked.
      const menuHref = path === "/ubicaciones" ? "/configuracion" : path;
      const current = await page
        .locator(`nav a[aria-current="page"][href="${menuHref}"]`)
        .count();
      const visibleNav =
        mobile &&
        !["/ubicaciones", "/compras", "/configuracion"].includes(path);
      check(
        overflow <= 0 && (!mobile || visibleNav ? current > 0 : true),
        `${viewport.name}: ${path} renders without overflow and marks the active link`,
      );
      if (path === "/ubicaciones") {
        const facility = page.getByRole("region", {
          name: "Principal",
          exact: true,
        });
        check(
          (await facility
            .getByRole("heading", { name: "General", exact: true })
            .isVisible()) &&
            (await facility
              .getByText(
                "Ubicación inicial: aquí llega lo que aún no acomodas.",
                { exact: true },
              )
              .isVisible()) &&
            // General is fixed: its row offers no action (INV-14).
            (await facility
              .getByRole("listitem")
              .filter({ hasText: "Ubicación inicial" })
              .getByRole("button")
              .count()) === 0,
          `${viewport.name}: locations shows the facility and General, which has no actions`,
        );
      }
    }
    // Team screen (USR-08): reached from Configuración; the demo account is
    // the titular, so it sees itself protected and may invite any role.
    await page.goto(`${BASE}/configuracion`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /^Equipo Personas/ }).click();
    await page.waitForURL("**/configuracion/equipo");
    await page.getByRole("heading", { name: "Equipo", level: 1 }).waitFor();
    const people = page.getByRole("region", { name: "Personas" });
    check(
      (await people.getByText("Titular", { exact: true }).isVisible()) &&
        (await people.getByText("Tú", { exact: true }).isVisible()) &&
        (await people.getByRole("button", { name: /Desactivar a/ }).count()) <=
          (await people.getByRole("listitem").count()) - 1 &&
        (await page
          .getByRole("region", { name: "Invitaciones pendientes" })
          .isVisible()),
      `${viewport.name}: team lists people with the titular protected and pending invitations`,
    );
    await page.getByRole("button", { name: "Invitar persona" }).click();
    const inviteDialog = page.getByRole("dialog", {
      name: "Invitar a tu equipo",
    });
    await inviteDialog.waitFor();
    const roleBoxes = inviteDialog.getByRole("checkbox");
    const smallRoles = await inviteDialog
      .locator("label:has(input[type=checkbox])")
      .evaluateAll(
        (labels) =>
          labels.filter((label) => label.getBoundingClientRect().height < 44)
            .length,
      );
    await inviteDialog
      .getByRole("button", { name: "Enviar invitación" })
      .click();
    await inviteDialog.getByText("Elige al menos un rol válido.").waitFor();
    const teamOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    await page.screenshot({ path: `${OUT}/equipo-${viewport.name}.png` });
    check(
      // Production and quality roles join the four when their module is
      // active (WMS-59), so the count is a floor.
      (await roleBoxes.count()) >= 4 && smallRoles === 0 && teamOverflow <= 0,
      `${viewport.name}: the invite dialog offers the roles with large targets and explains a missing role`,
    );

    // Optional round trip that leaves a cancelled invitation behind:
    // TEAM_E2E=1 npm run verify:ui
    if (process.env.TEAM_E2E === "1" && !mobile) {
      const address = `equipo.${Date.now()}@example.test`;
      await inviteDialog.locator("#invite-email").fill(address);
      await inviteDialog.getByRole("checkbox", { name: /Consulta/ }).check();
      await inviteDialog
        .getByRole("button", { name: "Enviar invitación" })
        .click();
      const pendingRow = page
        .getByRole("region", { name: "Invitaciones pendientes" })
        .getByRole("listitem")
        .filter({ hasText: address });
      await pendingRow.waitFor();
      await pendingRow.getByRole("button", { name: /Reenviar/ }).click();
      await page.getByText("Enviamos un enlace nuevo").waitFor();
      await pendingRow.getByRole("button", { name: /Cancelar/ }).click();
      await pendingRow.waitFor({ state: "detached" });
      check(true, "desktop: invite, resend and cancel an invitation");
    } else {
      await page.keyboard.press("Escape");
    }

    // New product (INV-02): the form explains what is missing and creates
    // nothing when it is incomplete.
    await page.goto(`${BASE}/inventario`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Agregar producto" }).first().click();
    await page.waitForURL("**/inventario/nuevo");
    await page.getByRole("button", { name: "Guardar producto" }).click();
    await page.locator("#sku-error").waitFor();
    const productFocus = await page.evaluate(() => document.activeElement?.id);
    const productOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    // Unit and precision (INV-06): things counted go in whole units; a
    // measure lets the person choose how fine its quantities are.
    // Counted things go in whole units: no precision to choose.
    const wholeOnly = (await page.locator("#step").count()) === 0;
    await page.selectOption("#unit", "m");
    await page.locator("#step").waitFor();
    const precisions = await page.locator("#step option").count();
    const defaultPrecision = await page.inputValue("#step");
    await page.selectOption("#unit", "dozen");
    await page.locator("#step").waitFor({ state: "detached" });
    check(
      wholeOnly && precisions === 4 && defaultPrecision === "0.01",
      `${viewport.name}: the product form offers units by dimension and a precision only for measures`,
    );
    await page.screenshot({ path: `${OUT}/producto-${viewport.name}.png` });
    check(
      productFocus === "sku" &&
        (await page.locator("#name-error").isVisible()) &&
        productOverflow <= 0,
      `${viewport.name}: the new product form shows what is missing and focuses the first field`,
    );

    // «Mi plan» (MOD-10): quotas with their bars, modules and validity.
    await page.goto(`${BASE}/configuracion`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /Mi plan/ }).click();
    await page.waitForURL("**/configuracion/plan");
    await page.getByRole("heading", { name: "Mi plan", level: 1 }).waitFor();
    const planOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    await page.screenshot({ path: `${OUT}/plan-${viewport.name}.png` });
    check(
      // Products, users and files (WMS-67).
      (await page.getByRole("progressbar").count()) === 3 &&
        (await page
          .getByRole("progressbar", { name: "Productos activos" })
          .getAttribute("aria-valuemax")) === "1000" &&
        // Production and quality can be hired now (WMS-27, WMS-30A): no
        // module is «Próximamente» any more.
        (await page.getByRole("heading", { name: "Módulos" }).count()) > 0 &&
        planOverflow <= 0,
      `${viewport.name}: «Mi plan» shows product and user quotas, modules and no overflow`,
    );

    // Internal console (MOD-09): a titular is not platform staff, so the
    // console answers "not found" instead of announcing itself.
    const consoleResponse = await page.goto(`${BASE}/interno`, {
      waitUntil: "networkidle",
    });
    check(
      process.env.DEMO_IS_STAFF === "1" || consoleResponse?.status() === 404,
      `${viewport.name}: the internal console does not exist for a customer account`,
    );
    // WMS-44: neither do its demonstration screens.
    for (const path of [
      "/interno/demostraciones",
      "/interno/demostraciones/nueva",
      "/interno/empresas",
      "/interno/bitacora",
      "/interno/personal",
      "/interno/soporte",
      "/interno/buscar",
      "/interno/monitoreo",
      "/interno/conocimiento",
      "/interno/conocimiento/nuevo",
      "/interno/soporte/sla",
      "/interno/soporte/sla/nueva",
    ]) {
      const response = await page.goto(`${BASE}${path}`, {
        waitUntil: "networkidle",
      });
      check(
        process.env.DEMO_IS_STAFF === "1" || response?.status() === 404,
        `${viewport.name}: ${path} does not exist for a customer account`,
      );
    }

    await page.goto(`${BASE}/configuracion`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /^Tickets de soporte/ }).click();
    await page.waitForURL("**/configuracion/soporte");
    await page.getByRole("link", { name: "Nuevo ticket" }).click();
    await page.waitForURL("**/configuracion/soporte/nuevo");
    await page.getByRole("button", { name: "Enviar ticket" }).click();
    await page.locator('#subject[aria-invalid="true"]').waitFor();
    check(
      (await page.evaluate(() => document.activeElement?.id)) === "subject",
      `${viewport.name}: an empty support ticket takes the focus to its subject`,
    );

    // WMS-90: the titular reaches «Titularidad de la empresa»; an empty
    // offer is refused on the person's field and nothing is offered.
    await page.goto(`${BASE}/configuracion`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /Titularidad de la empresa/ }).click();
    await page.waitForURL("**/configuracion/titularidad");
    await page
      .getByRole("heading", { name: "Titularidad de la empresa", level: 1 })
      .waitFor();
    const offerButton = page.getByRole("button", {
      name: "Ofrecer la empresa",
    });
    if ((await offerButton.count()) > 0) {
      await offerButton.click();
      await page.locator('#owner-to[aria-invalid="true"]').waitFor();
    }
    const ownershipOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    check(
      ownershipOverflow <= 0 &&
        (await page
          .getByRole("button", { name: "Cancelar la oferta" })
          .count()) === 0,
      `${viewport.name}: WMS-90 the titular sees the transfer screen; an empty offer offers nothing`,
    );

    // Audit trail (USR-11): the titular reads who changed what.
    await page.goto(`${BASE}/configuracion`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /Bitácora/ }).click();
    await page.waitForURL("**/configuracion/bitacora");
    await page.getByRole("heading", { name: "Bitácora", level: 1 }).waitFor();
    const trailOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    await page.screenshot({ path: `${OUT}/bitacora-${viewport.name}.png` });
    check(
      (await page
        .getByRole("region", { name: "Registros" })
        .getByRole("listitem")
        .count()) > 0 && trailOverflow <= 0,
      `${viewport.name}: the audit trail lists the company's changes without overflow`,
    );

    await page.goto(`${BASE}/inventario`, { waitUntil: "networkidle" });
    await page.screenshot({ path: `${OUT}/shell-${viewport.name}.png` });

    // Skip link is the first focus stop and moves focus to main content.
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Saltar al contenido" });
    check(await skip.isVisible(), `${viewport.name}: skip link appears on Tab`);
    await page.keyboard.press("Enter");
    check(
      await page.evaluate(() => document.activeElement?.id === "contenido"),
      `${viewport.name}: skip link focuses the main content`,
    );

    // Dark mode: the switch toggles the theme, persists and is reversible.
    // On the phone it lives in «Más» (WMS-86).
    const openThemeSwitch = async () => {
      if (mobile) {
        await page.getByRole("button", { name: "Más" }).click();
        await page.getByRole("dialog", { name: "Más opciones" }).waitFor();
      }
      return page
        .getByRole("switch", { name: "Modo oscuro" })
        .filter({ visible: true })
        .first();
    };
    const toggle = await openThemeSwitch();
    await toggle.focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(300);
    const darkOn =
      (await toggle.getAttribute("aria-checked")) === "true" &&
      (await page.evaluate(() =>
        document.documentElement.classList.contains("dark"),
      ));
    await page.reload({ waitUntil: "networkidle" });
    const persisted = await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    );
    const overflowDark = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    await page.screenshot({ path: `${OUT}/shell-dark-${viewport.name}.png` });
    await (await openThemeSwitch()).click();
    await page.waitForTimeout(300);
    if (mobile) await page.keyboard.press("Escape");
    const backToLight = await page.evaluate(
      () => !document.documentElement.classList.contains("dark"),
    );
    check(
      darkOn && persisted && overflowDark <= 0 && backToLight,
      `${viewport.name}: dark-mode switch toggles, persists and reverts`,
    );

    if (mobile) {
      await page.getByRole("button", { name: "Más" }).click();
      const sheet = page.getByRole("dialog", { name: "Más opciones" });
      await sheet.waitFor();
      await page.screenshot({ path: `${OUT}/shell-mas-mobile.png` });
      await sheet.getByRole("link", { name: "Compras" }).click();
      await page.waitForURL("**/compras");
      await sheet.waitFor({ state: "hidden" });
      check(true, "mobile: «Más» opens a sheet and navigates to Compras");
      const targets = await page.$$eval(
        "nav[aria-label='Principal'] a, nav[aria-label='Principal'] button",
        (els) =>
          els
            .map((e) => e.getBoundingClientRect())
            // Only visible targets: the desktop sidebar is hidden on mobile.
            .filter((r) => r.height > 0 && (r.height < 44 || r.width < 44))
            .length,
      );
      check(targets === 0, "mobile: bottom navigation targets ≥ 44px");
    } else {
      await page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("link", { name: "Movimientos" })
        .click();
      await page.waitForURL("**/movimientos");
      check(
        (
          await page.locator('aside a[aria-current="page"]').textContent()
        )?.includes("Movimientos") ?? false,
        "desktop: sidebar navigates and updates the active item",
      );
    }
    await page.close();
  }

  // Sign-in and sign-out (PLT-04).
  {
    const context = await newContext(browser, {
      viewport: { width: 375, height: 812 },
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/movimientos`, { waitUntil: "networkidle" });
    const redirected = new URL(page.url());
    check(
      redirected.pathname === "/ingresar" &&
        redirected.searchParams.get("siguiente") === "/movimientos",
      "signed out: protected screen redirects to /ingresar?siguiente=…",
    );
    await page.fill("#email", DEMO.email);
    await page.fill("#password", "contraseña-incorrecta");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await page.getByText("Correo o contraseña incorrectos.").waitFor();
    check(
      (await page.evaluate(() => document.activeElement?.id)) === "password" &&
        (await page.inputValue("#password")) === "",
      "wrong password: neutral error, password cleared and focused",
    );
    await page.screenshot({ path: `${OUT}/ingresar-error-mobile.png` });
    await page.fill("#password", DEMO.password);
    await page.getByRole("button", { name: "Iniciar sesión" }).click();

    // MFA challenge (PLT-08B): no session until the code is confirmed.
    await page.waitForURL("**/verificar-codigo**", { timeout: 20000 });
    const noSessionYet = (await context.cookies()).every(
      (c) => !c.name.includes("session_token"),
    );
    await page.fill("#code", "12345");
    await page.getByRole("button", { name: "Verificar" }).click();
    await page.locator("#code-error").waitFor();
    const codeFocused =
      (await page.evaluate(() => document.activeElement?.id)) === "code";
    await page.screenshot({ path: `${OUT}/verificar-codigo-mobile.png` });
    check(
      noSessionYet && codeFocused,
      "MFA: password alone opens no session; an invalid code is refused in place",
    );
    await page.fill("#code", await nextDemoCode(page));
    await page.getByRole("button", { name: "Verificar" }).click();
    await page.waitForURL("**/movimientos", { timeout: 20000 });
    check(true, "sign-in with MFA returns to the requested screen");
    const cookie = (await context.cookies()).find((c) =>
      c.name.includes("session_token"),
    );
    check(
      cookie?.httpOnly === true && cookie.sameSite === "Lax",
      "session cookie is HttpOnly and SameSite=Lax",
    );
    await page.goto(`${BASE}/ingresar`, { waitUntil: "networkidle" });
    check(
      new URL(page.url()).pathname === "/inicio",
      "signed in: /ingresar goes straight to the app",
    );
    // WMS-86 (ADR 0080): with the screen loaded and no more JavaScript
    // reachable (a flaky warehouse network), «Más» still opens and the person
    // can sign out: nothing essential of the frame is downloaded on demand.
    await context.route("**/_next/static/**", (route) => route.abort());
    try {
      await page.getByRole("button", { name: "Más" }).click();
      const more = page.getByRole("dialog", { name: "Más opciones" });
      check(
        await more
          .waitFor({ timeout: 5000 })
          .then(() => true)
          .catch(() => false),
        "WMS-86: «Más» opens with the app's files blocked",
      );
      await page.getByRole("button", { name: "Cerrar sesión" }).click();
      await page.waitForURL("**/ingresar", { timeout: 20000 });
      check(true, "WMS-86: signing out works with the app's files blocked");
    } finally {
      await context.unroute("**/_next/static/**");
    }
    await page.goto(`${BASE}/inventario`, { waitUntil: "networkidle" });
    check(
      new URL(page.url()).pathname === "/ingresar",
      "sign-out ends the session (protected screen redirects again)",
    );
    await context.close();
  }

  // Active sessions (PLT-05): close the others, then one device ends
  // another's session and that device is signed out immediately.
  {
    const ANDROID =
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
    const a = await signedInPage(browser, { width: 1280, height: 800 });
    await a.goto(`${BASE}/configuracion`, { waitUntil: "networkidle" });
    const closeOthers = a.getByRole("button", { name: "Cerrar las demás" });
    if (await closeOthers.count()) {
      await closeOthers.click();
      await a.getByRole("button", { name: "Cerrar sesiones" }).click();
      await a
        .getByText(/Se cerr(ó|aron)/)
        .first()
        .waitFor();
    }
    // Only the rows of «Sesiones activas» (the page has other lists).
    const rows = a
      .locator("div.rounded-xl", {
        has: a.getByRole("heading", { name: "Sesiones activas" }),
      })
      .locator("ul > li");
    await a.reload({ waitUntil: "networkidle" });
    check(
      (await rows.count()) === 1,
      "sessions: «Cerrar las demás» leaves only this session",
    );

    const b = await signedInPage(
      browser,
      { width: 375, height: 812 },
      { userAgent: ANDROID },
    );
    await b.goto(`${BASE}/configuracion`, { waitUntil: "networkidle" });
    const mobileOverflow = await b.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    await b.screenshot({ path: `${OUT}/sesiones-mobile.png` });
    await a.reload({ waitUntil: "networkidle" });
    check(
      (await rows.count()) === 2 && mobileOverflow <= 0,
      "sessions: the new device appears; no overflow on mobile",
    );
    await a.screenshot({ path: `${OUT}/sesiones-desktop.png` });
    await a
      .getByRole("button", { name: "Cerrar sesión en Chrome en Android" })
      .click();
    await a.getByText("Sesión cerrada en ese dispositivo.").waitFor();
    await b.goto(`${BASE}/movimientos`, { waitUntil: "networkidle" });
    check(
      new URL(b.url()).pathname === "/ingresar",
      "sessions: the revoked device is signed out immediately",
    );
    await a.context().close();
    await b.context().close();
  }

  // MFA status (PLT-08A/B, PLT-09): the demo titular has MFA on and
  // required; its backup codes are replaced on every run.
  // Enrollment itself is covered by tests/platform/mfa.int.test.ts, since
  // these checks never create accounts.
  {
    const page = await signedInPage(browser, { width: 375, height: 812 });
    await page.goto(`${BASE}/configuracion`, { waitUntil: "networkidle" });
    const panel = page.locator("div", { hasText: "Verificación en dos pasos" });
    check(
      (await page.getByText("Activada", { exact: true }).isVisible()) &&
        (await panel
          .getByText("Es obligatoria para titulares y administradores.")
          .first()
          .isVisible()) &&
        (await page.getByRole("button", { name: "Activar" }).count()) === 0,
      "MFA: Configuración shows it on and required for the titular",
    );
    check(
      (await page.getByRole("button", { name: "Desactivar" }).count()) === 0,
      "MFA: a titular gets no «Desactivar» (PLT-09)",
    );

    // Backup codes (PLT-09): new codes after the password, shown once.
    await page.getByRole("button", { name: "Generar nuevos" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#codes-password").fill(DEMO.password);
    await dialog.getByRole("button", { name: "Generar códigos" }).click();
    const list = dialog.getByRole("list", { name: "Códigos de recuperación" });
    await list.waitFor();
    const codes = (await list.getByRole("listitem").allTextContents()).map(
      (c) => c.trim(),
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    await page.screenshot({ path: `${OUT}/codigos-recuperacion-mobile.png` });
    check(
      codes.length === 10 &&
        codes.every((c) => /^[a-z2-9]{5}-[a-z2-9]{5}$/.test(c)) &&
        overflow <= 0,
      "MFA: «Generar nuevos» shows 10 backup codes without overflow",
    );
    await dialog.getByRole("button", { name: "Listo" }).click();
    await page.getByText("Te quedan 10 códigos").waitFor();

    // Sign in on another device with a backup code instead of the app.
    const other = await newContext(browser, {
      viewport: { width: 1280, height: 800 },
    });
    const second = await other.newPage();
    await second.goto(`${BASE}/ingresar`, { waitUntil: "networkidle" });
    await second.fill("#email", DEMO.email);
    await second.fill("#password", DEMO.password);
    await second.getByRole("button", { name: "Iniciar sesión" }).click();
    await second.waitForURL("**/verificar-codigo**", { timeout: 20000 });
    await second
      .getByRole("button", { name: /Usa un código de recuperación/ })
      .click();
    await second.fill("#code", codes[0].toUpperCase().replace("-", " "));
    await second.waitForTimeout(1500); // let the door animation finish
    await second.screenshot({ path: `${OUT}/verificar-respaldo-desktop.png` });
    await second.getByRole("button", { name: "Verificar" }).click();
    await second.waitForURL("**/inicio", { timeout: 20000 });
    check(true, "MFA: signing in with a backup code works (typed loosely)");
    await other.close();

    await page.reload({ waitUntil: "networkidle" });
    check(
      await page.getByText("Te quedan 9 códigos").isVisible(),
      "MFA: a used backup code is gone",
    );
    await page.screenshot({
      path: `${OUT}/seguridad-mobile.png`,
      fullPage: true,
    });

    // Company creation (PLT-10): only for accounts without a company.
    await page.goto(`${BASE}/crear-empresa`, { waitUntil: "networkidle" });
    check(
      new URL(page.url()).pathname === "/inicio",
      "company: an account with a company skips /crear-empresa",
    );
    // Active company (PLT-11): shown in «Más» on mobile.
    await page.getByRole("button", { name: "Más" }).click();
    const sheet = page.getByRole("dialog", { name: "Más opciones" });
    check(
      await sheet.getByText("Empresa Demo").isVisible(),
      "company: the active company is shown in the menu",
    );
    await page.keyboard.press("Escape");
    const anonymous = await newContext(browser, {
      viewport: { width: 375, height: 812 },
    });
    const visitor = await anonymous.newPage();
    await visitor.goto(`${BASE}/crear-empresa`, { waitUntil: "networkidle" });
    check(
      new URL(visitor.url()).pathname === "/ingresar",
      "company: /crear-empresa needs a session",
    );
    await anonymous.close();

    // With MFA on, the screen stays (it must not hide fresh backup codes)
    // but asks nothing: it says it is on and offers to continue.
    await page.goto(`${BASE}/activa-dos-pasos`, { waitUntil: "networkidle" });
    check(
      (await page
        .getByText("La verificación en dos pasos ya está activada")
        .isVisible()) &&
        (await page.getByRole("button", { name: "Continuar" }).isVisible()),
      "MFA: the mandatory setup screen asks nothing of accounts with MFA",
    );
    await page.context().close();
  }

  // Attempt limits (PLT-06): an unknown email from a test IP is blocked
  // after 5 failures with the same message an existing account would get.
  // (Never the demo account or the local IP, so local work is not blocked.)
  {
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 20}`;
    const context = await newContext(browser, {
      viewport: { width: 375, height: 812 },
      extraHTTPHeaders: { "x-forwarded-for": ip },
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/ingresar`, { waitUntil: "networkidle" });
    const ghost = `fantasma.${Date.now()}@example.test`;
    for (let i = 0; i < 6; i++) {
      await page.fill("#email", ghost);
      await page.fill("#password", "contraseña-incorrecta");
      await page.getByRole("button", { name: "Iniciar sesión" }).click();
      // Wait until the submission finished (button label returns).
      await page.getByRole("button", { name: "Entrando…" }).waitFor();
      await page.getByRole("button", { name: "Iniciar sesión" }).waitFor();
    }
    const message =
      (await page.locator("main [role=alert]").textContent()) ?? "";
    await page.screenshot({ path: `${OUT}/ingresar-bloqueo-mobile.png` });
    check(
      /Demasiados intentos\. Espera 15 minutos/.test(message),
      "attempt limit: 6th try is blocked with a neutral message",
    );
    await context.close();
  }

  // Password recovery (PLT-07): link from sign-in, neutral answer for an
  // unknown email (test IP), invalid and made-up links. No account changes.
  for (const viewport of [
    { name: "mobile", width: 375, height: 812 },
    { name: "desktop", width: 1280, height: 800 },
  ]) {
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 20}`;
    const context = await newContext(browser, {
      viewport,
      extraHTTPHeaders: { "x-forwarded-for": ip },
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/ingresar`, { waitUntil: "networkidle" });
    const forgot = page.getByRole("link", {
      name: "¿Olvidaste tu contraseña?",
    });
    const forgotHeight = (await forgot.boundingBox())?.height ?? 0;
    await forgot.click();
    await page.waitForURL("**/recuperar-contrasena");
    check(
      viewport.name === "desktop" || forgotHeight >= 44,
      `${viewport.name}: «¿Olvidaste tu contraseña?» leads to recovery (≥ 44px on mobile)`,
    );

    await page.fill("#email", `fantasma.${Date.now()}@example.test`);
    await page.getByRole("button", { name: "Enviar enlace" }).click();
    const sent = page.getByRole("status");
    await sent.waitFor();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    await page.screenshot({ path: `${OUT}/recuperar-${viewport.name}.png` });
    check(
      /Si hay una cuenta con ese correo/.test(
        (await sent.textContent()) ?? "",
      ) && overflow <= 0,
      `${viewport.name}: recovery answers neutrally without overflow`,
    );

    await page.goto(`${BASE}/restablecer-contrasena?error=INVALID_TOKEN`, {
      waitUntil: "networkidle",
    });
    check(
      (await page
        .getByRole("heading", { name: "El enlace no es válido" })
        .isVisible()) &&
        (await page
          .getByRole("link", { name: "Pedir un enlace nuevo" })
          .isVisible()),
      `${viewport.name}: an invalid link offers a new one`,
    );

    await page.goto(`${BASE}/restablecer-contrasena?token=inventado`, {
      waitUntil: "networkidle",
    });
    await page.fill("#password", "corta");
    await page.getByRole("button", { name: "Guardar contraseña" }).click();
    await page.locator("#password-error").waitFor();
    const focused = await page.evaluate(() => document.activeElement?.id);
    const referrer = await page.getAttribute("meta[name=referrer]", "content");
    await page.screenshot({
      path: `${OUT}/restablecer-${viewport.name}.png`,
    });
    check(
      focused === "password" && referrer === "no-referrer",
      `${viewport.name}: reset form shows the password error and hides the token from referrers`,
    );
    await page.fill("#password", "una-contrasena-nueva-y-larga");
    await page.getByRole("button", { name: "Guardar contraseña" }).click();
    await page
      .getByRole("heading", { name: "El enlace no es válido" })
      .waitFor();
    check(true, `${viewport.name}: a made-up token is refused`);

    // Invitation link (USR-05): a made-up token shows the same screen as an
    // expired or used one, and the token never leaks through the referrer.
    await page.goto(`${BASE}/invitacion?token=inventado`, {
      waitUntil: "networkidle",
    });
    const invitationOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    check(
      (await page
        .getByRole("heading", { name: "La invitación no es válida" })
        .isVisible()) &&
        (await page.getAttribute("meta[name=referrer]", "content")) ===
          "no-referrer" &&
        invitationOverflow <= 0,
      `${viewport.name}: an invalid invitation link is explained without overflow`,
    );
    await context.close();
  }

  // Security headers (PLT-16): no framing, no sniffing, no full referrer.
  {
    const context = await newContext(browser, {});
    const response = await context.request.get(`${BASE}/ingresar`);
    const headers = response.headers();
    check(
      /frame-ancestors 'none'/.test(headers["content-security-policy"] ?? "") &&
        headers["x-frame-options"] === "DENY" &&
        headers["x-content-type-options"] === "nosniff" &&
        headers["referrer-policy"] === "strict-origin-when-cross-origin" &&
        !("x-powered-by" in headers),
      "security headers: no framing, nosniff, referrer policy, no X-Powered-By",
    );
    await context.close();
  }

  // Registration form (PLT-02): invalid submit, inline errors and focus.
  // Only the invalid path runs here so no accounts are created.
  for (const viewport of [
    { name: "mobile", width: 375, height: 812 },
    { name: "desktop", width: 1280, height: 800 },
  ]) {
    const page = await newPage(browser, { viewport });
    await page.goto(`${BASE}/registro`, { waitUntil: "networkidle" });
    await page.fill("#name", "A");
    await page.fill("#email", "no-es-correo");
    await page.fill("#password", "corta");
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await page.getByText("Escribe tu nombre").waitFor();
    const errors = await page.locator("[id$='-error']").count();
    const focused = await page.evaluate(() => document.activeElement?.id);
    const described = await page.getAttribute("#password", "aria-describedby");
    const kept = await page.inputValue("#email");
    const cleared = (await page.inputValue("#password")) === "";
    check(
      errors === 4 &&
        focused === "name" &&
        described?.includes("password-error") === true &&
        kept === "no-es-correo" &&
        cleared,
      `${viewport.name}: registration shows inline errors and focuses the first`,
    );
    // PIL-09: the terms checkbox is required and links to both documents.
    check(
      (await page.getAttribute("#acceptLegal", "aria-describedby")) ===
        "acceptLegal-error" &&
        (await page.locator("a[href='/terminos'][target='_blank']").count()) ===
          1 &&
        (await page
          .locator("a[href='/privacidad'][target='_blank']")
          .count()) === 1,
      `${viewport.name}: registration asks to accept terms and privacy`,
    );
    await page.getByRole("button", { name: "Mostrar contraseña" }).click();
    check(
      (await page.getAttribute("#password", "type")) === "text",
      `${viewport.name}: password visibility toggle works`,
    );
    await page.close();
  }

  // WMS-64: a new automation sent empty is refused with its reasons and
  // nothing is saved; on a phone the form fits without side scroll.
  {
    const page = await signedInPage(browser, { width: 375, height: 812 });
    await page.goto(`${BASE}/configuracion/automatizaciones/nueva`, {
      waitUntil: "networkidle",
    });
    await page.getByRole("button", { name: "Crear automatización" }).click();
    await page.waitForSelector("[role=alert]", { timeout: 10_000 });
    check(
      (await page.locator("[role=alert]").count()) > 0,
      "WMS-64: an empty automation is refused and says why",
    );
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    check(!wide, "WMS-64: the automation form fits a phone");
    await page.context().close();
  }

  // WMS-78A: access and Configuración. Read-only: nothing is saved.
  {
    // Links inside a sentence are underlined (in dark mode the primary
    // color is white, so color alone does not tell them apart).
    const page = await newPage(browser, {
      viewport: { width: 375, height: 812 },
    });
    await page.goto(`${BASE}/registro`, { waitUntil: "networkidle" });
    const underlined = await page.$$eval(
      "form a[href='/terminos'], form a[href='/privacidad'], main a[href='/ingresar']",
      (links) =>
        links.length > 0 &&
        links.every((a) =>
          getComputedStyle(a).textDecorationLine.includes("underline"),
        ),
    );
    check(underlined, "WMS-78A: links in a sentence are underlined");
    await page.context().close();
  }
  {
    const page = await signedInPage(browser, { width: 1280, height: 800 });
    // Signing out is a button with its words, not an icon alone.
    const signOut = page
      .locator("aside")
      .getByRole("button", { name: "Cerrar sesión" });
    check(
      (await signOut.isVisible()) &&
        ((await signOut.textContent()) ?? "").includes("Cerrar sesión"),
      "WMS-78A: desktop sidebar says «Cerrar sesión» in words",
    );
    // The theme switch keeps a 3:1 ring around its track in both themes.
    const ring = await page
      .locator("aside [role=switch] > span")
      .first()
      .evaluate((el) => getComputedStyle(el).boxShadow);
    check(
      // ring-input of the light theme (#808ea3), at least 3:1 on white.
      ring.includes("rgb(128, 142, 163)"),
      "WMS-78A: the theme switch has a visible ring",
    );
    await page.context().close();
  }
  {
    const page = await signedInPage(browser, { width: 375, height: 812 });
    // Screens outside the menu name themselves in the phone header.
    await page.goto(`${BASE}/avisos`, { waitUntil: "networkidle" });
    check(
      ((await page.locator("header span.truncate").textContent()) ?? "") ===
        "Avisos",
      "WMS-78A: phone header says «Avisos» on /avisos",
    );
    // A select with a width limit keeps its arrow next to it.
    await page.goto(`${BASE}/configuracion/operacion`, {
      waitUntil: "networkidle",
    });
    const staging = page.locator("#staging");
    if ((await staging.count()) > 0) {
      const gap = await staging.evaluate((select) => {
        const arrow = select.parentElement?.querySelector("svg");
        if (!arrow) return 999;
        return (
          select.getBoundingClientRect().right -
          arrow.getBoundingClientRect().right
        );
      });
      check(
        gap >= 0 && gap < 24,
        "WMS-78A: a narrow select keeps its arrow inside",
      );
    }
    await page.context().close();
  }

  // WMS-78B (operación de almacén): visual review of the warehouse screens.
  {
    const page = await signedInPage(
      browser,
      { width: 320, height: 720 },
      {
        isMobile: true,
        hasTouch: true,
      },
    );
    for (const path of [
      "/inicio",
      "/tareas",
      "/pedidos",
      "/inventario",
      "/movimientos",
      "/conteos",
      "/incidencias",
    ]) {
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const state = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        h1: document.querySelectorAll("h1").length,
      }));
      check(
        state.overflow <= 0 && state.h1 === 1,
        `320px: ${path} fits and has one heading`,
      );
    }
    // What waits in the warehouse: one card with full-width rows ≥ 44 px.
    await page.goto(`${BASE}/inventario`, { waitUntil: "networkidle" });
    const pending = page.getByRole("list", {
      name: "Pendientes del inventario",
    });
    if (await pending.count()) {
      const heights = await pending
        .locator("a")
        .evaluateAll((links) =>
          links.map((a) => a.getBoundingClientRect().height),
        );
      check(
        heights.every((height) => height >= 44),
        "320px: pending notices of Inventario are rows ≥ 44px",
      );
    }
    // The scan box keeps the focus and is never disabled (INV-29).
    await page.goto(`${BASE}/movimientos/salida-rapida`, {
      waitUntil: "networkidle",
    });
    await page.fill("#buscar-producto", "NO-EXISTE-78B");
    await page.press("#buscar-producto", "Enter");
    await page.waitForTimeout(1500);
    check(
      await page.evaluate(() => {
        const box = document.querySelector("#buscar-producto");
        return document.activeElement === box && !box.disabled;
      }),
      "320px: the scan box of «Registrar salida» keeps the focus",
    );
    // Dark mode: the class is on <html> before paint and the page is dark.
    await page.evaluate(() => localStorage.setItem("almacen-tema", "dark"));
    await page.goto(`${BASE}/inventario`, { waitUntil: "networkidle" });
    const dark = await page.evaluate(() => {
      const [r, g, b] = getComputedStyle(document.body)
        .backgroundColor.match(/[\d.]+/g)
        .map(Number);
      return {
        on: document.documentElement.classList.contains("dark"),
        light: (r + g + b) / 3,
      };
    });
    check(dark.on && dark.light < 60, "dark mode: Inventario is dark");
    await page.evaluate(() => localStorage.setItem("almacen-tema", "light"));
    await page.close();
  }

  // WMS-66: the global search. Read-only: nothing is saved.
  {
    const page = await signedInPage(
      browser,
      { width: 320, height: 720 },
      { isMobile: true, hasTouch: true },
    );
    await page.goto(`${BASE}/inicio`, { waitUntil: "networkidle" });
    const entry = page.getByRole("link", { name: "Buscar" }).first();
    const box = await entry.boundingBox();
    check(
      box !== null && box.height >= 44,
      "WMS-66: «Buscar» is in the phone header, with its word, 44px",
    );
    await page.goto(`${BASE}/buscar?q=a`, { waitUntil: "networkidle" });
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      h1: document.querySelectorAll("h1").length,
      focused: document.activeElement?.id,
    }));
    check(
      state.overflow <= 0 && state.h1 === 1,
      "WMS-66 320px: /buscar fits and has one heading",
    );
    check(state.focused === "q", "WMS-66: the search box takes the focus");
    await page.goto(`${BASE}/buscar?q=sin-resultado-wms66`, {
      waitUntil: "networkidle",
    });
    check(
      ((await page.locator("main").textContent()) ?? "").includes(
        "Sin resultados",
      ),
      "WMS-66: a search with nothing says so",
    );
    await page.close();
  }

  // WMS-83 (desechar con autorización): the screen fits on a phone and an
  // empty form explains its error without writing anything.
  {
    const page = await signedInPage(
      browser,
      { width: 320, height: 720 },
      { isMobile: true, hasTouch: true },
    );
    await page.goto(`${BASE}/inventario`, { waitUntil: "networkidle" });
    const hrefs = await page
      .locator("a[href^='/inventario/']")
      .evaluateAll((links) =>
        links
          .map((a) => a.getAttribute("href"))
          .filter((href) => /^\/inventario\/[0-9a-f-]{36}$/.test(href ?? "")),
      );
    let form = false;
    for (const href of hrefs.slice(0, 15)) {
      await page.goto(`${BASE}${href}/desechar`, { waitUntil: "networkidle" });
      const state = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        h1: document.querySelectorAll("h1").length,
        form: Boolean(document.querySelector("form #quantity")),
      }));
      check(
        state.overflow <= 0 && state.h1 === 1,
        `320px: ${href}/desechar fits and has one heading`,
      );
      if (!state.form) continue;
      form = true;
      const button = page.getByRole("button", {
        name: /^(Desechar|Pedir autorización)$/,
      });
      check(
        (await button.count()) === 1,
        "WMS-83: the send button says what it does",
      );
      await button.click();
      await page.waitForTimeout(1500);
      check(
        await page.evaluate(() =>
          Boolean(
            document.querySelector("[aria-invalid='true'], [role='alert']"),
          ),
        ),
        "WMS-83: an empty write-off explains its error",
      );
      break;
    }
    if (!form)
      console.log(
        "  (sin existencias dañadas en la demo: no se probó el formulario de Desechar)",
      );
    await page.close();
  }

  // WMS-78C (Compras, Producción y Calidad). Read-only: nothing is saved.
  {
    const page = await signedInPage(
      browser,
      { width: 320, height: 720 },
      { isMobile: true, hasTouch: true },
    );
    for (const path of [
      "/compras",
      "/compras/proveedores",
      "/compras/solicitudes",
      "/compras/sugerencias",
      "/compras/reportes",
      "/produccion",
      "/produccion/solicitudes",
      "/produccion/solicitudes/nueva",
      "/produccion/reproceso/nuevo",
      "/configuracion/defectos",
      // WMS-29.
      "/configuracion/lotes-de-produccion",
      // WMS-30B.
      "/calidad/verificaciones",
    ]) {
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const state = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        h1: document.querySelectorAll("h1").length,
      }));
      check(
        state.overflow <= 0 && state.h1 === 1,
        `WMS-78C 320px: ${path} fits and has one heading`,
      );
    }
    // WMS-31: the close of an order (its reconciliation) fits at 320 px.
    await page.goto(`${BASE}/produccion`, { waitUntil: "networkidle" });
    const orderHref = (
      await page.$$eval("main a", (links) =>
        links.map((a) => a.getAttribute("href") ?? ""),
      )
    ).find((href) => /^\/produccion\/[0-9a-f-]{36}$/.test(href));
    if (orderHref) {
      await page.goto(`${BASE}${orderHref}/cerrar`, {
        waitUntil: "networkidle",
      });
      const closing = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        h1: document.querySelectorAll("h1").length,
      }));
      check(
        closing.overflow <= 0 && closing.h1 === 1,
        "WMS-31 320px: the close of an order fits and has one heading",
      );
    }
    // «Pedir producción» without a product lists what may be asked (or
    // says there is nothing), never «Ese producto no se puede pedir».
    await page.goto(`${BASE}/produccion/solicitudes/nueva`, {
      waitUntil: "networkidle",
    });
    check(
      !((await page.locator("main").textContent()) ?? "").includes(
        "Ese producto no se puede pedir",
      ),
      "WMS-78C: «Pedir producción» without a product does not refuse it",
    );
    // Pending purchases: the whole row opens its order.
    await page.goto(`${BASE}/compras/reportes`, { waitUntil: "networkidle" });
    const rows = page.locator("section[aria-labelledby=pendientes] li");
    if (await rows.count()) {
      const height = await rows
        .first()
        .locator("a")
        .evaluate((a) => {
          const after = getComputedStyle(a, "::after");
          return after.position === "absolute"
            ? a.closest("li").getBoundingClientRect().height
            : a.getBoundingClientRect().height;
        });
      check(height >= 44, "WMS-78C: a pending purchase row opens its order");
    }
    // Defects: each row says name and severity; changing it is folded.
    await page.goto(`${BASE}/configuracion/defectos`, {
      waitUntil: "networkidle",
    });
    const fold = page.locator("main details summary", {
      hasText: "Cambiar o archivar",
    });
    if (await fold.count()) {
      const box = await fold.first().boundingBox();
      check(
        (box?.height ?? 0) >= 44,
        "WMS-78C: «Cambiar o archivar» of a defect is a 44px target",
      );
    }
    await page.close();
  }

  // WMS-43: setup guide. Read-only: it only opens steps and links.
  {
    const page = await signedInPage(
      browser,
      { width: 320, height: 720 },
      { isMobile: true, hasTouch: true },
    );
    await page.goto(`${BASE}/configuracion/inicial?paso=operacion`, {
      waitUntil: "networkidle",
    });
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      h1: document.querySelectorAll("h1").length,
      open: document.querySelectorAll("li[aria-current=step]").length,
    }));
    check(
      state.overflow <= 0 && state.h1 === 1 && state.open === 1,
      "WMS-43 320px: Configuración inicial fits and opens one step",
    );
    // Every link and button of the guide is a 44px target with words.
    const targets = await page
      .locator("#configura a, #configura button")
      .evaluateAll((items) =>
        items.map((item) => ({
          height: item.getBoundingClientRect().height,
          text: (item.textContent ?? "").trim(),
        })),
      );
    check(
      targets.length > 0 &&
        targets.every((target) => target.height >= 44 && target.text !== ""),
      "WMS-43: the guide has only 44px targets with words",
    );
    // An unknown step in the address opens the next one, not an error.
    await page.goto(`${BASE}/configuracion/inicial?paso=nada`, {
      waitUntil: "networkidle",
    });
    check(
      (await page.locator("h1").textContent())?.includes(
        "Configuración inicial",
      ) ?? false,
      "WMS-43: an unknown step is ignored",
    );
    await page.close();
  }

  // WMS-34: dashboards. The comparison with the period before is a table
  // that fits a phone; the downloads and the open work are 44px links with
  // words. Read-only.
  {
    const page = await signedInPage(
      browser,
      { width: 320, height: 720 },
      { isMobile: true, hasTouch: true },
    );
    await page.goto(`${BASE}/inventario/indicadores`, {
      waitUntil: "networkidle",
    });
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      compared: document.querySelectorAll("#kpi-comparado").length,
    }));
    check(
      state.overflow <= 0 && state.compared === 1,
      "WMS-34 320px: Indicadores fits and compares with the period before",
    );
    const downloads = await page
      .locator("a[href^='/api/exportaciones/indicadores']")
      .evaluateAll((items) =>
        items.map((item) => ({
          height: item.getBoundingClientRect().height,
          text: (item.textContent ?? "").trim(),
        })),
      );
    check(
      downloads.length === 2 &&
        downloads.every(
          (d) => d.height >= 44 && d.text.startsWith("Descargar"),
        ),
      "WMS-34: the two downloads are 44px links with words",
    );
    await page.goto(`${BASE}/inicio`, { waitUntil: "networkidle" });
    const rows = await page
      .locator("a[href^='/tareas?vista=open&persona=']")
      .evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().height),
      );
    check(
      rows.every((height) => height >= 44),
      "WMS-34: each person of the open work is a 44px target",
    );
    await page.close();
  }

  // WMS-88: the page to stop notices by mail. Opening it changes nothing;
  // the button answers, and the focus goes to what it says. A link that
  // works and an expired one come from `npx tsx
  // scripts/verify-unsubscribe-links.mts` (VERIFY_UNSUBSCRIBE_VALID and
  // VERIFY_UNSUBSCRIBE_EXPIRED; only the demo account); an invented one
  // always runs.
  {
    const invented = `00000000-0000-4000-8000-000000000000.${"A".repeat(43)}`;
    const cases = [
      { name: "invented", token: invented, works: false },
      ...(process.env.VERIFY_UNSUBSCRIBE_EXPIRED
        ? [
            {
              name: "expired",
              token: process.env.VERIFY_UNSUBSCRIBE_EXPIRED,
              works: false,
            },
          ]
        : []),
      ...(process.env.VERIFY_UNSUBSCRIBE_VALID
        ? [
            {
              name: "valid",
              token: process.env.VERIFY_UNSUBSCRIBE_VALID,
              works: true,
            },
          ]
        : []),
    ];
    for (const width of [390, 1280]) {
      for (const each of cases) {
        const page = await newPage(browser, {
          viewport: { width, height: 844 },
        });
        await page.goto(
          `${BASE}/baja-de-avisos?t=${encodeURIComponent(each.token)}`,
          { waitUntil: "networkidle" },
        );
        const button = page.getByRole("button", {
          name: "Dejar de recibir avisos por correo",
        });
        const box = await button.boundingBox();
        check(
          (box?.height ?? 0) >= 44,
          `WMS-88 ${width}px (${each.name}): the unsubscribe button is a 44px target`,
        );
        check(
          (await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          )) <= 0,
          `WMS-88 ${width}px (${each.name}): no horizontal overflow`,
        );
        await button.click();
        // Not Next's route announcer (also role=alert): the card's answer.
        const answer = page.locator(
          each.works ? "[role=status]" : "[role=alert]",
          {
            hasText: each.works
              ? "Ya no recibirás avisos por correo"
              : "no es válido o ya venció",
          },
        );
        const focused = await answer
          .first()
          .evaluate((node) => document.activeElement === node);
        const text = (await answer.first().textContent()) ?? "";
        check(
          focused &&
            (each.works
              ? text.includes("Ya no recibirás avisos por correo")
              : text.includes("no es válido o ya venció")),
          `WMS-88 ${width}px (${each.name}): the answer is said and focused`,
        );
        // It never says the person, the address or the company.
        const body = await page.locator("body").innerText();
        check(
          !body.includes("@") && !body.includes("Empresa Demo"),
          `WMS-88 ${width}px (${each.name}): says nothing of the person or company`,
        );
        await page.screenshot({
          path: `${OUT}/wms88-baja-${each.name}-${width}.png`,
        });
        await page.close();
      }
    }
  }

  // WMS-87 (pendientes de interfaz). Read-only: nothing is saved.
  {
    const page = await signedInPage(
      browser,
      { width: 320, height: 720 },
      { isMobile: true, hasTouch: true },
    );
    const fits = async (path, label) => {
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const state = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        h1: document.querySelectorAll("h1").length,
      }));
      check(
        state.overflow <= 0 && state.h1 === 1,
        `WMS-87 320px: ${label ?? path} fits and has one heading`,
      );
    };
    for (const path of [
      "/inventario/por-inspeccionar",
      "/inventario/en-restauracion",
      "/pedidos/embarques",
      "/ubicaciones/etiquetas",
    ]) {
      await fits(path);
    }
    // The filter by the state of the stock: folded, applied from the list,
    // kept in the address and in «Quitar filtros»; an unknown value is ignored.
    await page.goto(`${BASE}/inventario`, { waitUntil: "networkidle" });
    const fold = page.locator("main details summary", {
      hasText: "Más filtros",
    });
    check(
      (await fold.count()) === 1,
      "WMS-87: «Más filtros» holds the stock state",
    );
    await fold.first().click();
    await page.selectOption("#existencias", "REPAIR");
    await page.waitForURL(/existencias=REPAIR/);
    check(
      ((await page.locator("main").textContent()) ?? "").includes(
        "en restauración en este almacén",
      ),
      "WMS-87: the applied stock state is said",
    );
    check(
      await page
        .locator("main details")
        .first()
        .evaluate((d) => d.open),
      "WMS-87: «Más filtros» stays open while one is applied",
    );
    await fits("/inventario?existencias=nada", "an unknown stock state");
    check(
      !((await page.locator("main").textContent()) ?? "").includes(
        "en este almacén",
      ),
      "WMS-87: an unknown stock state is ignored",
    );
    // A select never cuts the option it shows (the list of movements).
    await page.goto(`${BASE}/movimientos`, { waitUntil: "networkidle" });
    const widths = await page.evaluate(() =>
      [...document.querySelectorAll("select")].map((el) => el.clientWidth),
    );
    check(
      widths.every((width) => width >= 170),
      "WMS-87: the filters of Movimientos are wide enough on a phone",
    );
    await page.close();
  }
} finally {
  await browser.close();
}

if (failures > 0) {
  console.error(`\n${failures} UI check(s) failed.`);
  process.exit(1);
}
console.log(`\nAll UI checks passed. Screenshots in ${OUT}/`);
