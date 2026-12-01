# ADR 0101 — Monitoreo del servidor con CloudWatch (preparación sin credenciales)

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-109 (centro de operaciones)
· Usa ADR 0096 (roles del personal), ADR 0070 (cliente S3 propio y firma
SigV4), ADR 0024 (despliegue) y ADR 0025 (alertas operativas)

## Contexto

WARESYS corre en una EC2 de AWS en Ohio (`i-013f6c72a826ac873`, us-east-2).
La consola interna solo ve lo que dice `checkHealth` (base, worker, cola,
respaldo, errores, almacenamiento): nada del servidor mismo (CPU, red, estado
de la instancia, memoria, disco). El fundador pidió ver esas métricas en el
centro de operaciones, pero **todavía no hay cuenta confirmada, región
confirmada, rol IAM ni autorización de costos**. Este paso construye lo que
funciona sin AWS y queda listo para encenderse; no activa nada de pago, no
instala CloudWatch Agent, no pide ni guarda credenciales y no simula métricas.

## Flujo operativo

1. **Hoy (apagado).** `MONITORING_DRIVER=off` (valor por omisión). El
   personal con `console.health.read` (Administración, Soporte, Consulta) abre
   «Monitoreo» en la consola: ve la salud de `checkHealth` y, en lugar de
   números, «Monitoreo no configurado» con la lista de lo que falta. La
   aplicación no hace ninguna llamada a AWS.
2. **El fundador lo enciende** (pasos en `docs/MONITOREO.md`): crea la
   política IAM de solo lectura, la pone en un rol de la instancia, exige
   IMDSv2 en la instancia y escribe `MONITORING_DRIVER=cloudwatch` en el
   `.env.local` del servidor. Reinicia la app.
3. **Encendido.** Al abrir «Monitoreo», la app pide credenciales temporales
   al servicio de metadatos de la instancia (IMDSv2), firma con SigV4 una
   consulta `GetMetricData` a CloudWatch de la región de la instancia y pinta
   las series de las últimas 3 o 24 horas: CPU, red de entrada y salida y
   verificación de estado; si encuentra métricas de CloudWatch Agent
   (`ListMetrics`), también memoria y disco. El resultado se guarda un minuto
   en memoria: recargar la pantalla no vuelve a llamar a AWS.
4. **Si algo falla** (sin rol, permiso negado, región equivocada, AWS no
   responde), la pantalla dice qué pasó con un motivo propio y el código de
   AWS, nunca credenciales ni cabeceras.

## Decisión

### Dónde vive

En `src/platform/ops` (operación de la instalación, no de una empresa), junto
a `checkHealth`: `monitoring.ts` (servicio y caché), `monitoring-config.ts`
(lectura del entorno, pura), `imds.ts` (credenciales de la instancia),
`cloudwatch.ts` (cliente) y `aws-xml.ts` (lector de las respuestas, puro). La
firma es la misma `signV4` de `platform/files` (ADR 0070), que ahora se
exporta por su `index.ts`; con credenciales temporales se firma además la
cabecera `x-amz-security-token`.

### Sin SDK de AWS

Igual que con R2 (ADR 0070): dos operaciones de lectura (`GetMetricData` y
`ListMetrics`) por el protocolo Query de CloudWatch (POST
`application/x-www-form-urlencoded`, `Version=2010-08-01`, respuesta XML) y
tres peticiones al servicio de metadatos no justifican una dependencia. La
respuesta XML se lee en una sola pasada con `indexOf` que arma un árbol, sin
expresiones regulares sobre el contenido (regla de lectores de archivos,
auditoría 1): tope de 1 MB por respuesta, 32 niveles de profundidad y
100,000 elementos, y una entidad (`&amp;`) se busca solo en los 8 caracteres
siguientes, así que el trabajo es lineal en los bytes. Lo que no cumple es
`MalformedResponse` (revisión independiente: la primera versión volvía a
recorrer cada elemento anidado y era cuadrática).

### Credenciales

Solo del rol de la instancia por IMDSv2, en tiempo de ejecución: `PUT
/latest/api/token` (TTL de 6 horas), después `GET
/latest/meta-data/iam/security-credentials/` y la del rol. Nunca de
variables de entorno con llaves fijas: no existe ninguna variable para
llaves y la app no lee `AWS_ACCESS_KEY_ID`. Se guardan en memoria del
proceso hasta 5 minutos antes de su `Expiration`; nunca en disco, en la base
ni en el registro. La región y el id de la instancia también se leen de los
metadatos (`placement/region`, `instance-id`); `MONITORING_REGION` y
`MONITORING_INSTANCE_ID` solo los fijan si se quiere (se validan con su
forma).

