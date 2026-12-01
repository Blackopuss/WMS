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
| WMS-108 SLA y contratos | Hecha; **valores de SLA provisionales, no contractuales** | 0099 | ver historial de la rama |
| WMS-109 Monitoreo con CloudWatch | Preparado y apagado (`MONITORING_DRIVER=off`): pantalla, lector y pruebas listos; **espera al fundador** para encenderlo (cuenta y región, rol IAM de solo lectura en la instancia, IMDSv2, autorización de costos; ver `docs/MONITOREO.md`) | 0101 | ver historial de la rama |
| WMS-110 Base de conocimiento interna | Hecha (sin revisión en navegador) | 0100 | ver historial de la rama |
| WMS-111 Búsqueda de la consola | Hecha, con la fuente de artículos de WMS-110 | 0102 | ver historial de la rama |
| WMS-112 Avisos de soporte al personal (contador, «Por atender» y correo opcional por persona) | Hecha (revisor independiente «unir», menores corregidos; sin revisión en navegador) | 0108 | ver historial de la rama |

## Chats abiertos (2026-12-01, 03:46 UTC)

Por indicación del fundador, cada paso lo implementa un chat nuevo con Opus
5.5 en esfuerzo medio, en su propia rama desde `claude/focused-johnson-vv8mzp`
(`2fa43cf`); reporta a quien coordina (`session_01QMjUPTrCDPf1WUzCyXHrsh`),
pasa por un revisor independiente y quien coordina lo une.

| Paso | Sesión | Rama | ADR |
| --- | --- | --- | --- |
| WMS-108 SLA y contratos | `session_01QMjUPWrWPeZJDiseY6fcJG` | `claude/wms-108-sla` | 0099 |
| WMS-110 Base de conocimiento | `session_01QMjUPUTAeBwdN6DQ3muDmR` | `claude/wms-110-conocimiento` | 0100 |
| WMS-109 Monitoreo con CloudWatch | (ver su sesión en el historial) | `claude/wms-109-monitoreo` | 0101 |
| WMS-111 Búsqueda de la consola | `session_01QMjUPVT4Dp8JK2N1VkE81z` | `claude/wms-111-busqueda-consola` | 0102 |

Los cuatro pasaron por revisor independiente (WMS-108 en dos vueltas; los
demás con «unir» y menores corregidos) y quedaron unidos el 2026-12-01 en
este orden: WMS-111, WMS-110 (con la fuente de artículos de la búsqueda),
WMS-108 y WMS-109.

## Segunda tanda (2026-12-01, tarde)

| Paso | Sesión | Rama | ADR |
| --- | --- | --- | --- |
| Prueba de estrés, fase A (comando `stress:company`) | `session_01QMjUPTZvRRGHFfEjdMWNXe` | `claude/prueba-de-estres` | 0103 si hace falta |
| WMS-100 Pendientes bajos de la auditoría 6 | `session_01QMjUPUzfiiZWopu2X6FtFY` | `claude/wms-100-seguridad` | 0104 si hace falta |
| WMS-91 Rendimiento del servidor | `session_01QMjUPW8xKfNKM4xEsqyfdz` | `claude/wms-91-rendimiento` | 0105 |
| WMS-33 Indicadores de producción y calidad | `session_01QMjUPWemi22jT11pRs6hCH` | `claude/wms-33-indicadores-produccion` | 0106 |
| WMS-29B Orden de reproceso | `session_01QMjUPV7JpvMeuE5g9PvQRD` | `claude/wms-29b-reproceso` | 0107 |
| WMS-112 Avisos al personal de la mesa de ayuda | `session_01QMjUPWSV2MJtxftdQYgw67` | `claude/wms-112-avisos-soporte` | 0108 |

Los seis pasaron por revisor independiente (todos «unir»; WMS-29B tuvo que quitar comentarios antes) y quedaron unidos el 2026-12-01 en este orden: fase A, WMS-100 (con WMS-113, `cross-spawn`, que salió de su revisión), WMS-33, WMS-91, WMS-112 y WMS-29B. La fase B de la prueba de estrés queda pendiente (ver `MEMORY.md`).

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

- Tiempos de SLA por prioridad, calendario y días festivos (WMS-108): la
  plantilla «Soporte estándar (provisional)» trae valores provisionales
  marcados «Provisional, no contractual» y sin festivos; se cambian en
  `/interno/soporte/sla`. También: si la empresa debe ver su SLA, si
  «Esperando al cliente» pausa la resolución y el umbral de «Por vencer»
  (ADR 0099).
- Si los nombres de personas que aparecen junto a operaciones (quién
  registró un movimiento) deben ocultarse también al soporte.
- Quitar los comentarios que ya existen en todo el repositorio (paso
  propio).

## Riesgos que quedan

Ver `docs/seguridad/REVISION_CONSOLA.md`.
