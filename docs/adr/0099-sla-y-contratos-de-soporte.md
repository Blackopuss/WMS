# ADR 0099 — SLA y contratos de soporte

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-108 (cuarta entrega del
«WMS Operations Center») · Usa ADR 0096 (roles del personal y bitácora de
plataforma), ADR 0097 (ficha de empresa en la consola) y ADR 0098 (mesa de
ayuda)

## Contexto

La mesa de ayuda (WMS-107) ya guarda cuándo se abrió un ticket, cuándo lo
contestó el personal por primera vez, cuándo quedó resuelto y cuándo se
cerró, pero nadie sabe si se atendió a tiempo. El fundador pidió medir el
servicio contra tiempos comprometidos (SLA) por prioridad, en horario hábil,
y registrar qué contrato de soporte tiene cada empresa y cuántas horas
incluye al mes. **No hay valores de SLA decididos por el fundador**: los que
se siembran son provisionales y no contractuales.

## Flujo operativo

1. **Plantillas.** En la consola, «SLA» (`/interno/soporte/sla`) lista las
   plantillas: tiempos de primera respuesta y de resolución por prioridad
   (P1 a P4) en minutos hábiles, calendario (días hábiles, horario, zona
   horaria y días festivos) y si es contractual. Una de ellas es la
   «plantilla por omisión». Quien administra SLA crea o edita plantillas y
   elige la de omisión, confirmando con contraseña y código.
2. **Contratos.** En la ficha de la empresa, pestaña «Soporte», se ve el
   contrato vigente, los anteriores y las horas registradas en tickets este
   mes y el anterior contra las horas incluidas. Quien administra SLA
   registra un contrato (plantilla, desde, hasta opcional, horas incluidas
   por mes opcional, notas) o corrige uno existente, con contraseña y código.
   Dos contratos de la misma empresa no se enciman en fechas.
3. **Medición.** Para cada ticket la consola calcula, al consultar, los dos
   relojes: primera respuesta y resolución, con su vencimiento y su estado.
   La lista de tickets muestra el estado del SLA de cada uno y permite
   filtrar «Vencidos»; la ficha del ticket muestra ambos relojes con su
   vencimiento y la plantilla que aplica; el Inicio de la consola cuenta los
   vencidos y los por vencer.
4. **La empresa no ve el SLA** en esta entrega.

## Decisión

### Plantillas (`support_sla_template`, de plataforma)

Columnas: nombre (3 a 80 caracteres, único sin distinguir mayúsculas),
`p1FirstResponseMinutes` … `p4ResolutionMinutes` (enteros de 1 a 100,000;
la resolución nunca es menor que la primera respuesta), `workDays` (días
ISO, `1` lunes a `7` domingo, como texto `"12345"`; al menos uno), `startMinute`
y `endMinute` (minutos desde medianoche, `0 ≤ inicio < fin ≤ 1440`),
`timeZone` (zona IANA que el servidor reconoce; por omisión
`America/Mexico_City`), `holidays` (lista JSON de fechas `AAAA-MM-DD`, hasta
60, sin repetir), `contractual` (falso por omisión) y `defaultKey` (`1` en la
plantilla por omisión, `NULL` en las demás; índice único: la base decide que
haya una sola). No se borran. Cambiar la de omisión es una transacción que
quita la marca a la anterior y se la pone a la nueva.

**Plantilla sembrada (provisional, no contractual).** La migración crea
«Soporte estándar (provisional)», marcada por omisión, con estos valores, que
**no decidió el fundador** y que la pantalla y este ADR marcan
«Provisional, no contractual»:

| Prioridad | Primera respuesta | Resolución |
| --- | --- | --- |
| P1 | 60 min hábiles | 540 (1 día hábil) |
| P2 | 240 (4 h) | 1,620 (3 días hábiles) |
| P3 | 540 (1 día hábil) | 2,700 (5 días hábiles) |
| P4 | 1,080 (2 días hábiles) | 5,400 (10 días hábiles) |

Calendario: lunes a viernes, 09:00 a 18:00, `America/Mexico_City`, **sin días
festivos**. Los festivos oficiales del artículo 74 de la Ley Federal del
Trabajo son: 1 de enero; primer lunes de febrero; tercer lunes de marzo; 1 de
mayo; 16 de septiembre; tercer lunes de noviembre; 1 de octubre cada seis
años, cuando hay cambio de Poder Ejecutivo Federal (2024, 2030…); 25 de
diciembre; y el día de elecciones ordinarias federales y locales en su
territorio. La lista se deja vacía porque cuáles se descansan es decisión
de la empresa que presta el soporte; la pantalla ofrece las fechas fijas y
movibles de un año (`statutoryHolidays`, función pura con prueba) para
copiarlas, sin las de elecciones ni el cambio de Ejecutivo, que dependen de
cada año.

