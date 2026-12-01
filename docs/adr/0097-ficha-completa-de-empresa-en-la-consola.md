# ADR 0097 — Ficha completa de la empresa en la consola interna

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-106 · Usa ADR 0096 (roles
del personal y bitácora de plataforma), ADR 0009, ADR 0027, ADR 0029,
ADR 0034 (ajustes de operación) y ADR 0053 (aprobaciones)

## Contexto

La ficha `/interno/empresas/[id]` muestra hoy el plan, los pagos y el
formulario «Asignar plan» en una sola columna. El fundador pidió una ficha
completa por pestañas y un listado con filtros combinables, orden y
exportación, **sin directorio de usuarios** (decisión del 2026-11-30: el
personal interno no ve listados, correos, roles, actividad ni estado de las
cuentas de las personas de una empresa).

## Decisión

### Pestañas (`?pestana=`, sin estado en el navegador)

| Pestaña | Qué muestra | Permiso |
| --- | --- | --- |
| Resumen | Nombre, identificador, estado comercial, inicio y fin del plan, módulos, cupos, soporte abierto, última actividad administrativa (fecha y acción, sin personas) y, con `console.company.contact.read`, el titular | `console.company.read` |
| Plan y pagos | El `ProvisionForm` y los pagos de siempre (sin duplicar lógica); cada parte con su permiso y la reautenticación de ADR 0096 | `console.plan.manage`, `console.payment.*` |
| Configuración | Solo lectura: ajustes de operación con su valor y si es el de omisión, reglas de aprobación encendidas, almacenes, campos personalizados, automatizaciones, terminales, llaves de la API y destinos de webhooks **solo como conteos** (nunca secretos, direcciones de webhooks, nombres de llaves ni datos de personas) | `console.company.config.read` |
| Consumo | Productos, personas activas (conteo), almacenes y archivos contra su cupo; archivos guardados; trabajos de los últimos 30 días por estado; uso por módulo en los últimos 30 días (movimientos, pedidos, órdenes de compra y de producción); ejecuciones de automatizaciones. Las llamadas a la API **no se miden con historial** (solo la ventana vigente del límite): la pestaña lo dice en vez de inventar un número | `console.company.read` |
| Historial | Lo administrativo de la empresa, de las dos bitácoras que ya existen (`audit_event` filtrado a acciones administrativas y `platform_audit_event` de esa empresa), juntas por fecha; los pagos solo con `console.payment.read`; nombres de personas de la empresa nunca (se dice «Alguien de la empresa» o «Personal de plataforma» y su rol) | `console.company.history.read` |

No hay pestaña «Usuarios» ni servicio que la alimente.

### Permisos nuevos (matriz de ADR 0096)

| Permiso | ADMIN | SUPPORT | BILLING | VIEWER |
| --- | --- | --- | --- | --- |
| `console.company.config.read` | sí | sí | — | — |
| `console.company.history.read` | sí | sí | sí | — |
| `console.company.export` | sí | — | sí | — |

`VIEWER` sigue con solo lo expresamente listado (no recibe nada nuevo).

### Listado

- Filtros combinables en la dirección: estado comercial (`?estado=`, la
  misma condición que Inicio), módulo activo (`?modulo=`, solo ids del
  registro) y búsqueda (`?q=`); orden `?orden=` (`recientes` por omisión,
  `nombre`, `vence`), siempre con desempate por `id`.
- Paginación en la base (como ya estaba).
- «Descargar» (CSV con `buildCsv`, celdas neutralizadas) para
  `console.company.export`, con los mismos filtros y un tope de 5,000 filas;
  el correo del titular solo si además tiene `console.company.contact.read`;
  cada descarga queda en la bitácora de plataforma (`console.companies_exported`).

### Servicios

Todo en `src/platform/billing/companies.ts` y `company-insights.ts`
(lecturas de una empresa para la consola, con `organizationId` explícito en
cada consulta, el permiso revisado en el servicio y el evento de bitácora de
plataforma cuando se abre la ficha). La plataforma no importa módulos: las
definiciones de los ajustes de operación y los ids de módulos llegan desde
la pantalla (`@/modules/registry`), como en Configuración › Operación.

## Consecuencias

- Sin tablas ni migraciones nuevas.
- Abrir cualquier pestaña cuenta como abrir la ficha (un evento
  `console.company_viewed` por petición, con su pestaña).

## Revisión

Revisor independiente: «unir». Los cinco menores (actividad de pagos en el
Resumen, motivo del plan en el Historial para Soporte, dos permisos más en
`SUPPORT_NEVER`, comodines en la búsqueda y descarga entre sitios) quedaron
corregidos; detalle en `docs/seguridad/REVISION_CONSOLA.md`.

## Pendiente

- Tickets y SLA en Resumen e Historial: llegan con WMS-107 y WMS-108.
- Medición histórica de llamadas a la API (tabla nueva; paso propio si el
  fundador la pide).
