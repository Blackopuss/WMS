# Plataforma: operación de la instalación (`platform/ops`)

## Responsabilidad

Salud de la instalación y alertas al equipo que la opera: base, latido del
worker, cola detenida, último respaldo y errores recientes.

## Servicios públicos (`index.ts`)

| Grupo | Archivo | Qué ofrece |
| --- | --- | --- |
| Salud | `health.ts` | `checkHealth` (lo responde `/api/salud`, solo estados), `writeWorkerHeartbeat`, `heartbeatFile` y umbrales |
| Alertas | `alerts.ts`, `alert-rules.ts` | `runAlertRound`: el worker la corre cada minuto y avisa a `ALERT_EMAIL` solo los cambios |
| Monitoreo (WMS-109) | `monitoring.ts`, `monitoring-config.ts`, `imds.ts`, `cloudwatch.ts`, `aws-http.ts`, `aws-xml.ts` | `getServerMonitoring(viewerUserId, ventana)`: métricas de la instancia EC2 desde CloudWatch para `/interno/monitoreo`; vuelve a comprobar `console.health.read`. Con `MONITORING_DRIVER=off` (omisión) no llama a AWS y responde lo que falta |

Algo nuevo que deba vigilarse se agrega a `checkHealth` y su frase a `LABELS`
de `alerts.ts`; nunca una revisión aparte.

## Permisos, tablas, ajustes y trabajos

Ninguno (no es de una empresa).

## Monitoreo (WMS-109, ADR 0101)

- Credenciales solo del rol de la instancia por IMDSv2 (`imds.ts`), en
  memoria hasta 5 minutos antes de vencer; nunca llaves en el entorno.
- Cliente propio del protocolo Query de CloudWatch (`cloudwatch.ts`:
  `GetMetricData` y `ListMetrics`), firmado con `signV4` de
  `@/platform/files` y el token de sesión; sin SDK. Respuestas XML leídas
  con `aws-xml.ts` en una sola pasada (sin expresiones regulares sobre el
  contenido; 1 MB, 32 niveles y 100,000 elementos como tope).
- Variables: `MONITORING_DRIVER` (`off`, `cloudwatch`),
  `MONITORING_REGION` e `MONITORING_INSTANCE_ID` (opcionales; si no, de los
  metadatos), `MONITORING_TIMEOUT_MS`; `MONITORING_IMDS_ENDPOINT` y
  `MONITORING_CLOUDWATCH_ENDPOINT` solo para pruebas (loopback, nunca en
  producción).
- Caché de la vista: un minuto (15 s tras un error), por proceso; las
  visitas simultáneas comparten la consulta en curso.
- Pruebas: `tests/platform/monitoring.int.test.ts` contra
  `tests/setup/fake-aws.ts` (IMDSv2 falso y CloudWatch falso que verifica la
  firma con código propio), y `aws-xml.test.ts`, `monitoring-config.test.ts`.
- Guía del fundador: `docs/MONITOREO.md`.

## ADR

0024 (despliegue), 0025 (alertas operativas), 0101 (monitoreo con CloudWatch).