### Contratos (`support_contract`, de empresa)

Columnas: empresa, plantilla, `startsOn` y `endsOn` (días del calendario de
la empresa; `endsOn` opcional, nunca antes de `startsOn`), `includedHours`
(horas por mes, 1 a 1,000, opcional), notas (hasta 500 caracteres), quién lo
registró y cuándo. No se borran: se corrigen (todas las columnas salvo la
empresa) o se termina poniendo `endsOn`. Las escrituras bloquean la fila de
la empresa (`SELECT … FOR UPDATE`, como los pagos manuales) y dentro de ese
candado comprueban que no se enciman con otro contrato; dos registros a la
vez se aplican uno tras otro y el segundo ve al primero.

**Qué plantilla mide un ticket:** la del contrato vigente el día del
calendario de la empresa en que se abrió el ticket; sin contrato, la
plantilla por omisión. Cambiar una plantilla o un contrato recalcula los
vencimientos de los tickets que mide (todo se deriva: no hay copia por
ticket). Sin ninguna plantilla por omisión (no ocurre: la migración la
siembra y no se puede quitar la marca sin dársela a otra) el ticket queda
«Sin SLA».

### Tiempo hábil (`src/platform/support/business-time.ts`, puro)

- `addBusinessMinutes(desde, minutos, calendario)` y
  `businessMinutesBetween(desde, hasta, calendario)` recorren los días del
  calendario local de la zona de la plantilla: cada día hábil que no es
  festivo aporta la ventana `[inicio, fin)` convertida a UTC con la regla de
  esa zona en esa fecha (`zonedDateTimeToUtc`, con `Intl`), así que un
  cambio de horario se respeta aunque México ya no lo use. Se calcula en
  milisegundos y los minutos se truncan.
- Una hora local que se repite por un cambio de horario se toma la primera
  vez; una que no existe (el salto de primavera) se recorre lo que dura el
  salto (02:30 pasa a 03:30). Con horarios de oficina no ocurre.
- Sumar tiempo hábil recorre como mucho 3,700 días (`DAY_SCAN_MAX`); si la
  meta no se alcanza ahí, lanza `NoBusinessTimeError` en vez de quedarse en
  un ciclo. Por eso **al guardar una plantilla se rechaza toda meta que el
  horario no alcance en ese rango**: `guaranteedBusinessMinutes` calcula lo
  que cualquier día de inicio alcanza seguro (semanas completas del rango
  menos una de margen, por días hábiles, menos los festivos, por los
  minutos del día menos lo que cambie el reloj de la zona en el año) y,
  además, se prueba la meta más larga desde hoy. El mensaje dice cuántos
  minutos hábiles se pueden medir con ese horario (por ejemplo, de 09:00 a
  09:20 de lunes a viernes no se puede pedir una resolución de 100,000
  minutos).
- Si aun así una plantilla guardada no alcanza (alguien la cambió en la
  base, o una regla futura cambia), la medición de ese ticket atrapa el
  error, lo registra (`support.sla_unmeasurable`) y la consola muestra
  «No se puede calcular» en ese ticket; la lista, la ficha y el Inicio
  siguen funcionando, y ese ticket no cuenta como vencido ni por vencer.

### Relojes

- **Primera respuesta:** de `createdAt` a `firstStaffResponseAt`. No se
  pausa. Si la empresa cierra el ticket antes de que el personal conteste, el
  reloj se detiene al cerrar.
- **Resolución:** cuenta solo mientras el ticket está «Abierto», «En
  revisión» o «En progreso». **«Esperando al cliente» pausa el reloj** y
  «Resuelto» también (si la empresa lo reabre, sigue donde se quedó);
  «Cerrado» lo detiene para siempre.
- Para saber cuánto estuvo en cada estado se guarda el historial:
  `support_ticket_status_change` (de empresa, inmutable, nunca se borra:
  disparadores). Lo escriben **disparadores de la base** `AFTER INSERT` y
  `AFTER UPDATE` de `support_ticket` cada vez que cambia el estado (al
  crear, con su `createdAt`; al cambiar, con la hora UTC de la base,
  `UTC_TIMESTAMP(3)`, como el resto del repositorio):
  así todo camino que cambie el estado (la
  empresa o el personal) deja su renglón sin tocar los servicios de
  WMS-107. El disparador solo inserta en una tabla nueva y no lee otras
  tablas, pero sus llaves foráneas sí toman candados compartidos: la
  compuesta hacia `support_ticket`, cuya fila ya está bloqueada en exclusivo
  por la misma operación, y la de `organizationId` hacia `organization`,
  un candado compartido de la fila de la empresa. Ningún servicio que
  cambia un ticket toma después la empresa en exclusivo, y quien la toma en
  exclusivo (equipo, titularidad, contratos de soporte, pagos) no bloquea
  tickets, así que no hay ciclo; la revisión independiente tampoco
  encontró uno. Los tickets abiertos antes de esta migración reciben un
  renglón «Abierto» a su creación y, si hoy están en otro estado, otro a su
  `updatedAt` (aproximación anotada).

