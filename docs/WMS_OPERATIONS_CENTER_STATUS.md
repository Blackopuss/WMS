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
| WMS-109 Monitoreo con CloudWatch | Pendiente; **necesita datos y autorización del fundador** | — | — |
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

## Dependencias externas

- **WMS-109:** cuenta y región de AWS, rol IAM de solo lectura para la
  aplicación, rol de publicación para la instancia, decidir si se instala
  CloudWatch Agent, autorización de costos (CloudWatch y, si se quiere, S3
  Object Lock para la copia inmutable de la bitácora).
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
