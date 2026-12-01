# WMS Operations Center: estado

Documento central del centro de operaciones en `/interno` (pedido del
fundador, 2026-11-30). Se pone al día al cerrar cada entrega.

## Entregas

| Entrega | Estado | ADR | Commit |
| --- | --- | --- | --- |
| WMS-105 Base de la consola (roles, bitácora de plataforma, reautenticación, barra lateral, Inicio, empresas, bitácora, personal) | Hecha | 0096 | `d60a0f7`, `6516145`, `c95b069` |
| WMS-105.1 Soporte sin directorio de usuarios | Hecha | 0096 | ver historial de la rama |
| WMS-105.2 Demostraciones con contraseña y código | Hecha | 0096 | ver historial de la rama |
| WMS-105.3 Correlación por petición | Hecha | 0096 | ver historial de la rama |
| WMS-105.4 Revisión de bitácora y riesgos | Hecha | 0096 | ver historial de la rama |
| WMS-105.5 Verificación en navegador | Hecha (ver abajo) | — | — |
| WMS-106 Ficha completa de empresa | Hecha | 0097 | ver historial de la rama |
| WMS-107 Mesa de ayuda | Hecha; **los adjuntos no se descargan hasta que haya escáner** | 0098 | ver historial de la rama |
| WMS-108 SLA y contratos | Pendiente | — | — |
| WMS-109 Monitoreo con CloudWatch | Preparado y apagado (`MONITORING_DRIVER=off`): pantalla, lector y pruebas listos; **espera al fundador** para encenderlo (cuenta y región, rol IAM de solo lectura en la instancia, IMDSv2, autorización de costos; ver `docs/MONITOREO.md`) | 0101 | ver historial de la rama |
| WMS-110 Base de conocimiento interna | Pendiente | — | — |
| WMS-111 Búsqueda de la consola | Pendiente | — | — |

## Verificación en navegador (WMS-105.5, 2026-12-01)

Con `npm run dev` y Chromium (Playwright), la cuenta demo como personal con
cada uno de los cuatro roles, en escritorio (1280 px), teléfono (390 px) y
modo oscuro, sobre Inicio, Empresas, la ficha de una empresa,
Demostraciones, Nueva demostración, Bitácora y Personal:

- axe-core (WCAG 2.1 A/AA y buenas prácticas): **0 violaciones** de
  cualquier gravedad.
- Sin desborde horizontal; sin objetivos táctiles menores de 44 px en
  teléfono.
- Cada rol ve exactamente su menú y recibe 404 en lo que no le toca.
- SUPPORT y VIEWER no ven correos, pagos ni el formulario de plan; ADMIN y
  BILLING sí.
- Foco visible en cada parada de teclado (las casillas de módulos lo
  muestran con el anillo de su etiqueta).
- Una cuenta que no es personal recibe 404 con la página genérica en
  `/interno`, `/interno/empresas`, `/interno/bitacora`, `/interno/personal`
  y `/interno/demostraciones` (pendiente de WMS-87, cerrado).
- No probado: lector de pantalla real (solo axe y teclado).

## Verificación en navegador de WMS-106 (2026-12-01)

Mismo recorrido con los cuatro roles sobre las cinco pestañas de la ficha,
el listado con filtros combinados y la descarga: axe en 0 violaciones; cada
rol ve solo sus pestañas (ADMIN: las cinco; SUPPORT: Resumen, Configuración,
Consumo e Historial; BILLING: Resumen, Plan y pagos, Consumo e Historial;
VIEWER: Resumen y Consumo); la descarga responde 200 a ADMIN y BILLING y 404
a los demás; solo ADMIN y BILLING ven pagos y el correo del titular.

## Verificación en navegador de WMS-109 (2026-12-01)

`/interno/monitoreo` con la cuenta demo como ADMIN, en escritorio (1280 px,
claro) y teléfono (390 px, oscuro): apagado con la app compilada
(«Monitoreo no configurado» y la lista de lo que falta) y encendido con
`npm run dev` contra el IMDSv2 y el CloudWatch falsos de las pruebas (CPU,
red, verificación de estado, memoria y disco). axe-core (WCAG 2.1 A/AA y
buenas prácticas): 0 violaciones en los cuatro casos; sin desborde
horizontal. No probado contra AWS real.

## Dependencias externas

- **WMS-109:** lo construido no necesita nada para funcionar apagado. Para
  encenderlo: confirmar cuenta y región, crear la política IAM de solo
  lectura y el rol de la instancia, exigir IMDSv2, autorizar el costo de
  `GetMetricData` y poner `MONITORING_DRIVER=cloudwatch` (pasos exactos en
  `docs/MONITOREO.md`). Decisiones aparte: instalar CloudWatch Agent
  (memoria y disco, métricas personalizadas con costo mensual) y la copia
  inmutable de la bitácora con S3 Object Lock (evaluada, no activada).
- **WMS-107:** herramienta de escaneo antimalware para adjuntos (no hay
  ninguna instalada). Desde WMS-107 cada adjunto se guarda como «En
  revisión de seguridad» (`PENDING`) y nadie lo puede descargar; se abre
  cuando el fundador decida el escáner (WMS-109 o un paso propio).

## Decisiones pendientes del fundador

- Tiempos de SLA por prioridad y horas incluidas por plan (WMS-108): sin
  ellos se usan valores provisionales marcados como no contractuales.
- Si los nombres de personas que aparecen junto a operaciones (quién
  registró un movimiento) deben ocultarse también al soporte.
- Quitar los comentarios que ya existen en todo el repositorio (paso
  propio).

## Riesgos que quedan

Ver `docs/seguridad/REVISION_CONSOLA.md`.
