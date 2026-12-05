export type RouteOwner =
  | "core"
  | "console"
  | "site"
  | "inventory"
  | "purchasing"
  | "production"
  | "quality";

export const ROUTE_OWNERS: Readonly<Record<string, RouteOwner>> = {
  "(auth)": "core",
  "(sitio)": "site",
  interno: "console",
  terminal: "core",
  "confirmar-correo": "core",
  correos: "core",
  "sin-conexion": "core",
  "sistema-visual": "core",
  "sw.js": "core",

  "(app)/inicio": "core",
  "(app)/avisos": "core",
  "(app)/buscar": "core",
  "(app)/aprobaciones": "core",
  "(app)/procesos": "core",
  "(app)/configuracion": "core",
  "(app)/configuracion/inicial": "inventory",
  "(app)/configuracion/almacenes": "inventory",
  "(app)/configuracion/equipos-del-almacen": "inventory",
  "(app)/configuracion/lotes-de-produccion": "production",
  "(app)/configuracion/defectos": "quality",
  "(app)/ubicaciones": "inventory",
  "(app)/inventario": "inventory",
  "(app)/inventario/[id]/receta": "production",
  "(app)/inventario/[id]/inspeccion": "quality",
  "(app)/movimientos": "inventory",
  "(app)/pedidos": "inventory",
  "(app)/conteos": "inventory",
  "(app)/tareas": "inventory",
  "(app)/incidencias": "inventory",
  "(app)/recepcion": "purchasing",
  "(app)/compras": "purchasing",
  "(app)/produccion": "production",
  "(app)/calidad": "quality",

  "api/archivos": "core",
  "api/auth": "core",
  "api/salud": "core",
  "api/baja-de-avisos": "core",
  "api/v1": "core",
  "api/etiquetas": "inventory",
  "api/exportaciones": "inventory",
  "api/importaciones": "inventory",
  "api/movimientos": "inventory",
  "api/pedidos": "inventory",
  "api/compras": "purchasing",
};

export const MODULE_ROUTE_PREFIXES: Readonly<Record<string, RouteOwner>> = {
  "/compras": "purchasing",
  "/recepcion": "purchasing",
  "/produccion": "production",
  "/calidad": "quality",
};

export function ownerOfRoute(relativeToApp: string): RouteOwner | null {
  let best: string | null = null;
  for (const prefix of Object.keys(ROUTE_OWNERS)) {
    const matches =
      relativeToApp === prefix || relativeToApp.startsWith(`${prefix}/`);
    if (matches && (best === null || prefix.length > best.length)) {
      best = prefix;
    }
  }
  return best === null ? null : ROUTE_OWNERS[best]!;
}