### Red

- CloudWatch: `https://monitoring.<región>.amazonaws.com/`, armado con la
  región validada (`[a-z]{2}(-[a-z]+)+-[0-9]`). Metadatos:
  `http://169.254.169.254` fijo.
- `MONITORING_CLOUDWATCH_ENDPOINT` y `MONITORING_IMDS_ENDPOINT` existen solo
  para las pruebas: se aceptan únicamente fuera de producción y hacia
  `127.0.0.1`/`localhost`; en producción se rechazan (la configuración
  queda «mal configurada»).
- Sin redirecciones, sin proxy del entorno, tiempo por intento acotado
  (`MONITORING_TIMEOUT_MS`, 5,000 por omisión, 500 a 15,000), hasta 2 intentos
  ante red, 429 o 5xx. Los errores son `MonitoringError` (operación, estado,
  código de AWS): nunca el cuerpo completo, la cabecera de autorización ni la
  credencial.

### Qué se consulta

`AWS/EC2` con dimensión `InstanceId`: `CPUUtilization` (Average),
`NetworkIn` y `NetworkOut` (Sum, mostrado como KB/s promedio del periodo) y
`StatusCheckFailed` (Maximum). Ventanas: 3 horas con periodo de 300 s
(monitoreo básico de EC2, 5 minutos) o 24 horas con periodo de 900 s. Con el
agente: `ListMetrics` en `CWAgent` filtrado por `InstanceId`, primero
`mem_used_percent` y `disk_used_percent` (se prefiere la partición `/`);
sin agente esas series no se muestran y la pantalla dice que hace falta
instalarlo. Una llamada a `GetMetricData` por vista (4 a 6 métricas) más, con
el driver encendido, dos `ListMetrics`.

### Permisos

Pantalla `/interno/monitoreo` con `requireStaff("console.health.read")`
(Administración, Soporte, Consulta; no Cobranza) y entrada en la barra
lateral con ese permiso. El servicio `getServerMonitoring(viewerUserId)`
vuelve a comprobar con `assertStaffPermission` (deja el evento `DENIED`).
Sin permisos, tablas ni migraciones nuevas. Ver no deja bitácora (es lectura
de operación, como `/api/salud`).

### Lo que no hace

- No escribe en AWS (`PutMetricData`), no crea alarmas ni paneles, no instala
  el agente ni toca `deploy/` salvo la plantilla del entorno.
- No reemplaza `/api/salud` ni las alertas de PIL-04: es una vista.
- S3 Object Lock para una copia inmutable de `platform_audit_event`: solo se
  evalúa en `docs/MONITOREO.md`; no se implementa.

## Consecuencias

- Con `off` nada cambia en producción y no hay costo.
- Al encender, el costo es el de `GetMetricData` (no entra en el nivel
  gratuito de CloudWatch) por métrica pedida; la caché de un minuto lo acota a
  lo que el personal abra, y varias visitas simultáneas al vencer la caché
  comparten una sola consulta en curso. Si se instala el agente, sus métricas son
  métricas personalizadas con costo mensual propio (ver `docs/MONITOREO.md`).
- La firma está probada contra un CloudWatch falso que la verifica con
  código propio, y los metadatos contra un IMDSv2 falso. **Sin una cuenta
  real no está probado** que CloudWatch acepte la petición tal cual ni el
  formato exacto de sus respuestas reales.

## Decisiones que el fundador puede cambiar

- Quién ve la pantalla (hoy `console.health.read`).
- Ventanas y periodos (3 h a 5 min, 24 h a 15 min) y la caché de un minuto.
- Leer región e instancia de los metadatos en lugar de fijarlas.
- Instalar CloudWatch Agent (memoria y disco) y su costo.
- Usar el SDK de AWS en vez del cliente propio.

## Pendiente

- Probar contra la cuenta real (formato de respuesta, códigos de error).
- Alarmas de CloudWatch o avisos a `ALERT_EMAIL` por umbrales del servidor.
- Copia inmutable de la bitácora de plataforma con Object Lock (decisión y
  costo del fundador).
