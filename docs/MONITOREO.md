# Monitoreo del servidor con CloudWatch (WMS-109)

Guía para el fundador. Decisión técnica en `docs/adr/0101-monitoreo-con-cloudwatch.md`.

## Qué hay hoy

- La consola interna tiene la sección **Monitoreo** (`/interno/monitoreo`),
  visible para el personal con «Ver la salud de la instalación»
  (Administración, Soporte y Consulta; Cobranza no).
- Muestra la salud de la instalación (base, worker, cola, respaldo, errores,
  almacenamiento) igual que Inicio.
- Las métricas del servidor (CPU, red, verificación de estado y, con el
  agente, memoria y disco) **están apagadas**: `MONITORING_DRIVER=off`. Con
  eso la aplicación no hace ninguna llamada a AWS y la pantalla dice
  «Monitoreo no configurado» con la lista de lo que falta.
- No se creó nada en AWS, no se instaló CloudWatch Agent y no hay llaves de
  AWS en ningún lado.

## Lo que necesita el fundador para encenderlo

1. Confirmar cuenta y región (hoy se espera la instancia «WMS»
   `i-013f6c72a826ac873` en us-east-2, Ohio).
2. Autorizar el costo (sección «Costos»).
3. Crear la política y el rol (abajo) y asignarlo a la instancia.
4. Exigir IMDSv2 en la instancia.
5. En el servidor, en `/srv/almacen/shared/.env.local`, cambiar
   `MONITORING_DRIVER=off` por `MONITORING_DRIVER=cloudwatch` y reiniciar la
   app (`sudo systemctl restart almacen-web`).
6. Abrir **Monitoreo** en la consola. Si algo falta, la pantalla dice qué.

`MONITORING_REGION` y `MONITORING_INSTANCE_ID` son opcionales: si no se
ponen, la app las lee de los metadatos de la propia instancia.

## Política IAM mínima (solo lectura)

Nombre sugerido: `waresys-monitoreo-lectura`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "LeerMetricasDeCloudWatch",
      "Effect": "Allow",
      "Action": ["cloudwatch:GetMetricData", "cloudwatch:ListMetrics"],
      "Resource": "*"
    }
  ]
}
```

`GetMetricData` y `ListMetrics` no admiten permisos por recurso en IAM, por
eso `Resource` es `*`. No da permiso de escribir métricas, crear alarmas ni
leer nada fuera de CloudWatch.

### Rol para la instancia

Política de confianza del rol (solo EC2 puede asumirlo):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "ec2.amazonaws.com" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

Desde la consola de AWS: IAM › Roles › Crear rol › «Servicio de AWS» › EC2 ›
adjuntar la política `waresys-monitoreo-lectura` › nombre
`waresys-monitoreo`. Después EC2 › Instancias › «WMS» › Acciones ›
Seguridad › «Modificar el rol de IAM» › elegir `waresys-monitoreo`.

Lo mismo con la línea de comandos (desde una computadora con permisos de
administración, no desde el servidor):

```bash
aws iam create-policy --policy-name waresys-monitoreo-lectura \
  --policy-document file://politica-lectura.json
aws iam create-role --role-name waresys-monitoreo \
  --assume-role-policy-document file://confianza-ec2.json
aws iam attach-role-policy --role-name waresys-monitoreo \
  --policy-arn arn:aws:iam::<cuenta>:policy/waresys-monitoreo-lectura
aws iam create-instance-profile --instance-profile-name waresys-monitoreo
aws iam add-role-to-instance-profile --instance-profile-name waresys-monitoreo \
  --role-name waresys-monitoreo
aws ec2 associate-iam-instance-profile --region us-east-2 \
  --instance-id i-013f6c72a826ac873 \
  --iam-instance-profile Name=waresys-monitoreo
```

### IMDSv2 obligatorio

```bash
aws ec2 modify-instance-metadata-options --region us-east-2 \
  --instance-id i-013f6c72a826ac873 \
  --http-tokens required --http-endpoint enabled \
  --http-put-response-hop-limit 1
```

Con `--http-put-response-hop-limit 1` solo los procesos de la propia
instancia (la app corre directo en el sistema, no en Docker) obtienen el
token; MySQL corre en Docker y no lo necesita.

## Cómo obtiene las credenciales la app

Nunca de variables con llaves fijas. En cada consulta (con caché):

1. `PUT http://169.254.169.254/latest/api/token` (token de IMDSv2, 6 horas).
2. `GET .../meta-data/iam/security-credentials/` y la del rol: credenciales
   temporales que AWS rota solo.
3. Firma la consulta a `https://monitoring.<región>.amazonaws.com/` con
   SigV4 (el mismo código que ya firma R2) e incluye el token de sesión.

Las credenciales quedan en memoria del proceso hasta 5 minutos antes de
vencer; nunca en disco, en la base ni en el registro. Si AWS responde que
vencieron, se vuelven a pedir.

## Qué consulta y cada cuánto

- Por cada vista: una llamada `GetMetricData` con 4 métricas de la instancia
  (`CPUUtilization`, `NetworkIn`, `NetworkOut`, `StatusCheckFailed`) más 2 si
  el agente publica memoria y disco, y dos llamadas `ListMetrics` para saber
  si el agente está instalado.
- Ventanas: últimas 3 horas (cada 5 minutos) o últimas 24 horas (cada 15
  minutos). El monitoreo básico de EC2 publica cada 5 minutos.