### Estado del SLA

Por reloj: **A tiempo** (corre y le queda más de 25 % del tiempo),
**Por vencer** (corre y le queda 25 % o menos), **Vencido** (se pasó, corra o
no), **En pausa** (resolución en «Esperando al cliente» sin haberse pasado),
**Cumplido** (se detuvo dentro del tiempo), **No aplica** (primera respuesta
de un ticket que la empresa cerró sin respuesta, dentro del tiempo) y **No
se puede calcular** (la plantilla no alcanza sus metas; ver arriba). El
estado de un ticket en la lista es el peor de sus dos relojes. El
vencimiento de un reloj que corre es `addBusinessMinutes(ahora, restante)`.

### Consultas

- La lista de tickets calcula el SLA solo de la página que muestra (una
  consulta trae el historial de esos tickets).
- El filtro «Vencidos» y los conteos de Inicio necesitan evaluar todos los
  tickets sin cerrar: se leen hasta `SLA_SCAN_MAX` (2,000) en el orden de la
  lista, se calcula en memoria y se pagina el resultado; si hay más, la
  pantalla dice que la revisión está incompleta (`truncated`).
- «Vencidos» son los tickets **sin cerrar** con algún reloj vencido.

### Horas del contrato

Las horas registradas (`support_ticket_time_entry`) de todos los tickets de
la empresa se suman por mes del calendario de la empresa
(`organization.timeZone`), el actual y el anterior, y se comparan con
`includedHours` del contrato vigente ese mes. Solo se muestra el total, nunca
qué ticket ni qué persona.

### Permisos del personal

| Permiso | ADMIN | SUPPORT | BILLING | VIEWER |
| --- | --- | --- | --- | --- |
| `console.sla.read` | sí | sí | sí | — |
| `console.sla.manage` | sí | — | sí | — |

`console.sla.manage` es **crítico**: crear o editar plantillas, elegir la de
omisión y registrar o corregir contratos piden contraseña y código en el
mismo envío (`confirmStaffAction`). Los envoltorios
`saveSlaTemplateWithConfirmation` y `saveSupportContractWithConfirmation`
validan primero todo lo que se puede rechazar (forma, metas alcanzables,
fechas, plantilla que existe, nombre libre, tope de 100 plantillas, contrato
de esa empresa, tope de contratos y encime) y, si algo falla, **devuelven
ese error sin llamar al núcleo**; solo con todo en orden gastan el código y
llaman al núcleo, que vuelve a validar bajo el candado. A quien no tiene
`console.sla.manage` el núcleo lo rechaza sin escribir y deja `DENIED`. `src/app` no importa los núcleos.

- Las pantallas de plantillas empiezan con
  `requireStaff("console.sla.read")`; la pestaña «Soporte» de la empresa
  aparece solo con ese permiso. Los servicios vuelven a comprobar con
  `assertStaffPermission` (deja `DENIED`).
- El estado del SLA en la lista, la ficha del ticket y el Inicio se calcula
  solo si quien mira tiene además `console.sla.read` (`staffMay`, sin evento
  de rechazo porque es un dato adicional de una pantalla permitida).
  BILLING ve contratos y horas totales, no tickets.

### Bitácora de plataforma

`console.sla_template_created`, `console.sla_template_changed`,
`console.sla_template_default` y `console.support_contract_saved`, en la
transacción de la operación. Las de contrato llevan la empresa; ninguna lleva
notas libres.

## Decisiones que el fundador puede cambiar

- **Los valores de la plantilla sembrada son provisionales** y no
  contractuales; el calendario sin festivos.
- «Esperando al cliente» y «Resuelto» pausan la resolución; la primera
  respuesta no se pausa.
- «Por vencer» cuando queda 25 % o menos.
- La plantilla aplica según el contrato vigente el día en que se abrió el
  ticket; cambiar una plantilla recalcula los tickets que mide.
- La empresa no ve su SLA ni su contrato (alternativa: mostrarlo en
  Configuración › Tickets de soporte).
- BILLING administra plantillas y contratos; SUPPORT solo los ve.
- Las horas incluidas son por mes de calendario y no se acumulan; solo se
  informa el excedente, no se cobra.
- No hay avisos cuando un ticket está por vencer (los agrega WMS-112, ADR 0108).

## Consecuencias

- Migración solo de expansión: tablas nuevas, disparadores sobre
  `support_ticket` que solo agregan renglones al historial. Volver a la
  versión anterior (`volver`) es seguro: ese código no lee las tablas nuevas
  y los disparadores, que viven en la base, siguen llenando el historial.
- El historial de estados crece un renglón por cambio de estado.