- El resultado se guarda **un minuto** en memoria (15 segundos si hubo un
  error): recargar no vuelve a llamar a AWS. Nada consulta CloudWatch en
  segundo plano; solo cuando alguien del personal abre la pantalla.

## Costos

Fuente: página de precios de CloudWatch, https://aws.amazon.com/cloudwatch/pricing/
(consultada el 2026-12-01). Lo que se pudo confirmar textualmente:

- Las métricas básicas de EC2 se envían gratis: «Most AWS Services (EC2, S3,
  Kinesis, etc.) send metrics automatically for free to CloudWatch».
- El nivel gratuito incluye «1 Million API requests (not including
  GetMetricData, GetInsightRuleReport and GetMetricWidgetImage: these 3
  operations are always charged)». Es decir: **`GetMetricData` siempre se
  cobra**; `ListMetrics` entra en el millón de peticiones gratuitas (la página
  habla de «API requests» en general, sin nombrarla).
- `GetMetricData` se cobra por métrica pedida: «Each request can include up
  to five statistics for a single metric». **La cifra por cada 1,000 métricas
  no se pudo leer textualmente** en la consulta automática de la página: hay
  que verla en la pestaña de API de esa página para US East (Ohio) antes de
  autorizar. No se escribe aquí una cifra que no se confirmó.
- Estimación de volumen (no de dinero): cada vista pide de 4 a 6 métricas.
  Con la caché de un minuto, el máximo teórico es 60 vistas por hora por
  ventana; en la práctica son las veces que el personal abre la pantalla.
  Ejemplo: 20 vistas al día durante 30 días son 600 llamadas y de 2,400 a
  3,600 métricas pedidas al mes.

### Si se instala CloudWatch Agent (memoria y disco)

- EC2 no publica memoria ni disco; hace falta el agente en la instancia, con
  un rol que además tenga `cloudwatch:PutMetricData` (otra política, solo de
  escritura de métricas, para la instancia).
- Lo que publica el agente son **métricas personalizadas** con costo mensual
  por métrica. La página da como ejemplo «$0.30 per custom metric» en el
  primer tramo, e incluye en el nivel gratuito «10 Metrics (of Custom Metrics
  and Detailed Monitoring Metrics)». Con `mem_used_percent` y
  `disk_used_percent` de una partición son 2 métricas (más si se publican más
  particiones o dimensiones). Verificar en la página antes de instalar.
- La app no necesita cambios: si encuentra esas métricas en el espacio
  `CWAgent` con la dimensión `InstanceId`, las muestra (prefiere la partición
  `/`). Configurar el agente con `append_dimensions` que incluya
  `InstanceId`.
- Instalar el agente toca el servidor, no el repositorio: es una decisión
  aparte del fundador.

## Qué no hace

- No escribe en AWS, no crea alarmas ni paneles, no avisa por correo por
  umbrales del servidor (eso seguiría siendo `ALERT_EMAIL` con `checkHealth`).
- No sustituye `/api/salud`.

## Evaluación: copia inmutable de la bitácora de plataforma con S3 Object Lock

**Solo evaluación; no se implementó ni se activó nada.**

Objetivo: que lo que hace el personal (`platform_audit_event`, ya de solo
agregar en la base) tenga además una copia que ni quien comprometa el
servidor ni un administrador de la cuenta pueda borrar.

Lo que dice la documentación de AWS
(https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html,
consultada el 2026-12-01):

- «Object Lock works only in buckets that have S3 Versioning enabled.»
- Modo **compliance**: «a protected object version can't be overwritten or
  deleted by any user, including the root user in your AWS account»; el modo
  no se puede cambiar ni el periodo acortar.
- Modo **governance**: nadie borra ni cambia la retención salvo quien tenga
  el permiso especial `s3:BypassGovernanceRetention` y lo pida explícitamente.
- También hay «legal hold», independiente del periodo.
- Esa página **no dice** si se puede activar en un bucket existente ni si
  Object Lock tiene un cargo propio; verificar en la documentación y en la
  página de precios de S3 antes de decidir. Los objetos guardados pagan el
  almacenamiento y las peticiones normales de S3.

Propuesta si se aprueba (sería un paso propio):

1. Un bucket nuevo y dedicado, con versionado y Object Lock, retención por
   omisión en modo governance al principio (por ejemplo, 1 año) y compliance
   cuando se confirme que funciona, porque compliance no se puede deshacer y
   los objetos se pagan hasta que vence su retención.
2. Una ronda diaria del worker que escribe un archivo NDJSON con los eventos
   nuevos del día (id, acción, resultado, fecha, quién; sin secretos) y una
   cadena de hashes (cada archivo incluye el hash del anterior), para
   detectar huecos.
3. Un rol de la instancia **solo** con `s3:PutObject` en ese bucket: sin
   `DeleteObject`, `PutObjectRetention` ni `BypassGovernanceRetention`.
4. Volumen esperado: la bitácora de plataforma es chica (acciones del
   personal), así que el costo lo pone sobre todo el mínimo de peticiones y
   almacenamiento; estimarlo con la página de precios de S3 cuando se decida.

Riesgos: con compliance un error de configuración (retención muy larga)
cuesta hasta que vence y no se corrige; quien comprometa la instancia puede
escribir archivos falsos (no borrar los buenos): la cadena de hashes lo
delata.

## Pendiente

- Probar contra la cuenta real (formato exacto de las respuestas y códigos
  de error de CloudWatch).
- Alarmas o avisos por umbrales del servidor.
- Decidir la copia inmutable de la bitácora.
