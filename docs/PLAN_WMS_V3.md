# Plan WMS v3

Actualizado: 2026-11-13 (estado de los pasos cerrados). Revisión del plan v2 contra las
[instrucciones generales del fundador](INSTRUCCIONES_WMS.md), que mandan sobre
este plan. Reemplaza los pasos pendientes de [`PLAN_WMS_V2.md`](PLAN_WMS_V2.md);
el detalle de los pasos ya cerrados sigue allí. Las secciones «especificación
x.y» citadas son de [`ESPECIFICACION_WMS_v5.md`](ESPECIFICACION_WMS_v5.md).

## Estado al 2026-12-01

- **Reglas nuevas del fundador:** sin comentarios en el código (`AGENTS.md`, «Reglas»); commits sin ninguna atribución a IA; el servidor de AWS es **solo de pruebas** y cada cliente tendrá su propio VPS con una instalación limpia (sugerido 4 vCPU para unas 20 personas a la vez, confirmado con `npm run load:test` ahí).
- **Hechos y unidos el 2026-12-01** (cada uno con revisor independiente): centro de operaciones de la consola WMS-105 a WMS-112 (ADR 0096 a 0102 y 0108), prueba de estrés fase A (ADR 0103), WMS-100 (ADR 0104), WMS-113 (ADR 0002), WMS-91 (ADR 0105), WMS-33 (ADR 0106) y WMS-29B (ADR 0107). 3,792 pruebas en local.
- **Esperan al fundador:** fase B de la prueba de estrés (después de desplegar); valores reales de SLA; escáner antimalware para adjuntos; cuenta, rol IAM y costos para CloudWatch; probar `sellar-copiador` y `copiar-archivos --recount` en el servidor; las decisiones de los ADR 0103 a 0108; WMS-62 (integraciones) y WMS-47 (infraestructura).
- **Siguiente propuesto, sin abrir:** leer permisos y alcance una sola vez por petición (rendimiento con 2 núcleos; paso propio con revisor de seguridad); exportar los indicadores de producción y calidad; pasar Indicadores de almacén a `kpi-blocks`; enlace al reproceso desde «En restauración» y la ficha del producto.

## Qué cambió frente al v2

1. **Ordenado por las fases de las instrucciones** (sección 12): fundamentos →
   operación logística → gestión empresarial → inteligencia operativa →
   escalabilidad comercial. El orden lo dan las fases y las dependencias, no el
   número del paso.
2. **Almacenes y ubicaciones pasan a la Fase 1** y van **antes** de empaque y
   despacho: hoy hay un solo almacén con tres niveles fijos, y cada flujo que se
   construya sobre eso habría que rehacerlo (instrucciones 4.B, 11.10).
3. **Configuración por empresa como base** (instrucciones 2.1 y regla 11): un
   registro de parámetros por empresa antes de seguir agregando reglas fijas; el
   surtido de WMS-14 (estrategia y ubicación de preparación) se vuelve
   configurable ahí.
4. **Se agregan los huecos** que la revisión del 2026-11-10 encontró: acomodo
   (put-away) con recomendación, tarimas y contenedores, cross-docking, conteos
   cíclicos programados, picking por lotes y por zona, slotting, solicitudes de
   compra y comparación de proveedores, flujos de aprobación, campos
   personalizados, búsqueda global, roles de Gerencia, Producción y Calidad,
   historial de accesos y alertas, API y webhooks, almacenamiento externo de
   archivos y documentación técnica.
5. **API y facturación ya no esperan al piloto**: forman parte de la Fase 3,
   con la facturación fiscal como módulo independiente (instrucciones 4.N).
6. **Ventas (módulo H)** queda como paso reservado, sin programar, hasta que el
   fundador decida (ADR 0032).

## Cómo se usa este plan

- Un paso a la vez, en el orden de las fases. Un paso no empieza si su
  dependencia no está cerrada y cierra solo cuando se cumple su «Listo cuando» y
  pasan sus pruebas.
- **Flujo antes que pantalla (regla 15):** antes de programar un paso se
  escribe aquí su flujo operativo: quién lo hace, en qué dispositivo, qué
  valida, qué deja de rastro y qué se configura por empresa.
- **Configurable, no fijo (regla 11):** lo que admite más de una forma
  razonable va al registro de parámetros de la empresa (WMS-49) con un valor por
  omisión.
- Cada paso cierra con `npm run check` y `npm run build` en verde, un commit en
  español `WMS-xx: …` y CI en verde antes del siguiente.
- **No romper lo que hay:** las pruebas actuales siguen en verde;
  `npm run stock:reconcile` sin diferencias; cada tabla nueva de empresa en
  `TENANT_MODELS` y en `tests/isolation/two-companies.int.test.ts`; cada Server
  Action nueva en `REVIEWED`; cada permiso nuevo en la matriz y el catálogo; cada
  pantalla nueva del menú en `verify-a11y.mjs`.
- **Documentar al cerrar (instrucciones 10):** cada paso actualiza la
  documentación técnica que toca (módulo, modelo de datos, API, manual de rol).
- Mientras no haya producción, una migración puede cambiar o quitar columnas
  (ADR 0032); desde el primer despliegue, solo expansión.
- Pruebas críticas de la especificación 15 que cada paso deja probadas: **PC-n**.

## Pendientes que dejaron los pasos cerrados

Lo que sigue sin hacer después de los pasos cerrados, con el ADR de donde sale.
Lo que un ADR posterior o el `CHANGELOG.md` dio por cerrado no aparece aquí.

**Dónde quedó (2026-11-13):** el fundador pidió detenerse al cerrar WMS-39 y WMS-58; no se empieza ningún paso nuevo hasta que lo indique. Fases 1 y 2 cerradas; de la Fase 3 están hechos WMS-56, WMS-41, WMS-57 y WMS-58; transversales hechos: WMS-35, WMS-36 y WMS-39.

**Retomado (2026-11-14):** el fundador pidió trabajar WMS-60, los transversales de seguridad (WMS-40 y WMS-38), la propuesta de flujo de producción y calidad y pendientes de pasos cerrados. **Toda la tanda quedó cerrada y unida ese día:** WMS-19B (PDF del traslado, ADR 0048), WMS-57B (mensaje al archivar, ADR 0055), WMS-40 (sesiones del equipo, ADR 0059), WMS-39B (avisos por correo y resumen diario, ADR 0060), WMS-60 (API y webhooks, ADR 0058) y WMS-38 (terminales compartidas con PIN, ADR 0061). La propuesta de producción y calidad va en su sexta versión (2026-11-15), con todas las respuestas del fundador y sin preguntas abiertas (P7d y P8d se contestaron el 2026-11-16).

**En curso (2026-11-16):** **El fundador indicó empezar producción y calidad el 2026-11-16**, por WMS-59 (roles de producción y calidad) y en el orden de la sección 12 de la propuesta, **un paso a la vez: no se empieza el siguiente sin avisarle.** **WMS-59 quedó cerrado y unido ese mismo día (ADR 0062).** **Forma de trabajo de producción y calidad (fundador, 2026-11-16):** quien coordina reparte, revisa e integra, no implementa, y escribe poco en su chat para cuidar el contexto. Cada paso lo implementa un chat nuevo con el modelo Opus (`claude-opus-5-5`) en esfuerzo medio, en su propia rama creada desde `pruebas`: escribe su ADR con el flujo antes de programar, sube solo a su rama y manda su reporte y sus hallazgos a quien coordina. Documentación y pendientes chicos sin existencias ni permisos pueden ir con Sonnet (`claude-sonnet-5-5`) en esfuerzo medio. Lo que toca seguridad, permisos o existencias lo lee además un revisor independiente antes de unir, y sus hallazgos regresan al chat que implementó. Un chat que pasa de 400,000 tokens hace relevo a un chat nuevo. Lo que el fundador comenta o decide se anota el mismo día en `MEMORY.md`, el plan, `AGENTS.md` y el relevo. Antes de subir código, `npm run check` y `npm run build` en local, y después comprobar CI; un cambio solo de `.md` puede subirse directo a `pruebas` y `main`. En el primer paso que toque código se sube `timeout-minutes` de `.github/workflows/ci.yml` a 30. **Al cerrar cada paso, `main` queda igual que `pruebas`.** Sin emojis. **Pasos en paralelo (fundador, 2026-11-16, más tarde):** con la misma forma de trabajo, se abren a la vez los pasos cuyas dependencias ya están implementadas, cada uno en su chat y su rama independiente, y se unen a `pruebas` de uno en uno; esto reemplaza «un paso a la vez» (quien coordina avisa al abrir cada uno). Abierto por eso WMS-37 (fotos; **cerrado y unido el 2026-11-16**, ADR 0063), que no dependía de nada; al unirse WMS-59 se abren WMS-27, WMS-30A y WMS-30-0, y al unirse WMS-37, WMS-74. Los pasos «corazón» siguen yendo uno tras otro. **Transversales (fundador, 2026-11-16):** (WMS-68) un acceso es sospechoso por dispositivo o navegador nuevo y por muchos intentos fallidos; **sin país por IP por ahora** (sin base de países ni servicio externo): el país se agrega cuando haya servidor detrás de Cloudflare, que lo manda en una cabecera. (WMS-42) primera entrega con **registro y tareas**: registro de equipos (el tipo lo pone cada empresa), mantenimiento e incidencias, y además la tarea puede pedir un tipo de equipo y quien la toma dice cuál usa; como toca tareas, cuenta como paso «corazón». (WMS-67) **el almacenamiento externo será Cloudflare R2** («se piensa utilizar el R2 de Cloudflare»); se construye compatible con S3 pensando en R2, después de unir WMS-37 porque toca la misma área de archivos. Abiertos ese día, cada uno en su chat y su rama: WMS-68 (**cerrado y unido el 2026-11-16**, ADR 0064) y WMS-42 (**cerrado y unido el 2026-11-16**, ADR 0065); con WMS-42 unido se abrió WMS-30-0. **Estado al relevo de quien coordina (2026-11-16, 08:35 UTC):** cerrados y unidos WMS-59, WMS-42, WMS-68 y WMS-37; WMS-27 (ADR 0066) y WMS-30A (ADR 0067) cerrados y unidos después, igual que WMS-67 (ADR 0070) y WMS-74 (ADR 0069); WMS-30-0 (ADR 0068) cerrado y unido; WMS-74B (ADR 0071) y WMS-75 (ADR 0072) cerrados y unidos; WMS-28 (ADR 0073) cerrado y unido; en curso, cada uno en su chat y su rama, WMS-76 (interbloqueo de `lockRows` con varios ids, antes de WMS-29) y WMS-28B (solicitudes de producción); el detalle y los ids de sesión están en `docs/RELEVO.md`.

**Qué sigue cuando el fundador lo indique, en el orden de la tabla de fases:** producción y calidad (el flujo ya está decidido; el orden de pasos es el de la sección 12 de la propuesta, con WMS-59 primero, y cada paso escribe su ADR antes de programar), WMS-61 y WMS-62 (con decisión del fundador), WMS-63 (Ventas, espera decisión); transversales WMS-37 (requisito de producción), WMS-67, ~~WMS-42~~, WMS-68, WMS-47; después las Fases 4 y 5. Ya están hechos WMS-60, WMS-38 y WMS-40.

**Tanda abierta (2026-11-19):** el fundador pidió abrir todos los chats posibles a la vez con los pasos pendientes que no se pisan, y que el relevo de un chat que implementa sea a los 500,000 tokens. Abiertos: WMS-83 (ADR 0078), WMS-86 (rendimiento en teléfono, 0080; **quedó cerrado y unido el 2026-11-19**), WMS-66 (búsqueda global, 0081; **quedó cerrado y unido el 2026-11-19**), WMS-32 (indicadores de almacén, 0082; **quedó cerrado y unido el 2026-11-19**; WMS-34 y WMS-65 quedan desbloqueados, sin abrir), WMS-43 (asistente inicial, 0083; **quedó cerrado y unido el 2026-11-19**; WMS-44 y WMS-45 quedan desbloqueados, sin abrir; WMS-45 quedó cerrado sin hacer el 2026-11-20), WMS-88 (pendientes de avisos por correo y accesos, 0084), WMS-87 (pendientes chicos de interfaz; **quedó cerrado y unido el 2026-11-19**) y WMS-46 (manuales; **quedó cerrado y unido el 2026-11-19**). **WMS-83 quedó cerrado y unido el 2026-11-19; con él se abre WMS-84** (ADR 0079). Sin abrir: WMS-84 (después de WMS-83), producción WMS-29 → WMS-31 → WMS-30B → WMS-79 (uno tras otro, después de WMS-84), WMS-85, WMS-33, WMS-34, WMS-65, WMS-64, WMS-44, WMS-45 (cerrado sin hacer el 2026-11-20) y los que esperan al fundador (WMS-62, 69, 47, 48, 70). Detalle en «Relevo de quien coordina (2026-11-19)» de `docs/RELEVO.md`.

**Decisiones del fundador (2026-11-19, noche):** (1) **El alto a producción queda levantado:** WMS-29 (reporte, ya abierto), después WMS-30B (inspección de Calidad), WMS-31 (cierre) y WMS-79 (pedido → producción → embarque), uno tras otro y en ese orden, que es el de las dependencias de la sección 12 del flujo. (2) **Plantillas por giro (WMS-45): sin decidir.** El fundador dijo «no entiendo qué es esto de plantillas por giro»; se le explicó y **no se abre hasta que responda** [respondido el 2026-11-20: no se hace; cerrado sin hacer]. (3) **Empresa de demostración (WMS-44): sí.** (4) **Reactivar un almacén archivado (WMS-85): sí.** (5) **El repositorio se queda público** «en lo que pago el GitHub Pro»; después decide si vuelve a privado. Mientras sea público, el código y los documentos de seguridad están a la vista: nunca subir secretos ni datos reales. (6) **CI corre solo en `pruebas`** y no corre con cambios que solo tocan `.md`; **en `main`, una corrida cuando todo lo de `pruebas` ya pasó a `main`** (se lanza a mano con `workflow_dispatch` al cerrar una tanda). (7) **Pantalla para transferir la titularidad: sí** (WMS-90, número nuevo). (8) **«Todo lo demás, hoy»:** quedan confirmadas como están las decisiones que tomaron los pasos de ese día: lo rechazado al recibir no entra al inventario y sigue pendiente en la orden, y rechazar no pide permiso propio (WMS-84); desechar con autorización sin umbral (WMS-83); la foto del reporte de producción es obligatoria por omisión (WMS-29); Indicadores los ven titular, Administración, Supervisor y Gerencia, no Almacén (WMS-32); una lectura exacta abre el registro en la búsqueda (WMS-66); la baja de avisos por correo apaga todos los tipos y el historial de accesos se conserva 365 días (WMS-88); saltar un paso del asistente inicial no se recuerda (WMS-43); las sugerencias de reubicación las ven titular, Administración, Almacén, Supervisor, Consulta y Gerencia, sin aviso en Inicio (WMS-65); y los tableros no agregan pantalla nueva (WMS-34).

**Decisiones del fundador (2026-11-13):**

- El Almacenista de piso **no** pide compras ni correcciones de existencias: su rol se queda como está (ADR 0053 y 0055).
- El escaneo se hace con **lector USB** y con la **cámara en Android desde Chrome**; el iPhone no es requisito y no se agrega una librería de decodificación (ADR 0049).
- El Montacarguista **sí** reporta incidencias: el permiso se queda (ADR 0057).

- Avisos por correo (ADR 0060): que los avisos dirigidos a personas lleven su almacén o ubicación para revalidar el alcance al enviar; correo en HTML; enlace de baja sin entrar a la app; elegir los días del resumen; el resumen llama `listLowStock` una vez por persona suscrita (costoso con muchos mínimos); la limpieza de avisos y correos viejos no corre en empresas sin Inventario vigente.
- Tipos de incidencia configurables por empresa (ADR 0057). Las fotos de evidencia ya están (WMS-37, ADR 0063).
- Campos personalizados en documentos (órdenes de compra, pedidos de salida), filtros en ubicaciones y proveedores, y en las exportaciones de existencias y movimientos (ADR 0056).
- Surtir directo de una tarima; quien está limitado a zonas no ve tareas de surtido si «Preparación» queda fuera de su zona; agregar o quitar pedidos de una ola (ADR 0054, ADR 0043).
- Conteo de productos por serie; los conteos programados que nadie hizo no se cancelan solos (ADR 0050).
- Evidencia con fotos en aprobaciones; umbral por valor (ADR 0053).
- Repartir por cross-docking lo que llega en tarima o a pedidos ya surtidos; mandar lo dañado directo a cuarentena al recibir (ADR 0052).
- Reponer desde una tarima; reposición por demanda (ADR 0051).
- Trasladar una tarima entera entre almacenes (ADR 0048).
- Operar sin conexión (ADR 0049).
- Impresión directa a impresoras de etiquetas (ADR 0047).
- Devolver al proveedor lo que un cliente regresó y se rechazó (ADR 0046).
- Reconciliación, productos sin existencias y guía de primer uso siguen sin
  desglose para quien tiene alcance limitado (ADR 0038).
- Una reubicación entre dos zonas: el historial y la exportación muestran el
  movimiento a quien alcanza solo una de ellas (ADR 0038).
- Lo apartado sin ubicación (reservas a nivel producto) no se descuenta de lo
  «disponible» de una persona limitada (ADR 0038).
- Dimensiones de la ubicación (largo, ancho, alto) (ADR 0039, ADR 0042).
- Mover existencias no disponibles sin cambiar su estado (ADR 0039, ADR 0042).
- Mover una ubicación en el árbol no revisa la capacidad del nuevo padre, y
  cambiar una capacidad o una restricción no revisa lo que ya hay (ADR 0039).
- Las tareas pendientes hacia un destino no se descuentan de su capacidad al crear
  otra (ADR 0039, ADR 0042).
- La revisión previa de una importación no anticipa las restricciones: el producto
  falla al aplicarse (ADR 0039).
- Peso y volumen en la importación de productos (ADR 0039).
- Bloquear una ubicación por mantenimiento (ADR 0039).
- Bloqueo automático de lo caducado: hoy solo deja de proponerse al surtir (ADR 0040).
- Un ticket de salidas con dos lotes del mismo producto no cabe en el archivo; se
  registra a mano (ADR 0040).
- Varios lotes de una línea de recepción en lugares distintos: la ubicación es de la
  línea, no del lote (ADR 0040).
- Lo no disponible sigue sin poder contarse, también por lote (ADR 0040, ADR 0033).
- Lo que terminó con el control anterior de un producto no se reversa después del
  cambio (ADR 0040).
- Conteo por serie: hoy se corrige con un ajuste (ADR 0041).
- Series en archivos de existencias y de salidas importadas (ADR 0041).
- Elegir de una lista las series de una ubicación, además de escanearlas (ADR 0041).
- Lote y serie a la vez en un mismo producto (ADR 0041).
- Serie única en toda la empresa, no solo por producto (ADR 0041).
- Garantía de una serie (ADR 0041).
- Daños y diferencias al recibir: lo dañado entra en «Dañado» y no genera tarea (ADR 0042).
- Cercanía de la ubicación: coordenadas, recorrido o pasillo más cercano (ADR 0042).
- Registrar una entrada «en tarima» en un solo paso; la recepción sí lo hace (ADR 0043).
- Surtir directo de una tarima, sin sacarla antes (ADR 0043).
- Tarea de traslado de una tarima creada a mano (ADR 0043).
- Conteo por tarima, y cambiar el estado de lo que va dentro sin sacarlo (ADR 0043).
- «Sin acomodar» muestra la tarima como fila propia (ADR 0043).
- Contenedores dentro de contenedores; peso y volumen de la tarima vacía (ADR 0043).
- Verificar por presentación con código de barras propio (ADR 0044).
- Volumen y dimensiones del bulto; hoy solo peso (ADR 0044).
- Cancelar un pedido surtido o en empaque (ADR 0044).
- Reintento con clave por escaneo (ADR 0044).
- Andenes o puertas de salida, y mover bultos a ellos (ADR 0045).
- Despacho parcial de un pedido (ADR 0045).
- Catálogo de transportistas (hoy texto libre) y conexión con sus sistemas para
  generar guías (ADR 0045).
- Un embarque con pedidos de varios almacenes; hoy cada embarque es de su almacén
  (ADR 0045).
- El equipo muestra los almacenes y zonas de cada persona a quien tiene
  `platform.team.read`, aunque esté limitado a otros: aceptado por ahora
  (`docs/seguridad/AUDITORIA_5.md`).
- Una invitación pendiente conserva el alcance con que se emitió; reenviarla no lo
  revalida (`docs/seguridad/AUDITORIA_5.md`).
- Una pantalla para transferir la titularidad: el servicio existe (`ownership.ts`, USR-03B) pero ninguna ruta de `src/app` lo usa (salió de la revisión de los manuales, WMS-46).
- ~~Enlace a «Por inspeccionar» para el Inspector de calidad~~ **Resuelto con WMS-30B (2026-11-20):** Inicio e Inventario muestran el aviso al Inspector y «Por inspeccionar» abre la verificación.

## Resumen por fase

| Fase | Pasos (en orden) | Para qué |
| --- | --- | --- |
| 1. Fundamentos | ~~WMS-01..12~~, ~~WMS-49~~, ~~WMS-50~~, ~~WMS-18~~, ~~WMS-22A~~, ~~WMS-20~~, ~~WMS-71~~, ~~WMS-72~~, ~~WMS-73~~, ~~WMS-22B~~, ~~WMS-21A~~, ~~WMS-21B~~, ~~WMS-51~~ | Configuración por empresa, varios almacenes, ubicaciones configurables, alcance de permisos, lotes y series, documentación base |
| 2. Operación logística | ~~WMS-13, 13B, 14~~, ~~WMS-52~~, ~~WMS-53~~, ~~WMS-15~~, ~~WMS-16~~, ~~WMS-17~~, ~~WMS-19~~, ~~WMS-54~~, ~~WMS-55~~, ~~WMS-26~~, ~~WMS-36~~, ~~WMS-23~~, ~~WMS-24~~, ~~WMS-25~~ | Acomodo, tarimas, empaque, despacho, devoluciones, traslados, cross-docking, conteos cíclicos, etiquetas, cámara, reabastecimiento, olas |
| 3. Gestión empresarial | ~~WMS-56~~, ~~WMS-57~~, ~~WMS-58~~, ~~WMS-41~~, ~~WMS-59~~, WMS-27..31 (hechos: 27, 28, 28B, 29, 30A, 30-0, 30B, 31, 74, 74B, 75, 76, 79; 29B implementado en su rama, espera revisión), ~~WMS-60~~, ~~WMS-61~~ (fuera del plan), WMS-62, ~~WMS-63~~ (cerrado sin hacer), ~~WMS-83~~, ~~WMS-84~~, ~~WMS-85~~ | Aprobaciones, compras, campos personalizados, producción, calidad, roles, API y webhooks, facturación, Ventas (pendiente) |
| 4. Inteligencia operativa | ~~WMS-32~~, ~~WMS-33~~, ~~WMS-34~~, ~~WMS-64~~, ~~WMS-65~~, ~~WMS-66~~ | Indicadores, tableros, automatizaciones, slotting, búsqueda global |
| Transversal (piso, seguridad, infraestructura) | ~~WMS-35~~, ~~WMS-37~~, ~~WMS-38~~, ~~WMS-39~~, ~~WMS-40~~, ~~WMS-67~~, ~~WMS-42~~, ~~WMS-68~~, ~~WMS-82~~, WMS-47, ~~WMS-86~~, ~~WMS-87~~, ~~WMS-88~~ | PWA, fotos, PIN, incidencias, sesiones e historial de accesos, equipos, almacenamiento externo, ambientes |
| 5. Escalabilidad comercial | WMS-69, ~~WMS-43~~, ~~WMS-44~~, ~~WMS-45~~ (cerrado sin hacer), ~~WMS-46~~, WMS-70, WMS-48 | Licencias y usuarios adicionales, configuración inicial, demo, plantillas por giro, manuales, portal y monitoreo de clientes, lo comercial |

Los pasos transversales se intercalan cuando su dependencia está lista (por
ejemplo WMS-36, cámara, junto con la Fase 2; WMS-40, sesiones, cuando haga
falta antes de un piloto). Fuera del plan por ahora: 3PL (varios dueños del
inventario, previsto en ADR 0033) y CFDI de las suscripciones propias.

## Pasos cerrados

| ID | Paso | Estado |
| --- | --- | --- |
| WMS-01..08 | Identidad del WMS, Ventas fuera, bases `wms_*`, menú por tarea, roles de piso, tareas de traslado, Inicio por rol | Hechos (`PLAN_WMS.md`) |
| WMS-09..12 | Estado y lote en el saldo (ADR 0033), cambio de estado, reservas | Hechos (`PLAN_WMS_V2.md`) |
| WMS-13 | Pedidos de salida | Hecho |
| WMS-13B | Importar pedidos desde Excel/CSV | Hecho (2026-11-10) |
| WMS-14 | Surtido con tareas hacia «Preparación» | Hecho (2026-11-10) |
| WMS-49 | Parámetros de operación por empresa | Hecho (2026-11-10, ADR 0034) |
| WMS-50 | Rol de Gerencia | Hecho (2026-11-10) |
| WMS-18 | Varios almacenes | Hecho (2026-11-10, ADR 0035) |
| WMS-22A | Niveles de ubicación por almacén, código y uso | Hecho (2026-11-10, ADR 0036) |
| WMS-20 | Alcance de permisos por almacén y zona | Hecho (2026-11-12, ADR 0038), con alcance al invitar y cifras de empresa solo para quien no tiene límite; pendiente: los documentos de Compras no tienen almacén |
| WMS-71 | Aviso de entrada repetida | Hecho (2026-11-12) |
| WMS-72 | Existencias sin acomodar | Hecho (2026-11-12) |
| WMS-73 | Resumen del día | Hecho (2026-11-12) |
| WMS-21A | Lotes y caducidad | Hecho (2026-11-13, ADR 0040); series y trazabilidad por serie o pedido quedan en WMS-21B |
| WMS-21B | Números de serie y trazabilidad | Hecho (2026-11-13, ADR 0041); pendiente: conteo por serie, series en importaciones |
| WMS-58 | Campos personalizados | Hecho (2026-11-13, ADR 0056): productos, ubicaciones y proveedores; pendiente: documentos |
| WMS-39 | Incidencias y notificaciones dentro de la app | Hecho (2026-11-13, ADR 0057); pendiente: correo como segundo canal |
| WMS-57 | Solicitudes de compra y comparación de proveedores | Hecho (2026-11-13, ADR 0055), con almacén en las órdenes de compra |
| WMS-25 | Picking por olas, por lotes y por zona | Hecho (2026-11-13, ADR 0054): Fase 2 cerrada; pendiente: surtir directo de una tarima |
| WMS-56 / WMS-41 | Flujos de aprobación y ajustes con autorización | Hecho (2026-11-13, ADR 0053); pendiente: aviso por correo, evidencia con fotos |
| WMS-54 | Cross-docking (y daños al recibir de proveedor) | Hecho (2026-11-13, ADR 0052) |
| WMS-55 | Conteos cíclicos | Hecho (2026-11-13, ADR 0050); pendiente: conteo por serie |
| WMS-23 / WMS-24 | Reglas de reposición y reabastecimiento automático | Hecho (2026-11-13, ADR 0051); pendiente: reponer desde una tarima |
| WMS-19 | Traslados entre almacenes | Hecho (2026-11-13, ADR 0048); pendiente: trasladar una tarima entera |
| WMS-35 / WMS-36 | PWA instalable y escaneo con cámara | Hecho (2026-11-13, ADR 0049); se escanea con lector USB y con la cámara en Android desde Chrome (decisión del fundador: el iPhone no es requisito) |
| WMS-26 | Etiquetas e impresión | Hecho (2026-11-13, ADR 0047); pendiente: impresión directa (ZPL) |
| WMS-17 | Devoluciones de clientes | Hecho (2026-11-13, ADR 0046); pendiente: daños al recibir de proveedor |
| WMS-16 | Despacho y embarques | Hecho (2026-11-13, ADR 0045); pendiente: despacho parcial, andenes |
| WMS-15 | Verificación y empaque | Hecho (2026-11-13, ADR 0044) |
| WMS-53 | Tarimas y contenedores | Hecho (2026-11-13, ADR 0043); pendiente: surtir directo de una tarima, conteo por tarima |
| WMS-52 | Acomodo con recomendación | Hecho (2026-11-13, ADR 0042); pendiente: cantidad dañada al recibir, cercanía |
| WMS-51 | Documentación técnica base | Hecho (2026-11-13, `docs/arquitectura/`, `CHANGELOG.md`) |
| WMS-22B | Capacidad y restricciones de ubicación | Hecho (2026-11-12, ADR 0039); pendiente: dimensiones, mover existencias no disponibles sin cambiar su estado |

---

## Fase 1. Fundamentos (cerrar)

### WMS-49 · Parámetros de operación por empresa

- **Flujo:** el administrador abre Configuración › Operación y ve, por área
  (surtido, recepción, ajustes, conteos), cada regla con su valor actual y el
  valor por omisión; cambiarla deja bitácora. Escritorio.
- **Qué:** un registro tipado de parámetros por empresa (y, desde WMS-18, por
  almacén cuando aplique): clave, tipo, valor por omisión y validación en
  código; valores en una tabla de empresa. Los primeros: estrategia de surtido
  (`fullest`, `fifo`; `fefo` con WMS-21), ubicación de preparación elegible,
  tolerancias de recepción. `pickSources` y `ensureStagingLocation` leen de ahí.
- **Depende de:** nada.
- **Listo cuando:** dos empresas con estrategias distintas surten distinto con
  el mismo código; un parámetro desconocido o inválido se rechaza.
- **Pruebas:** validación por tipo; aislamiento entre empresas; FIFO y «la más
  llena» eligen las ubicaciones esperadas; bitácora del cambio.
- **Estado:** hecho (2026-11-10, ADR 0034). Primer ajuste: «De dónde se surte
  primero» (la más llena o la menos llena); FIFO y FEFO pasan a WMS-21 (necesitan
  la fecha de cada lote) y las tolerancias de recepción a WMS-52. La ubicación de
  preparación se elige en la misma pantalla (`setStagingLocation`). Pantalla
  Configuración › Operación; pruebas en
  `tests/platform/operation-settings.int.test.ts`.

### WMS-50 · Rol de Gerencia

- **Flujo:** quien dirige consulta existencias, movimientos, pedidos, compras,
  reportes y bitácora en escritorio; no opera el piso ni cambia configuración.
- **Qué:** rol `manager` en la matriz y el catálogo (lectura amplia, costos y
  exportación; sin escritura de inventario ni administración).
- **Depende de:** nada.
- **Listo cuando:** el menú y los permisos de Gerencia coinciden con la matriz.
- **Pruebas:** `catalog.test.ts`, casos negativos por rol, navegación.
- **Estado:** hecho (2026-11-10). Rol `manager` («Gerencia»): todos los
  permisos de lectura y exportación de la plataforma (empresa, equipo,
  bitácora, módulos, cupos, plan; no el cobro) y de los módulos, incluidos
  costos. El administrador lo puede asignar.

### WMS-18 · Varios almacenes y sucursales

- **Flujo:** el administrador da de alta almacenes (nombre, código, dirección,
  sucursal); cada persona trabaja en un almacén activo que elige en el
  encabezado; las listas y reportes filtran por él o muestran todos si tiene
  permiso.
- **Qué:** `facility` deja de ser una por empresa. Cada ubicación, tarea,
  pedido, recepción y conteo pertenece a un almacén; preparación por almacén.
  El cupo de almacenes va en el plan contratado.
- **Depende de:** WMS-49.
- **Listo cuando:** una empresa opera dos almacenes sin mezclar existencias, y
  los flujos ya construidos (recepción, tareas, pedidos, surtido, conteos)
  funcionan en cualquiera de ellos.
- **Pruebas:** existencias, movimientos, tareas y pedidos no se mezclan entre
  almacenes; cupo; entre empresas.
- **Estado:** hecho (2026-11-10, ADR 0035). Configuración › Almacenes, selector
  de almacén en el menú lateral, cupo `facilities` en la consola. Pendiente
  (anotado en el ADR): mostrar el almacén junto a la ruta en historial y
  reportes, y almacén de destino en órdenes de compra. Pruebas en
  `tests/platform/facilities.int.test.ts`.

### WMS-22 · Ubicaciones configurables y capacidad

- **Flujo:** el administrador define los niveles de cada almacén (bodega, zona,
  pasillo, rack, nivel, posición; los que use) y crea ubicaciones con código,
  tipo (almacenamiento, surtido, recepción, preparación, cuarentena, andén),
  capacidad y restricciones; imprime su etiqueta (WMS-26).
- **Qué:** niveles con nombre libre por almacén, sin profundidad fija; código
  único por almacén (lo que se escanea al surtir y acomodar, en vez del nombre);
  tipo de ubicación; capacidad (peso, volumen, unidades), dimensiones y
  restricciones (solo cuarentena, solo cierto producto o familia). Reportes
  suman nodos descendientes. Reemplaza los tres tipos fijos (actualiza ADR 0011)
  y la marca `isStaging` pasa a ser un tipo de ubicación.
- **Depende de:** WMS-18.
- **Listo cuando:** un almacén con seis niveles y otro con dos conviven; mover
  más de la capacidad avisa o se bloquea según el parámetro de la empresa.
- **Pruebas:** sin ciclos; código único; reportes por nodo sin duplicar
  (**PC-11**); capacidad y restricciones respetadas; migración de lo actual.
- **Partido en dos (2026-11-10):**
  - **WMS-22A · Niveles, código y uso — hecho** (ADR 0036). Niveles con
    nombre libre por almacén (hasta 8; uno nuevo arranca con Zona › Pasillo ›
    Estante), editables en Ubicaciones › «Cambiar niveles»; una ubicación solo
    va dentro de un nivel más amplio; código opcional único por almacén que se
    escanea al surtir y sirve en las importaciones; uso (almacenamiento,
    surtido, recepción, preparación, cuarentena, andén); `isStaging` queda como
    marca de la de preparación y su uso es «Preparación». Rutas de cualquier
    profundidad en todas las pantallas. Pruebas en
    `tests/platform/location-levels.int.test.ts` (seis niveles y dos conviven).
  - **WMS-22B · Capacidad y restricciones — hecho (2026-11-12, ADR 0039).**
    Capacidad por unidades, peso y volumen, restricciones (solo cuarentena, solo
    ciertos productos o categorías), parámetro de empresa para avisar o bloquear
    y ocupación que suma los nodos descendientes una sola vez (**PC-11**).
    Pruebas en `tests/inventory/capacity.int.test.ts` y
    `tests/platform/location-limits.int.test.ts`. Las dimensiones de la
    ubicación siguen pendientes (ADR 0039).

- **Estado:** hecho. WMS-22A el 2026-11-10 (ADR 0036) y WMS-22B el 2026-11-12
  (ADR 0039). Pendiente: dimensiones y lo demás de ADR 0039 (sección «Pendientes
  que dejaron los pasos cerrados»).

### WMS-20 · Alcance de permisos por almacén y zona

- **Flujo:** al invitar o editar a una persona, el administrador limita su
  acceso a almacenes o zonas.
- **Qué:** `membership_scope`; `can` sigue siendo la única decisión y recibe el
  alcance; cada servicio que lee o mueve existencias comprueba que la ubicación
  esté dentro, aunque el id llegue manipulado.
- **Depende de:** WMS-18 y WMS-22.
- **Listo cuando:** alguien limitado al almacén B no ve ni mueve nada del A en
  pantallas, búsquedas, exportaciones ni tareas.
- **Pruebas:** **PC-12** con ids de otro almacén en cada Server Action que
  recibe una ubicación; `REVIEWED` actualizado.
- **Estado:** hecho (2026-11-12, ADR 0038), con alcance al invitar y cifras de
  empresa solo para quien no tiene límite. Pendiente: las órdenes de compra no
  tienen almacén (ADR 0038).

### WMS-21 · Lotes, caducidad y números de serie

- **Flujo:** en el producto se elige control por lote, por serie o ninguno; la
  recepción pide lote y caducidad (o escanea series); surtir propone el lote
  según la estrategia de la empresa.
- **Qué:** captura en recepción, saldos y movimientos con lote (columna ya
  prevista); FEFO y FIFO en `pickSources`; series únicas; alertas de caducidad
  próxima; consulta de trazabilidad «de dónde vino y a dónde fue» por lote,
  serie o pedido.
- **Depende de:** WMS-49 y WMS-22.
- **Listo cuando:** un producto por lote se recibe, acomoda, surte y despacha
  con su lote; un producto por serie no admite series repetidas; la consulta de
  trazabilidad muestra todo el recorrido.
- **Pruebas:** FEFO elige el lote correcto; serie única por empresa;
  reconciliación por lote.
- **Estado:** hecho el 2026-11-13. **WMS-21A** (ADR 0040,
  `tests/inventory/lots.int.test.ts`) y **WMS-21B** (ADR 0041,
  `tests/inventory/serials.int.test.ts` y `traceability.int.test.ts`). Pendiente:
  lo que dicen «Lo que quedó fuera» de los ADR 0040 y 0041 (sección «Pendientes
  que dejaron los pasos cerrados»).

### WMS-51 · Documentación técnica base

- **Qué:** `docs/arquitectura/`: diagrama de arquitectura (capas, módulos,
  plataforma, worker, base), modelo de datos por área generado del esquema,
  documentación de cada módulo (responsabilidad, servicios públicos, permisos,
  tablas) y registro de cambios (`CHANGELOG.md` por paso). Se mantiene en cada
  paso siguiente.
- **Depende de:** WMS-22 (para no documentar el modelo de ubicaciones viejo).
- **Listo cuando:** alguien nuevo entiende cómo agregar un módulo leyendo solo
  esa carpeta.
- **Pruebas:** una prueba compara la lista de tablas del modelo documentado con
  el esquema.
- **Estado:** hecho (2026-11-13): `docs/arquitectura/` con el modelo de datos
  generado y `CHANGELOG.md`.

## Retroalimentación de campo (2026-11-12)

Tres conversaciones del fundador con el encargado de producto terminado de una
planta que hoy lleva su almacén en una macro de Excel (unas 100 personas, de
las que unas 10 usarían el sistema, repartidas en materias primas, material
cortado, subensambles y producto terminado/embarque). Se anota en términos
generales: sirve a cualquier empresa que fabrica, no a un giro.

| Lo que pidieron | Dónde queda en el plan |
| --- | --- |
| Que tocar varias veces un botón, o que falle la red, no registre dos veces | Ya cubierto (claves de confirmación y verificación por clave). **WMS-71** agrega el aviso cuando alguien vuelve a registrar la misma entrada al poco rato. |
| Un aviso claro («verde») de que sí se registró | Ya cubierto (aviso al confirmar). |
| Recibir y que cuente en inventario, pero «en piso» hasta que se acomode; saber al cierre del turno qué sigue sin ubicar | **WMS-72** (lista «Sin acomodar») ahora; el acomodo guiado es WMS-52. |
| Cada persona solo ve y mueve lo de su área | **WMS-20**. |
| Un usuario para quien dirige, que ve todo y no opera | Ya cubierto (rol Gerencia, WMS-50). |
| Ver desde su escritorio qué se hizo hoy: entradas, salidas, tareas, quién hizo qué | **WMS-73** (resumen del día) ahora; indicadores y gráficas son WMS-32 y WMS-34. |
| Historial de quién movió qué | Ya cubierto (movimientos y bitácora). |
| Calidad libera con foto obligatoria y queda quién liberó | WMS-30 (inspección y liberación) con WMS-37 (fotos). |
| Etiqueta o QR por lote, tarima o serie y recibir escaneando | WMS-21 (lotes y series), WMS-26 (etiquetas), WMS-53 (tarimas). |
| Materia prima → corte → subensamble → producto terminado, produciendo contra una orden que se cierra al cumplirse | WMS-27..31 y WMS-59. |
| Producir de más según el historial, no solo contra pedido | WMS-33 y WMS-23/24 (reposición), después de producción. |
| Avisos entre áreas («calidad ya liberó») | WMS-39. |
| Convivir con un ERP (SAP) | WMS-60 y WMS-62. |
| Sencillo: capturo y guardo, escaneo y guardo | Regla KISS vigente (`docs/ux/AUDITORIA_KISS.md`). |

**Qué sigue de esta retroalimentación:** WMS-20, WMS-71, WMS-72, WMS-73, WMS-22B,
WMS-21 y WMS-52 ya están hechos. WMS-26 también. Quedan WMS-37 y WMS-39, y producción y
calidad (WMS-59, WMS-27..31) antes que el resto de la Fase 3. Producción no empieza
sin escribir aquí su flujo (regla 15).

### WMS-71 · Aviso de entrada repetida

- **Flujo:** alguien registra una entrada (teléfono o escritorio). Si en los
  últimos minutos ya se registró una entrada del mismo producto, con la misma
  cantidad y en el mismo almacén, la pantalla no la guarda todavía: dice quién
  la registró y hace cuánto («Hace 2 minutos Olivia registró 500 piezas de
  este producto») y ofrece «Registrar de todos modos» o cancelar. No es un
  bloqueo: dos entregas reales seguidas se registran con un toque más.
- **Qué:** la comprobación vive en el servicio de entradas (no en la pantalla),
  dentro de su transacción y después del candado del producto; responde un
  motivo propio sin escribir nada y solo guarda si llega la aceptación
  explícita (mismo patrón que el proveedor duplicado). La ventana es un ajuste
  de operación de la empresa (WMS-49): sin aviso, 10, 30 (por omisión) o 120
  minutos. Las recepciones de órdenes de compra no lo necesitan: nunca reciben
  más de lo pendiente.
- **Depende de:** WMS-49.
- **Listo cuando:** la segunda entrada idéntica dentro de la ventana pide
  confirmar y la primera fuera de la ventana no; con el ajuste apagado nunca
  avisa; un reintento con la misma clave sigue respondiendo como hasta hoy.
- **Pruebas:** dentro y fuera de la ventana, otra cantidad, otro almacén,
  ajuste apagado, aceptación explícita; reconciliación.
- **Estado:** hecho (2026-11-12).

### WMS-72 · Existencias sin acomodar

- **Flujo:** quien supervisa abre «Sin acomodar» (enlace bajo el título de
  Inventario y aviso en Inicio cuando hay algo): ve lo que está en el almacén
  activo pero todavía en la ubicación inicial («General») o en una ubicación
  de uso recepción, con producto, cantidad y desde cuándo. La fila abre
  «Cambiar de lugar» con el producto y el origen ya elegidos.
- **Qué:** una consulta derivada de los saldos (nada guardado, sin banderas),
  paginada, del almacén activo. Un almacén que solo tiene «General» (sin otras
  ubicaciones de almacenamiento) no tiene nada «sin acomodar»: ahí General es
  su bodega. Usa permisos existentes de lectura de existencias.
- **Depende de:** WMS-18 y WMS-22A.
- **Listo cuando:** lo recibido en General o en recepción aparece hasta que se
  reubica; un almacén sin ubicaciones no muestra aviso; nada de otro almacén ni
  de otra empresa aparece.
- **Pruebas:** con y sin ubicaciones, tras reubicar, dos almacenes, dos
  empresas, sin permiso.
- **Estado:** hecho (2026-11-12).

### WMS-73 · Resumen del día

- **Flujo:** quien dirige (titular, administración, Gerencia, supervisión)
  abre Inicio y ve «Hoy»: cuántas entradas, salidas, recepciones de órdenes,
  tareas terminadas y pedidos surtidos lleva el día, y qué hizo cada persona.
  Cada número abre su lista ya filtrada por hoy. Es el primer paso del tablero
  de WMS-34; las gráficas e indicadores llegan con WMS-32.
- **Qué:** un servicio de lectura con agregados por día del calendario de la
  empresa (su zona horaria), del almacén activo, que no suma cantidades de
  unidades distintas (cuenta documentos y líneas). Solo para quien tiene el
  permiso de verlo; el piso no lo ve.
- **Depende de:** WMS-50.
- **Listo cuando:** los números coinciden con las listas de Movimientos, Tareas
  y Pedidos filtradas por hoy; un operador no ve el bloque ni puede pedirlo.
- **Pruebas:** frontera del día en la zona horaria de la empresa, dos
  empresas, dos almacenes, sin permiso.
- **Estado:** hecho (2026-11-12).

## Fase 2. Operación logística

### WMS-52 · Acomodo (put-away) con recomendación

- **Flujo:** al recibir, la mercancía entra a la ubicación de recepción y se
  generan tareas de acomodo; el sistema recomienda destino (misma familia,
  capacidad libre, tipo de ubicación, cercanía) y el almacenista o
  montacarguista confirma escaneando la ubicación. Manual o automático según
  parámetro.
- **Qué:** reglas de recomendación detrás de una sola función (como
  `pickSources`); tareas `kind = PUTAWAY`; recepción con diferencias y daños
  registrados (la mercancía dañada entra en su estado).
- **Depende de:** WMS-22 (tipos y capacidad) y WMS-49.
- **Listo cuando:** una recepción genera sus tareas de acomodo y nada queda en
  recepción sin tarea; la recomendación respeta capacidad y restricciones.
- **Pruebas:** recomendación con escenario conocido; acomodo no se confirma dos
  veces; reconciliación.
- **Estado:** hecho (2026-11-13, ADR 0042). Pendiente: daños y diferencias al
  recibir, y cercanía (ADR 0042).

### WMS-53 · Tarimas y contenedores (LPN)

- **Flujo:** al recibir o empacar, se arma una tarima con su etiqueta; moverla
  mueve todo lo que contiene con un solo escaneo.
- **Qué:** decisión de diseño (ADR): contenedor como dimensión del saldo o como
  agrupación de saldos; recepción por tarima, movimiento y conteo por tarima.
- **Depende de:** WMS-52.
- **Listo cuando:** una tarima recibida se acomoda, mueve y desarma sin perder
  el detalle por producto y lote.
- **Pruebas:** mover una tarima mueve exactamente su contenido; reconciliación.
- **Estado:** hecho (2026-11-13, ADR 0043). Pendiente: surtir directo de una
  tarima, entrada manual en tarima, conteo por tarima (ADR 0043).

### WMS-15 · Verificación y empaque (packing)

- **Flujo:** en preparación, quien empaca escanea lo surtido contra el pedido,
  arma bultos (caja, tarima) con peso opcional y genera su etiqueta.
- **Qué:** verificación por pieza o presentación; bultos ligados al pedido; una
  diferencia se corrige antes de despachar.
- **Depende de:** WMS-14, WMS-18 y WMS-53.
- **Listo cuando:** un pedido surtido se verifica y empaca.
- **Pruebas:** no se empaca más de lo surtido; diferencias explicadas.
- **Estado:** hecho (2026-11-13, ADR 0044). Pendiente: imprimir la etiqueta del
  bulto (WMS-26), código de barras por presentación, cancelar un pedido surtido
  (ADR 0044).

### WMS-16 · Despacho y embarques

- **Flujo:** se arma el embarque (uno o varios pedidos), se registra
  transportista, guía, placas y quién entrega, y se confirma la salida.
- **Qué:** el despacho escribe la salida (clave `ship:<id>`), consume las
  reservas de preparación y cierra los pedidos; PDF de embarque; trazabilidad
  de la entrega.
- **Depende de:** WMS-15.
- **Listo cuando:** las existencias bajan una sola vez y el PDF se descarga.
- **Pruebas:** despacho repetido no duplica la salida (**PC-3**); no se despacha
  sin empacar; reconciliación; texto del PDF.
- **Estado:** hecho (2026-11-13, ADR 0045). Pendiente: andenes, despacho parcial
  y catálogo de transportistas (ADR 0045).

### WMS-17 · Devoluciones de clientes

- **Flujo:** se recibe lo devuelto (con o sin pedido), entra en inspección y
  alguien decide disponible, dañado o rechazado con motivo.
- **Depende de:** WMS-16 y WMS-11.
- **Pruebas:** nada devuelto queda disponible sin decisión (**PC-5**).

### WMS-19 · Traslados entre almacenes

- **Flujo:** el almacén A envía, la mercancía queda en tránsito y el almacén B
  la recibe registrando diferencias.
- **Depende de:** WMS-18 y WMS-10.
- **Pruebas:** recibir dos veces no duplica; el total de la empresa no cambia en
  tránsito; reconciliación.

### WMS-54 · Cross-docking

- **Flujo:** al recibir, lo que ya tiene un pedido de salida liberado esperando
  se manda directo a preparación en vez de almacenarse.
- **Qué:** en la recepción, una regla (parámetro de la empresa) reparte lo
  recibido entre pedidos que lo esperan y acomodo.
- **Depende de:** WMS-52 y WMS-15.
- **Pruebas:** lo enviado a preparación queda reservado para su pedido; el resto
  sigue a acomodo; reconciliación.

### WMS-55 · Conteos cíclicos

- **Flujo:** el supervisor define programas (por clasificación ABC, por zona o
  por ubicación) y el sistema genera los conteos del día; quien cuenta los hace
  desde el teléfono; las diferencias grandes requieren autorización (WMS-41).
- **Qué:** programas de conteo, generación periódica (`ScheduledRound`), conteo
  por zona, exactitud de inventario y comparaciones semanales y mensuales.
- **Depende de:** WMS-22.
- **Pruebas:** un programa no duplica conteos al repetirse la ronda; exactitud
  contra un escenario conocido.

### WMS-26 · Etiquetas e impresión

- **Qué:** PDF de etiquetas con Code 128 y QR para producto, ubicación, tarima o
  bulto y pedido, con el `PdfPageWriter` propio; tamaños comunes.
- **Depende de:** WMS-22 (códigos de ubicación) y WMS-53.
- **Pruebas:** el código generado se decodifica de vuelta; PDF sin contenido
  activo.

### WMS-36 · Escaneo con cámara

- **Qué:** lectura de códigos con la cámara del teléfono (API del navegador, con
  respaldo de captura manual) en búsqueda, recepción, acomodo, surtido y
  conteos.
- **Depende de:** WMS-35 (PWA).

### WMS-23 · Reglas de reposición

- **Qué:** mínimo, máximo y cantidad de reposición por producto y ubicación de
  surtido.
- **Depende de:** WMS-22.

### WMS-24 · Reabastecimiento automático

- **Qué:** una ronda periódica crea tareas de reposición desde almacenamiento a
  las ubicaciones de surtido bajo su mínimo, sin duplicar tareas abiertas.
- **Depende de:** WMS-23 y WMS-06.
- **Pruebas:** la ronda se repite sin duplicar; respeta el alcance por almacén.

### WMS-25 · Picking por olas, por lotes y por zona

- **Flujo:** el supervisor agrupa pedidos liberados en una ola; el sistema
  ordena la ruta por ubicación y reparte las tareas por persona o por zona;
  con varios pedidos a la vez, se surte por lotes y se consolida en preparación.
- **Qué:** modalidad de surtido como parámetro (individual, lotes, zona, ola);
  optimización básica de recorrido por el orden de las ubicaciones.
- **Depende de:** WMS-14, WMS-22 y WMS-49.
- **Pruebas:** lo surtido en ola cuadra por pedido; cancelar un pedido dentro de
  una ola libera solo lo suyo.

## Fase 3. Gestión empresarial

### WMS-56 · Flujos de aprobación

- **Flujo:** la empresa define qué requiere aprobación (ajustes sobre un umbral,
  solicitudes de compra, liberación de calidad) y quién aprueba; quien aprueba
  ve sus pendientes y decide con motivo.
- **Qué:** un motor de aprobaciones reutilizable por los módulos (solicitud,
  regla, aprobadores por rol, decisión, bitácora), configurable por empresa.
- **Depende de:** WMS-49.
- **Pruebas:** una solicitud no se aprueba dos veces; quien solicita no se
  aprueba a sí mismo si la regla lo impide; entre empresas.

### WMS-41 · Ajustes con autorización

- **Qué:** un ajuste sobre el umbral de la empresa pasa por WMS-56: quién pide,
  quién autoriza y evidencia (WMS-37).
- **Depende de:** WMS-56.
- **Pruebas:** **PC-7**.

### WMS-57 · Solicitudes de compra y comparación de proveedores

- **Flujo:** quien necesita mercancía la solicita; Compras la aprueba (WMS-56),
  compara proveedores (último costo, tiempo de entrega, cumplimiento de
  recepciones) y la convierte en orden de compra.
- **Depende de:** WMS-56.
- **Pruebas:** una solicitud se convierte en una sola orden; comparación contra
  datos conocidos; costos solo para quien puede verlos.

### WMS-58 · Campos personalizados

- **Flujo:** el administrador agrega campos a productos, ubicaciones,
  proveedores y documentos (texto, número, fecha, lista); aparecen en
  formularios, fichas, filtros, importaciones y exportaciones.
- **Qué:** definición de campos por empresa y entidad, valores validados en el
  servicio, sin columnas nuevas por cliente.
- **Depende de:** WMS-49.
- **Pruebas:** validación por tipo; aislamiento entre empresas; importar y
  exportar con campos personalizados.

### WMS-59 · Roles de Producción y Calidad

**Hecho (2026-11-16, ADR 0062).** Contratos de `production` y `quality` (anunciados hasta WMS-27 y WMS-30A), 21 permisos, roles Operario, Encargado de producción e Inspector ligados a su módulo. Pendientes que deja: NEG-28 (la orden nacida de una solicitud) y NEG-32 esperan a WMS-28B; qué permiso protege «verificar sin Calidad» para el jefe de almacén lo fija el ADR de WMS-30B; precio y textos del sitio de los módulos (fundador).

- **Qué:** Operario y Supervisor de producción, Inspector de calidad, ligados a
  sus módulos (`ROLE_MODULE`).
- **Depende de:** WMS-27.

### WMS-27..31 · Producción y calidad

**WMS-29B hecho (2026-12-01, ADR 0107; revisor independiente «unir» tras quitar comentarios y endurecer la base; unido a `claude/focused-johnson-vv8mzp`):** orden de reproceso. Es una orden de producción con `kind = REWORK` y sin receta: restaura un producto que está en «En restauración», dañado o rechazado (una ubicación, estado y lote, con sus series) con repuestos opcionales (materiales normales disponibles). Liberar retiene lo que se restaura (`holdStock`) y aparta los repuestos; el reporte («Restauré N», sin piezas malas) saca lo retenido y los repuestos en un solo movimiento `PRODUCTION` y lo restaurado entra en inspección en el área (lo libera la verificación de WMS-30B); el valor del producto sube lo que valen los repuestos; la reversa lo vuelve a retener; cerrar y cancelar sueltan la retención; la merma solo de repuestos. Migraciones `20261201200000_wms29b_rework_orders`, `20261201200100_wms29b_rework_production_rule` y `20261201200200_wms29b_rework_line_rule`. Pantallas `/produccion/reproceso/nuevo` y `/produccion/reproceso/[id]`. **Listo cuando:** `rework.int.test.ts` (retención, reporte, costo, verificación, reversa, cancelar, cerrar, dos liberaciones a la vez, series, lotes, alcance y dos empresas), caso en `scope.int.test.ts`, carreras en `lock-order.int.test.ts` y guarda del módulo; `reconcileStock`/`reconcileValue` vacíos. **Decisiones que el fundador puede cambiar:** lo restaurado entra en inspección aunque `inventory.repair.release = direct`; un producto, una ubicación, estado y lote por orden; sin piezas malas; crear y liberar no piden permisos de Inventario; lo que se restaura se consume donde está; hasta 20 repuestos. **Pendiente:** enlace desde «En restauración» y la ficha del producto, API y webhook, `verify:ui`/`verify:a11y` y revisión en navegador, reproceso de una tarima entera.

**WMS-79 hecho (2026-11-20, ADR 0094):** pedido del cliente ligado a producción y embarque (cerrado y unido el 2026-11-20; con él termina el orden de producción que levantó el alto). Con el ajuste `inventory.outbound.make_to_order` (apagado por omisión) y Producción activo, al liberar un pedido lo que falta de una línea con receta vigente y área abre su espera de producción (`outbound_line_wait`) y su solicitud ligada; al aprobarse lo producido en la verificación se aparta para esa línea (la liga manda; el sobrante se reparte por cross-docking si está encendido) y sigue a surtido; un pedido que espera no queda «Surtido» ni se despacha hasta que llegue lo que faltaba, se pida de nuevo o alguien deje de esperar con motivo; «Apartar lo que ya hay» en la ficha del pedido; las olas también piden producción. Revisor independiente en dos vueltas (la primera «no unir»: un lote producido ya caducado se apartaba y se surtía sin revisar `PICK_EXPIRED`, más cuatro menores y un defecto previo de WMS-30B, corregido aquí: desde el reporte 51 del mismo producto en la misma área no se podía iniciar una verificación; 125 rondas de carreras sin interbloqueos; la segunda «unir»). Migraciones `20261120170000_wms79_outbound_line_wait` y `20261120170100_wms79_produced_pick`. Pendiente: un pedido liberado sin nada apartado cuya espera se deja y uno que dejó de esperar ya «Surtido» no se completan solos; `collectOrigins` revisa hasta 2,000 filas con dos consultas por fila; avisar cuando la espera se completa, pedir producción desde la API y unir líneas en una solicitud; no se revisó ejecutando: pantallas en navegador (`verify:ui`, `verify:a11y`), sesión de PIN, plan vencido, demostración, pérdidas con autorización junto al reparto del sobrante y la recepción de compra con cross-docking hacia una línea que espera. Decisiones que el fundador puede cambiar (12 en el ADR; las olas que piden producción, «Apartar lo que ya hay», que la liga manda con reparto del sobrante y la cancelación directa de solicitudes las decidió quien coordina): ajuste por empresa y apagado, solicitud a nombre de quien libera sin las condiciones manuales, con varias áreas y sin área en la receta no se pide, una solicitud por línea, rechazar o cerrar corta no cierra la espera, sin personas asignadas por omisión.

**WMS-31 hecho (2026-11-20, ADR 0093):** producto a su lugar y cierre de la orden de producción. Lo aprobado de un lote sale del área con su tarea de acomodo (el área no es lugar de paso y ningún acomodo se entrega dentro de una), la etapa «Se guardó» del lote se completa sola con el gancho nuevo `settle` del motor de procesos, y `closeProductionOrder` (`production.order.close`) cierra la orden en proceso con lo producido (motivo si falta), cancela las tareas «Surtir a producción» sin recoger y libera lo apartado; conciliación en `/produccion/[id]/cerrar`. Para WMS-79: lo aprobado queda `AVAILABLE` y, con acomodo por tareas, apartado con `TASK_HOLD` hasta entregarse; el cierre solo suelta reservas de materiales de la orden, nunca de pedidos; el ADR de WMS-79 dice qué pasa con la línea del pedido si una orden ligada se cierra con faltante; `getProductionOrderClosing` da «cuánto se aprobó». Pendiente: tarea de regreso del material libre en el área, «Sin acomodar» para lo aprobado que se quedó en el área, autorización para cerrar con faltante, cerrar desde la API, webhook, `lint:boundaries`, revisión en navegador y `verify:ui`/`verify:a11y`. Decisiones que el fundador puede cambiar: el área no es lugar de paso; con acomodo a mano «Se guardó» termina con la última decisión; se cierra con verificaciones abiertas; cerrar con faltante pide motivo pero no autorización; el material sobrante queda libre donde está; no se cierra con merma pendiente ni material en camino; cierran titular, Administración y Encargado (también con PIN).

**WMS-29 hecho (2026-11-20, ADR 0087):** reporte de producción con foto (obligatoria por omisión): consumo automático acumulado de la receta, movimiento `PRODUCTION` con lo producido en `INSPECTION` en el área, un lote por reporte con nomenclatura por empresa, costo de solo materiales, «no producir de más», reversa entera, merma de material con su tipo de aprobación `production.scrap`, aviso «falta material», proceso del lote (`production.batch`) y rastreo `OP-…`; migración `20261120130000_wms29_production_reports`; revisor independiente en dos vueltas (la primera «no unir» por un interbloqueo de la merma y la reversa contra la entrega de una tarea «Surtir a producción» y por el cambio de `production.materials.mode` con órdenes abiertas; la segunda «unir»). Pendiente: turnos (`production.shift.manage`), foto de la merma, webhook del reporte, API, incidencia automática de «falta material», nomenclatura por producto, verificar lo producido (WMS-30B), acomodo y cierre (WMS-31), reproceso (WMS-29B), ligar pedidos (WMS-79), y `verify:ui`/`verify:a11y` y revisión en navegador de las pantallas nuevas. **Regla para los pasos que siguen:** toda operación sobre una orden de producción que luego tome ubicaciones bloquea antes todos los productos de la orden en una sola `lockRows`, y «de dónde» sale lo decide lo apartado y las tareas `ISSUE` abiertas, nunca el ajuste vigente.

**WMS-30B hecho (2026-11-20, ADR 0091):** verificación e inspección de Calidad (`IN-0001`) de lo producido, lo recibido en inspección, lo devuelto por un cliente y «Otro» (incluida la cuarentena): iniciar retiene (`holdStock`), decidir en un solo envío manda lo contado a disponible, rechazado, dañado, cuarentena o restauración y lo que no está a merma, reporte de más u otra causa, con plan de inspección, defectos y foto; las pérdidas pueden pedir autorización con tipos propios `quality.loss` y `production.verification_loss` (apagados por omisión); sin Calidad verifica lo producido quien tiene `production.output.verify`, que ahora tienen también Almacén y Supervisor de almacén (con Calidad activa no verifica nadie con ese permiso); la operación «Verificación» entra al proceso del lote; función nueva `expireApprovalRequest` del motor de aprobaciones; migración `20261120140000_wms30b_quality_inspections`; 3,409 pruebas en local; revisor independiente en dos vueltas (la primera «no unir» por tres mayores comprobados ejecutando: interbloqueo de capacidad por tomarla en varias tandas, «Otro» que se saltaba las etapas del lote y «Cancelar» ofrecido con Calidad quitada; la segunda «unir»). Amenazas en `docs/seguridad/REVISION_CALIDAD.md`. **Deja para WMS-31:** lo aprobado queda `AVAILABLE` en el área y `createPutawayTasks` ya se llama al aprobar (basta agregar `PRODUCTION` a `WAITING_PLACE`); la conciliación lee `quality_inspection_result.productionReportLineId`; «sin verificar» = producido no revertido − cubierto por verificaciones no canceladas; «Se guardó» sería otra operación de `production.batch`; decidir qué pasa al cerrar con una verificación abierta (propuesta del flujo: permitir). **Pendiente:** acomodo de lo aprobado, «Se guardó» y cierre de la orden (WMS-31); reproceso (WMS-29B); regla propia para liberar cuarentena; buscar `IN-…` en la búsqueda global y el rastreo; webhook; API; verificar una tarima entera; prueba de sesión de PIN; pantallas no revisadas en navegador por el revisor; `verify:ui` y `verify:a11y` no corridos completos. **Decisiones que el fundador puede cambiar:** desechar piezas presentes no es destino (se rechazan o se marcan dañadas y se desechan después); las pérdidas esperan con la decisión entera; decidir no pide además el permiso de Inventario; Almacén y Supervisor reciben `production.output.verify`; sin Calidad solo lo producido pasa por verificación; devoluciones sin causas de faltante; pérdida al costo promedio; la primera verificación decidida de un lote completa su etapa; hasta 10 fotos. **Límites conocidos:** «Cambiar estado» con `inventory.status.release` puede liberar a mano lo producido no retenido aunque su lote espere etapas, y las piezas sin lote son intercambiables (iniciar por un reporte listo puede tomar piezas de otro que espera; se distingue con lote). Con Calidad y Producción quitadas a la vez nadie cancela las verificaciones abiertas (riesgo aceptado; se sale reactivando un módulo).

**WMS-92 hecho (2026-11-20, ADR 0087 actualizado):** el costo de lo producido es la suma de lo que salió de los materiales con costo (uno sin costo aporta cero); si algún material de la orden tiene costo el valor del reporte es explícito aunque sea 0, y entra «sin costo» solo si ningún material lo tiene (columna `production_report.costKnown`, migración `20261120133000_wms92_report_cost_known`; la ficha avisa qué materiales no tienen costo).

**WMS-28B hecho (2026-11-16, ADR 0075):** solicitudes de producción desde el piso, decisión dentro del alcance y orden que nace liberada. Pendiente: rastreo de órdenes de producción (con WMS-29), (la revisión en navegador se hizo con WMS-78C).

**Alto del fundador (2026-11-16, tarde):** se terminan WMS-76 y WMS-28B y no se abre WMS-29, WMS-30B, WMS-31 ni WMS-29B hasta que lo indique. Sigue la revisión visual (WMS-77: sitio público con módulos y precios nuevos; WMS-78A, B y C: pantallas de la app). Decidido y sin implementar: Montacarguista y Comprador hacen etapas de procesos.

**Decisiones del fundador (2026-11-16, noche):** (1) **Kits:** un kit vendido no se desarma (el precio se amarra por contrato): que una empresa no pueda armar y desarmar el mismo producto **queda como está** (ya no es pregunta abierta). (2) **Dos rechazos de un proveedor, y los dos se regresan:** «rechazo de recepción» (el lote llega y no cuadra con los datos; se rechaza al recibir) y «rechazo de calidad» (pasó el primer filtro, se analiza y no cumple). El de calidad ya existe (inspección → rechazado → devolución al proveedor; con Calidad, WMS-30B). **El de recepción no tiene registro propio hoy** (solo se deja de recibir o se recibe como dañado): queda como requisito de un paso futuro (rechazar al recibir con motivo, distinguible del de calidad en reportes); la atribución por recepción no era sobre la persona responsable y sigue sin decidir. (3) **Montacarguista y Comprador NO reciben el permiso de hacer etapas de procesos** (`platform.process.work` se queda como está; esto reemplaza lo anotado en la tarde). El Montacarguista trabaja con sus tareas: ve el aviso, la acepta, debe verse «en progreso» sin que él tenga que marcarlo aparte, y termina al subir la **foto de dónde quedó** y dar «Finalizar». Hoy la tarea es aceptar → recoger → entregar y **no lleva foto**: la foto al entregar y el «en progreso» automático son un paso futuro, sin abrir. (4) **Ligar pedido del cliente → producción → embarque** (el cliente pide 500 piezas; se ve si hay existencias; lo que falta se manda a producir y luego se embarca): el fundador preguntó si es viable; quien coordina respondió que sí, como un paso propio después del reporte de producción (WMS-29) y el cierre (WMS-31), apoyado en lo que ya existe (el pedido ya dice qué falta al liberarse, las solicitudes de producción y el reparto a pedidos que esperan del cross-docking). **Sin decidir si se hace.** (5) **Lo libre en un área de producción sí se puede usar** para surtir pedidos (queda como está). Una orden cancelada a la mitad: producción tiene que reportar lo hecho (WMS-29) y la orden se cierra con lo producido (WMS-31); hoy una orden ya empezada no se cancela. (6) **Quitar el módulo Producción con órdenes abiertas:** no se cancelan y lo apartado se queda apartado (queda como está: menos código y menos riesgo). (7) **El Encargado puede liberar y cancelar órdenes con PIN** en una terminal (queda como está).

**Decisiones del fundador (2026-11-16, noche, segunda tanda):** (1) **Tareas del Montacarguista: se quedan en tres toques** (aceptar, recoger, entregar), sin ningún cambio automático por tiempo: «que no tenga mucha fricción con la interfaz, lo que queremos es eficiencia». (2) **Foto de evidencia al terminar una tarea: sí, implementarla** («una prueba de que realmente lo puso donde el sistema le dijo, por si hay una auditoría, saber qué persona subió la foto»): abierto **WMS-37B** (ADR 0076, rama `wms-37b-foto-tareas`), con un ajuste por empresa (`off`, `optional` por omisión, `required`). **Lo mismo vale para las demás áreas:** quien reporta lo producido sube su foto (requisito de WMS-29) y Calidad confirma la cantidad (requisito de WMS-30B). (3) **Ligar pedido del cliente → producción → embarque: sí, anotado como WMS-79**, después de WMS-29 y WMS-31, para que no choque con nada: al liberar un pedido, lo que falta de un producto con receta genera su solicitud de producción ligada a la línea; lo producido se aparta para ese pedido y sigue a surtido y embarque. Cada empresa decide si lo usa (ajuste, apagado por omisión). (4) **Orden cancelada a la mitad:** el fundador confirma que está bien como está planeado (producción reporta, WMS-29; la orden se cierra con lo hecho, WMS-31). **El alto a WMS-29, WMS-30B, WMS-31 y WMS-29B sigue vigente hasta que lo levante;** se le dijo que sin WMS-29 y WMS-31 el módulo Producción no produce nada en el sistema.

**Decisiones del fundador (2026-11-16, noche, tercera tanda):** (1) **El alto a producción sí se levantará:** WMS-29 (reporte), WMS-31 (cierre), WMS-30B (inspección de Calidad) y después WMS-79 quedan anotados para implementarse **en otra sesión, cuando el fundador lo diga**; no abrirlos antes. (2) **La foto al entregar una tarea se queda opcional por omisión.** (3) **Rechazo de recepción: sí, paso propio (WMS-84):** al rechazar un lote al recibir «que se escriba una nota de por qué se regresa, para que quede la evidencia»; distinguible del rechazo de calidad. (4) **De qué entrega vino cada pieza: se deja así** (quien lo necesite usa lote o serie); deja de ser pregunta abierta. (5) **Embarques:** la salida espera a las etapas previas **solo si la empresa lo configura** (como hoy). Y para WMS-79: si hay material en inventario se embarca directo; si no lo hay y el pedido necesita producirse, la orden queda **ligada al embarque para que no pueda irse sin lo que pidió el cliente**. (6) **Desechar mercancía pide autorización, con el porqué** (WMS-83: tipo de aprobación propio en el motor de aprobaciones; el motivo ya es obligatorio). (7) **Actualizar Next.js a la última versión** (WMS-80, abierto). (8) **De acuerdo:** quien solo aprueba una solicitud de producción no acepta por más de lo pedido. (9) **Almacén archivado: corregirlo** (WMS-82, ADR 0077; **cerrado y unido el 2026-11-17**). (10) **Quitar «CRM · Próximamente»:** «no es necesario agregar CRM» (WMS-81, abierto). (11) **Ajustar términos y privacidad** con lo que ya existe (PIN, fotos, R2, accesos; WMS-81); sigue haciendo falta la revisión de un abogado. **Además:** servidor y dominio aún no se compran; el nombre comercial sigue sin decidir («no sé qué nombre usar»); la razón social será la de la empresa; **la facturación fiscal no se requiere dentro del WMS** (WMS-61 sale del plan); **Ventas no regresa en esta versión** («no es punto de venta ni ERP»; WMS-63 se cierra sin hacer); precios reales: pidió compararlos con el mercado (vio de 200 a 300 dólares por usuario y de 1,000 a 1,500 por almacén), comparación encargada ese día. **Orden de lo que toca existencias (uno tras otro):** WMS-82, después WMS-83, después WMS-84; WMS-83 y WMS-84 quedan sin abrir para la siguiente sesión de coordinación.

**Indicación del fundador (2026-11-16, al cierre):** «cuando terminen los chats ya no abras más pasos, para que todo quede subido y poder iniciar una nueva sesión». Se cierran solo los que ya estaban abiertos (WMS-78C, WMS-80, WMS-81, WMS-82; **los cuatro quedaron cerrados y unidos el 2026-11-17 y no queda ningún chat abierto**); **no se abre ninguno más**: WMS-83, WMS-84, producción (WMS-29, WMS-31, WMS-30B) y WMS-79 quedan anotados en el plan para la sesión nueva de coordinación, cuando el fundador lo diga.

### Pasos decididos el 2026-11-16 (noche)

- **WMS-80 · Actualizar Next.js a la última versión estable** (**hecho el 2026-11-17**, 16.4.6). Quita la vulnerabilidad moderada de next 16.3.0–16.4.4 y el aviso que detiene `next build` una de cada dos veces. Actualiza el ADR 0001.
- **WMS-81 · Sin CRM, privacidad y términos al día, textos genéricos** (**hecho el 2026-11-17**; versiones legales 2026-11-17). Pendiente: revisión de un abogado, política de retención de `security_event`, revisar «Mi plan» y `/acepta-terminos` en navegador.
- **WMS-82 · Un almacén archivado no recibe existencias ni documentos** (**hecho el 2026-11-17**, ADR 0077). Pendiente: «Reactivar un almacén» (hecho con WMS-85, abajo); mostrar los almacenes archivados con existencias heredadas; carreras contra archivar que no tienen prueba (terminal, importación de pedidos, autorizaciones, entrega de reposición, «Surtir a producción», solicitudes de producción; lista en el ADR).
- **WMS-83 · Desechar pide autorización** (**hecho el 2026-11-19**, ADR 0078; pendiente: el tipo hermano `inventory.adjustment` no revisa que quien pidió conserve el permiso y truena con listas de series muy largas, fotos en la solicitud, webhook del desecho y `verify:ui`/`verify:a11y` de «Desechar» en navegador; corazón, después de WMS-82; ADR 0078). Tipo de aprobación `inventory.disposal` en el motor (regla por empresa apagada por omisión, como las demás), con el motivo en el resumen; al autorizar se vuelve a validar que lo que se desecha siga ahí; cubre también el rodeo «disponible → dañado → desechar» que hoy evita la autorización de ajustes. **Listo cuando:** con la regla encendida, `disposeStock` responde `pending_approval` sin escribir; autorizar escribe el `DISPOSAL` a nombre de quien pidió; una solicitud vieja vence si las existencias cambiaron; reconciliación vacía.
- **WMS-84 · Rechazo de recepción con su motivo** (**cerrado y unido el 2026-11-19**, ADR 0079; lo rechazado no entra al inventario, no cuenta como recibido y sigue pendiente, sin permiso nuevo, nota obligatoria, foto opcional por ajuste; migraciones `20261119170000` y `20261119170100`; revisor independiente en dos vueltas; pendiente: rechazar desde la API, avisos por rechazo, `verify:ui`/`verify:a11y` del formulario en navegador, y que el código anterior no conoce `movementId` vacío; sigue WMS-29; corazón, después de WMS-83; ADR 0079). Al recibir una orden de compra se puede rechazar todo o parte de un lote que no cuadra con los datos, con nota obligatoria de por qué se regresa (y foto opcional con el mecanismo de WMS-37B); queda como evidencia en la orden y en reportes, distinguible del rechazo de calidad (inspección → rechazado → devolución). Definir en el ADR si lo rechazado entra al inventario como `REJECTED` para devolverse (queda rastro de que estuvo en el almacén) o no entra y solo se registra; cuenta o no como recibido para el pendiente de la orden.
- **WMS-85 · Reactivar un almacén** (**cerrado y unido el 2026-11-20**, ADR 0088; propuesto por WMS-82, el fundador dijo que sí el 2026-11-19; sin migración, permiso `inventory.facility.reactivate` para titular y Administración; revisor independiente en una vuelta, «unir»; pendiente: una «Preparación» con marca de archivo distinta no se reactiva ni se revisa al liberar un pedido, `listArchivedFacilities` calcula `hasStock` con `distinct` y `take: 5000` en memoria (convendría un `groupBy`), `reactivateFacilityAction` solo devuelve `formError` y la pantalla no se revisó en navegador; corazón). **Hecho:** Un servicio que, con todos los almacenes bloqueados, reactiva un almacén archivado y sus ubicaciones del sistema («General», tránsito), dentro del límite `facilities` del plan y con bitácora. Es la salida para las existencias que quedaron dentro de un almacén archivado antes de WMS-82: se reactiva, se sacan y se vuelve a archivar. Detalle en el ADR 0077, punto 5.
- **WMS-86 · Rendimiento en teléfono de la app y del sitio** (**cerrado y unido el 2026-11-19**, ADR 0080; solo interfaz). Hecho: se borró el índice `src/components/index.ts` (cada componente se importa por su archivo; era la causa principal), `Providers` desapareció del layout raíz (solo tema y PWA; `Toasts` va en los layouts de la app y las cuentas), `motion` solo donde hay animación de verdad (lo demás pasó a CSS), la ilustración de las cuentas se dibuja quieta en el servidor, la barra inferior reparte el ancho con tres secciones y en teléfono el interruptor de tema pasó a «Más». Regla: nada de lo que el marco necesita para moverse y salir se descarga a pedido (el revisor independiente, dos vueltas, la primera «no unir»). Medido con Lighthouse en teléfono: JavaScript inicial de 269 a 281 KB bajó a unos 195 a 235 KB y la mayoría de las pantallas quedó en 95 a 97 (`docs/ux/RENDIMIENTO_TELEFONO.md`). Pendiente: `/inicio` (88) e `/inventario` (89) siguen bajo la meta de 95 por lo que tarda el servidor (consultas) y la precarga de enlaces de Next; partir los paneles de `/configuracion` (93); medir con un teléfono real.
- **WMS-87 · Pendientes chicos de interfaz de las revisiones visuales** (**hecho el 2026-11-19**, sin ADR; pendiente: un select de reposición con rutas largas se pasa 10 px en teléfono, campos nativos de fecha y archivo en el idioma del navegador y el 404 de `/interno` sin comprobar en navegador con una cuenta que no es de plataforma; `/sin-conexion`, los 44 px de etiquetas y el aviso de `key` se quedaron sin cambio). Conteo de «Embarques», lint de `report-form.tsx`, `/sin-conexion`, `global-error.tsx`, 404 de `/interno`, objetivos táctiles de etiquetas, `key` en `product-form.tsx`, filtro por estado en Inventario, pantallas que faltan en `verify-a11y`/`verify-ui`, selects cortados en teléfono y el comentario de `schema.prisma`.
- **WMS-88 · Pendientes de avisos por correo y del historial de accesos** (**cerrado y unido el 2026-11-19**, ADR 0084; seguridad). Hecho: alcance de los avisos dirigidos a personas al crear y al mandar el correo, estado real y reintento del correo de alerta de accesos (`access_alert_email`), retención de `security_event` a 365 días, limpieza de avisos para toda empresa, resumen diario con caché de 10 minutos y días elegibles (`inventory.digest.days`), correo en HTML con enlace de baja sin entrar a la app (`notice_unsubscribe`, RFC 8058) y alertas de accesos en la campana. Pendiente: días del resumen por persona, bajarse de un solo tipo desde el correo, plazos de conservación en el aviso de privacidad (revisión legal) y país por IP.
- **WMS-89 · Auditoría de dependencias: `effect` vía Prisma** (**cerrado y unido el 2026-11-19**, ADR 0002, sección nueva; número nuevo). El paso de auditoría de CI falló por el aviso GHSA-7589-6fvf-x4pw (`effect <= 3.22.0`, por `prisma → @prisma/config`); se fijó `effect` 3.22.1 con `overrides`, sin cambiar Prisma. Pendiente: quitar el `overrides` cuando Prisma publique una estable con `effect` corregido.
- **WMS-90 · Pantalla para transferir la titularidad** (**cerrado y unido el 2026-11-20**, ADR 0090; número nuevo; seguridad y permisos; sin permisos, tablas ni migraciones nuevas; revisor independiente en dos vueltas, la primera «no unir» por un código de dos pasos reutilizable en `confirmIdentity` y una ventana de soporte abierta por el titular anterior, ambos corregidos, y la segunda «unir»; pendiente: cambiar de titular por soporte o la consola interna, titularidad compartida, reemplazar una oferta en un solo paso desde la pantalla, cerrar sesiones o revocar llaves al aceptar, las pantallas no se revisaron en navegador y la repetición del código en `disableMfa` no tiene prueba propia; decisión que el fundador puede cambiar: un código ya usado cuenta como intento fallido). El servicio existe desde USR-03B (`ownership.ts`: ofrecer, cancelar, aceptar y leer la transferencia pendiente) y ninguna pantalla lo usa: hueco que salió de la revisión de los manuales (WMS-46). El fundador dijo que sí el 2026-11-19.


**WMS-77 hecho (2026-11-16):** sitio público con Producción y Calidad (3,000 pesos cada uno), módulos nuevos, términos versión 2026-11-16 y revisión de accesibilidad y rendimiento (`docs/ux/REVISION_VISUAL_SITIO.md`). Pendiente: `Providers` del layout raíz fuera del sitio (rendimiento 100 en teléfono), `sitemap.xml` con el dominio, privacidad (PIN, fotos, R2).

**WMS-37B hecho (2026-11-16, ADR 0076):** foto de evidencia al entregar una tarea, atada a su tarea, con ajuste por empresa. Pendiente: foto al reportar un problema de la tarea; la foto de quien reporta lo producido (WMS-29) y la de Calidad (WMS-30B) reutilizan el mecanismo `boundToOwner`.

**WMS-78A y WMS-78B hechos (2026-11-16):** revisión visual de la app (144 pantallas, axe en cero). **WMS-78C hecho (2026-11-17):** Compras, Producción y Calidad (47 rutas, 19 diálogos y formularios, axe en cero) y Lighthouse de la app: escritorio 100 en accesibilidad y buenas prácticas y 99 a 100 en rendimiento; teléfono 100 en accesibilidad y buenas prácticas y 84 a 97 en rendimiento. Pendiente, paso propio sin abrir: rendimiento en teléfono (partir los componentes cliente del layout, cargar `motion` y `sonner` solo donde se usan). «Mi plan» y `/acepta-terminos` se revisaron tras WMS-81 (axe en cero) y sus dos ajustes menores quedaron unidos. Pendiente de 78A y 78B: el conteo de «Embarques» que no cuadra con «Armar embarque», la barra inferior con tres secciones, y lo listado en `docs/ux/REVISION_VISUAL_*.md`.

### WMS-79 · Pedido del cliente ligado a producción y embarque (hecho el 2026-11-20, ADR 0094)

**Depende de:** WMS-29 (reporte de producción) y WMS-31 (cierre). **Corazón** (toca reservas y existencias): revisor independiente.

**Decisión del fundador (2026-11-16):** si hay material en inventario se embarca directo; si no, la orden de producción queda ligada al embarque para que no pueda irse sin lo que pidió el cliente.

**Flujo:** el cliente carga un pedido de salida (p. ej. 500 piezas). Al liberarlo, el sistema aparta lo que hay; si falta y el producto tiene receta vigente, crea la solicitud de producción por lo que falta, ligada a la línea del pedido (el pedido muestra «en producción: OP-…»). Cuando producción reporta, lo producido se aparta para esa línea (el mismo reparto a pedidos que esperan del cross-docking, WMS-54) y sigue su surtido, empaque y embarque normales. Si la orden se cierra con menos, el pedido lo dice y se decide (esperar otra orden o despachar parcial). Cancelar el pedido no cancela la orden: lo producido queda libre.

**Por empresa:** ajuste apagado por omisión; con él apagado nada cambia.

**Listo cuando:** un pedido con faltante genera su solicitud ligada; lo producido queda apartado para ese pedido y no para otro; no se produce dos veces lo mismo al liberar dos veces o a la vez; el rastreo va de pedido a orden y a embarque; reconciliación sin diferencias.


**WMS-28 hecho (2026-11-16, ADR 0073):** órdenes de producción con materiales apartados, tareas «Surtir a producción», área de producción y proceso de la orden. Pendiente: reporte y consumo (WMS-29), solicitudes (WMS-28B), cierre (WMS-31), «Materiales surtidos» como etapa, avisos, revisar las pantallas en navegador y las preguntas abiertas del ADR.

**WMS-76 hecho (2026-11-16, ADR 0074):** `lockRows` siempre por la llave primaria, `lockAllFacilities`, y el reintento por clave del motor de procesos compara el proceso. Pendiente, paso propio: un almacén archivado no debe recibir existencias ni documentos nuevos (los movimientos revisan `facility.archivedAt` bajo su candado; cada documento con `facilityId` toma su almacén compartido antes de crearse); `lockAllFacilities` con ids fuera de orden (varias instancias). Lo que sigue es el encargo original:

**WMS-76, antes de WMS-29 (abierto el 2026-11-16):** corregir el interbloqueo de `registerTransfer` (y de toda llamada de `lockRows` con varios ids sobre tablas que los movimientos bloquean de una en una) contra salidas, liberación de pedidos y cambios de estado en el mismo estante. Paso «corazón», con pruebas `Promise.all` y revisor independiente; se abre al unirse WMS-28.

**WMS-75 hecho (2026-11-16, ADR 0072):** estado «En restauración», decisión «A restauración» en devoluciones, lista derivada, uso de ubicación y ajuste de liberación. Pendiente: la decisión de Calidad «A restauración» (WMS-30B), la orden de reproceso (WMS-29B), filtro por estado en Inventario, `verify:ui`/`verify:a11y` de la pantalla nueva.

**WMS-74B hecho (2026-11-16, ADR 0071):** procesos en embarques (primer documento del motor). Pendiente: «Seguimiento» por etapa, tiempos por etapa (WMS-33), procesos en pedidos, traslados y compras, y las decisiones del fundador anotadas en el ADR (esperar siempre, forzar una salida, Montacarguista y Comprador).

**WMS-30-0 hecho (2026-11-16, ADR 0068):** inspección al recibir, devolver y desechar lo rechazado (`DISPOSAL`) y retención genérica. Pendiente: webhook del desecho, la regla de inspección al importar productos, `verify:ui`/`verify:a11y` de «Desechar» y «Por inspeccionar».

**WMS-74 hecho (2026-11-16, ADR 0069):** motor de procesos en plataforma, sin ningún documento declarado todavía (el primero es la orden de producción, WMS-28). Pendiente: autorización por etapa, avisos a otros roles además del área, tiempos por etapa (WMS-33), vista de toda la cadena, embarques (WMS-74B), órdenes de compra, pedidos y traslados.

**WMS-30A hecho (2026-11-16, ADR 0067):** planes de inspección por producto y catálogo de defectos, con Calidad disponible para contratar. Pendiente: la inspección misma (WMS-30B), reordenar puntos, copiar el plan de otro producto, planes por categoría o proveedor, precio y textos del sitio (fundador).

**WMS-27 hecho (2026-11-16, ADR 0066):** receta versionada en la ficha del producto, sin ciclos, con Producción disponible para contratar. Pendiente: armar y desarmar el mismo kit (pregunta al fundador), área de producción y proceso de la receta (WMS-28), precio y textos del sitio (fundador), la pantalla de receta en `verify-a11y`.

Igual que en el v2 (especificación 5.4–5.6): recetas versionadas (WMS-27),
órdenes de producción con reserva de insumos (WMS-28), consumo, producción por
turno y trabajador, y merma (WMS-29, con el caso 5.5 como prueba de
aceptación), inspección y liberación por lote (WMS-30, **PC-4**, **PC-5**;
también la inspección en recepción) y producto terminado a su ubicación
(WMS-31, hecho el 2026-11-20). Módulos `production` y `quality`, contratables por separado.

**Propuesta de flujo (2026-11-14):** [`docs/flujos/PRODUCCION_CALIDAD.md`](flujos/PRODUCCION_CALIDAD.md),
segunda versión con las respuestas del fundador a D1–D11 (sección 1). Agrega
tres pasos que este plan no tenía: **WMS-74** (motor de procesos y subprocesos
configurables por empresa, de plataforma), **WMS-74B** (procesos en embarques)
y **WMS-28B** (solicitud de producción desde el piso); hace de las fotos
(WMS-37) un requisito y pone WMS-59 primero. La tercera versión (2026-11-14) trae además sus
respuestas a P1–P13, la sección de roles y el motor de procesos con candado
entre etapas y relevo automático entre áreas. El fundador ya contestó también P3, P6, P7, P1b,
P8b y P10b (están en `MEMORY.md`); la quinta versión (unida el 2026-11-14) las
incorpora, agrega **WMS-75** (estado «En restauración») y **WMS-29B** (orden de
reproceso), y dejó abiertas cinco preguntas: P7c, P8c, R1, R2 y R3. **El
fundador las contestó el 2026-11-15** (sexta versión, sección 1.4): Almacén y
el Supervisor de almacén también deciden las solicitudes de producción (P7c);
«tareas asignadas» es toda actividad asignada a la persona, incluidas las
tareas de almacén (P8c); estado «En restauración» para cualquier empresa y
orden de reproceso con Producción (R1); lo restaurado vuelve directo al
inventario o pasa por Calidad según un ajuste de la empresa (R2); y el
Almacenista de piso no manda a restauración (R3). Al revisar esa versión
(2026-11-16) salieron dos puntos más, que contestó ese mismo día: la orden
guarda quién aprobó la solicitud y quién la ejecutó (P7d) y lo disponible del
área que nadie ha tomado no impide pedir (P8d). Ya no hay preguntas abiertas.
**El fundador indicó empezar el 2026-11-16**, un paso a la vez; el orden de pasos es el de la sección 12 de la propuesta, con
WMS-59 primero.

### WMS-60 · API y webhooks

**Hecho (2026-11-14, ADR 0058).** Pendiente: prueba de entrega contra un servidor HTTPS real; editar llaves y reenviar entregas desde la pantalla; elegir almacén por llamada; más escrituras cuando un cliente las pida; avisar al desactivar a alguien con llaves activas; decidir los límites de uso por plan.

- **Qué:** API REST por empresa con llaves propias y permisos por llave,
  límites de uso, documentación generada (OpenAPI) y webhooks firmados de los
  eventos principales (recepción, despacho, ajuste, cambio de estado).
- **Depende de:** etapa de despacho cerrada (WMS-16).
- **Pruebas:** una llave no alcanza otra empresa (**PC-1**); webhook firmado y
  reintentado sin duplicar; límites.

### WMS-61 · Facturación fiscal (módulo independiente)

- **Qué:** módulo `billing_cfdi` desacoplado del núcleo con un adaptador por
  proveedor de timbrado (PAC); el núcleo solo publica los documentos a timbrar.
- **Depende de:** WMS-60 y decisión del fundador sobre el PAC.

### WMS-62 · Integraciones comerciales

- **Qué:** conectores sobre la API (ERP, tiendas en línea) y plantillas de
  importación y exportación adicionales.
- **Depende de:** WMS-60.

### WMS-63 · Ventas (pendiente de decisión del fundador)

- **Qué:** módulo H de las instrucciones (clientes, cotizaciones PDF, órdenes de
  venta conectadas a los pedidos de salida). Se quitó el 2026-11-09 (ADR 0032);
  su código sigue en el historial de git. **No se programa hasta que el
  fundador decida.**

## Fase 4. Inteligencia operativa

| ID | Paso | Depende de |
| --- | --- | --- |
| WMS-32 | Indicadores de almacén: rotación, mayor movimiento, sin movimiento, exactitud, pedidos completos y a tiempo, tiempos de recepción y surtido, rendimiento por trabajador y por zona; filtros por periodo, almacén, producto y persona | **Hecho (2026-11-19, ADR 0082).** Pantalla Inventario › «Indicadores» (`/inventario/indicadores`) con todos esos indicadores, periodos de hasta 92 días y filtros de almacén, producto y persona; solo lectura, dentro del alcance por almacén y zona, costos solo con `inventory.cost.read`; permisos nuevos `inventory.kpi.read` e `inventory.worker_performance.read`, ajuste `inventory.kpi.idle_days` e índice `warehouse_task(organizationId, deliveredAt)`. Desbloquea WMS-34 y WMS-65. Pendiente: comparación con el periodo anterior, exportación y tableros (WMS-34), cifra de toda la empresa, tiempo de descarga y productividad por hora; volver a medir la carga en el equipo de referencia (p95 de 615 ms con 20 personas en el contenedor, con otras pantallas también sobre 500 ms). Fase 2 |
| WMS-33 | Indicadores de producción y calidad | WMS-27..31 | **Hecho (2026-12-01, ADR 0106; revisor independiente «unir», unido a `claude/focused-johnson-vv8mzp`).** Solo lectura y sin migraciones: Producción › «Indicadores» (órdenes cerradas completas y a tiempo, tiempos desde la liberación, buenas y malas con su rendimiento, merma de material, material contra receta, por área y, con costos, el valor de lo producido) y Calidad › «Indicadores de calidad» (aprobadas a la primera por origen y producto, defectos, tiempos de verificación y abiertas), con las reglas de periodo y comparación de WMS-32/34, un almacén y las áreas o ubicaciones del alcance. Permisos nuevos `production.kpi.read` y `quality.kpi.read`. Pendiente: exportación (no encaja en `buildExport` sin tocar Inventario), tiempos por etapa de proceso, filtros por producto o persona y gráficas. |
| WMS-34 | Tableros por rol (gerencia, supervisión) y exportación | WMS-32 | **Hecho (cerrado y unido el 2026-11-20, ADR 0085).** Sin pantalla nueva (decisión del fundador): Inicio suma «Trabajo abierto por persona» para Supervisión; Indicadores suma el periodo anterior, «Por almacén» y «Descargar» (Excel o CSV) para Gerencia; sin permisos, tablas ni migraciones nuevas. Revisor independiente en dos vueltas («no unir» y después «unir»). Pendiente: rendimiento con 10,000 productos (lo causan «sin movimiento» y «mayor movimiento» de WMS-32; paso propio WMS-91 propuesto al fundador, sin respuesta), WMS-33, WMS-64, gráficas y envío por correo, y volver a correr `verify:ui` y `verify:a11y` sobre el commit final. |
| WMS-91 | Rendimiento del servidor en Indicadores, Inicio e Inventario (p95 < 500 ms con 20 personas y 10,000 productos) | WMS-32, WMS-34 y WMS-86 | **Hecho (2026-12-01, ADR 0105; revisor independiente «unir», unido a `claude/focused-johnson-vv8mzp`).** Con un año de historia y 80 ubicaciones en un mismo almacén, Indicadores de 90 días tarda ≈1.6 s (lo pone el volumen de la ventana). Sin cambiar qué cuenta ningún indicador ni agregar tablas de resumen: «sin movimiento» ya no manda 10,000 ids en un `IN` (Indicadores con una persona ≈700 → ≈200 ms), el resumen del día cuenta los movimientos con un solo agrupado, Inicio e Inventario leen en paralelo, y dos índices de expansión (`stock_balance(organizationId, status, locationId)` y `stock_movement_line(organizationId, createdAt)`, migración `20261201180000_wms91_indices`). Con 10,000 productos y 20 personas, todas las pantallas de `load:test` quedan bajo 500 ms de p95 en el equipo de referencia (peor: «Indicadores por almacén», 432 ms, con ≈90 lecturas por pantalla); antes Indicadores, Inicio e Inventario iban de 700 ms a 1.2 s. **No llega con 2 núcleos para Node y MySQL juntos** (simulación del servidor real): la CPU por lectura (≈150 ms) satura las ráfagas. Pendiente: memorizar por petición las lecturas repetidas de permisos y alcance (paso propio con revisión de seguridad), medir en el servidor real y con historia de meses. |
| WMS-64 | Automatizaciones configurables por empresa (si pasa X, hacer Y: avisar, crear tarea, bloquear) | WMS-56 | **Hecho (cerrado y unido el 2026-11-20, ADR 0092).** Reglas por empresa en Configuración › «Automatizaciones»: ocho disparadores (cuatro hechos y cuatro estados que revisa una ronda horaria) y cuatro acciones (avisar, abrir una incidencia, abrir un conteo y bloquear un lote por caducar), cada una a nombre de la persona que guardó la regla y recortada a su permiso, con topes contra círculos y pausa tras cinco fallas; permiso `platform.automation.read` y tres migraciones de expansión. Revisor independiente en cuatro vueltas (las tres primeras «no unir», la cuarta «unir»). Pendiente: disparadores de calidad y producción (WMS-33), incidencias y devoluciones (aún no publican hechos), crear traslados o solicitudes de compra, y que «Cambiar estado» respete lo que lleva una tarea de traslado en curso. |
| WMS-65 | Slotting: recomendación de reubicar por rotación y optimización de espacios | WMS-32 y WMS-22 | **Hecho (cerrado y unido el 2026-11-20, ADR 0086).** Inventario › «Sugerencias de reubicación» (`/inventario/reubicaciones`, enlace bajo el título de Inventario; sin aviso en Inicio, decisión del fundador): tres tipos derivados en cada consulta (acercar a surtido lo de clase A, sacar de surtido lo que no sale, juntar lo repartido) y «Crear tarea», que crea un traslado normal con `createTask`; permiso nuevo `inventory.slotting.read` (titular, Administración, Almacén, Supervisor, Consulta y Gerencia); sin tablas ni migraciones. Revisor independiente en dos vueltas («unir» en la segunda). Pendiente: aviso en Inicio, ronda automática, ubicaciones sobre su capacidad, mover tarimas, sugerir reglas de reposición, y `verify:ui`/`verify:a11y` sobre el commit final. |
| WMS-66 | Búsqueda global (productos, ubicaciones, pedidos, órdenes, lotes, tareas) que respeta permisos y alcance | **Hecho (2026-11-19, ADR 0081).** Pantalla `/buscar` con «Buscar» junto a «Avisos»; motor en `src/platform/search` y fuentes por módulo; cada tipo solo si la persona abre su pantalla y cada resultado solo si esa pantalla lo mostraría; documentos por número, productos y proveedores por palabras, lotes, series y tarimas por código; lectura exacta con un resultado abre el registro; índice `lot(organizationId, code)`. Sin tablas ni permisos nuevos. Pendiente: buscar por referencia del cliente y por guía, olas, conteos, equipos y recetas, y resultados de almacenes archivados. WMS-20 |
| ~~WMS-101~~ | Búsqueda con números y códigos incompletos, y campana de avisos arriba a la derecha (fundador, 2026-11-25) | **Hecho (2026-11-26, ADR 0081, ampliación).** «INC-000», «PS-12» o solo «INC» listan los documentos que empiezan así; lotes y series por su inicio desde 3 caracteres; «Avisos» sale de la barra lateral y queda solo la campana arriba a la derecha. Pendiente: tolerancia a errores de escritura en productos y proveedores. WMS-66 |

Pruebas de la fase: cada indicador contra un escenario con resultado conocido;
costos solo para quien puede verlos; carga con p95 < 500 ms.

## Transversal: piso, seguridad e infraestructura

| ID | Paso | Depende de |
| --- | --- | --- |
| WMS-35 | PWA instalable (manifiesto, ícono, pantalla sin conexión que lo dice) | — |
| ~~WMS-37~~ | Evidencias fotográficas (archivos privados). **Hecho (ADR 0063)** con su primer uso en incidencias. Pendiente: recepción con daño, devoluciones de clientes, ajustes y sus solicitudes de aprobación; las de producción, calidad y procesos las agrega cada paso; cupo de almacenamiento por empresa (WMS-67) | — |
| ~~WMS-38~~ | Terminales compartidas: cambio rápido de persona con PIN, cierre automático y rastro individual. **Hecho (ADR 0061).** Pendiente: redes permitidas por terminal, tarjeta NFC, y lo anotado en `REVISION_PIN.md` | — |
| WMS-39 | Incidencias y notificaciones dentro de la app | WMS-16 |
| ~~WMS-40~~ | Sesiones del equipo para el administrador: dispositivo, navegador, IP, última actividad; cerrarlas a distancia. **Hecho (ADR 0059).** Pendiente: ubicación aproximada por IP (WMS-68) | — |
| ~~WMS-68~~ | Historial de accesos por persona y alertas de accesos sospechosos (dispositivo nuevo, muchos fallos). **Hecho (ADR 0064).** Pendiente: país por IP con la cabecera de Cloudflare cuando haya servidor, retención de los eventos, reintento del correo de alerta | — |
| ~~WMS-42~~ | Equipos del almacén: registro, mantenimiento e incidencias; la tarea puede pedir un tipo de equipo. **Hecho (ADR 0065).** Pendiente: mantenimiento por horas, pedir equipo por regla o en tareas del sistema, trasladar un equipo a otro almacén, capacidad de carga, fotos | — |
| ~~WMS-67~~ | Almacenamiento externo de archivos (compatible con S3, pensado para Cloudflare R2) detrás de la interfaz actual, con cupo por empresa y respaldo independiente. **Hecho (ADR 0070).** Pendiente: probar contra una cuenta real de R2 cuando haya servidor, purgar del respaldo lo borrado en la app | — |
| ~~WMS-93~~ | Configuración de toda la empresa solo para quien ve toda la empresa (auditoría 6, WMS-SEC-01). **Hecho (2026-11-21, ADR 0038).** | — |
| ~~WMS-94~~ | Cambios de equipo solo sobre personas dentro del alcance de quien cambia (auditoría 6, WMS-SEC-02). **Hecho (2026-11-21, ADR 0038).** | — |
| ~~WMS-95~~ | Dispositivo conocido al iniciar sesión contra el bloqueo dirigido (auditoría 6, WMS-SEC-03). **Hecho (2026-11-21, ADR 0095).** Pendiente: desafío por correo para un dispositivo nuevo bloqueado | — |
| ~~WMS-96~~ | Lector de XLSX sin amplificación de CPU por cadenas compartidas (auditoría 6, WMS-SEC-04). **Hecho (2026-11-21).** Pendiente: guardar la vista previa al subir para no releer el archivo en cada visita | — |
| ~~WMS-97~~ | Efectos de autorización de ajustes y conteos revalidan a quien pidió (auditoría 6, WMS-SEC-05). **Hecho (2026-11-21, ADR 0053).** | — |
| ~~WMS-98~~ | «Desplegar» solo con commits de `pruebas` con CI en verde (auditoría 6, WMS-SEC-06). **Hecho (2026-11-21, ADR 0024).** Pendiente del fundador: revisores y ramas del environment `produccion` en GitHub | — |
| ~~WMS-99~~ | Etiqueta de un bulto con permiso de pedidos (auditoría 6, WMS-SEC-07). **Hecho (2026-11-21, ADR 0047).** | — |
| ~~WMS-100~~ | Pendientes de prioridad baja de la auditoría 6: importaciones de pedidos por almacén (WMS-SEC-08), ubicaciones fuera del alcance en fichas de producción y Calidad (WMS-SEC-09), copiador de respaldos desde código de root (WMS-SEC-10) y las notas de endurecimiento | **Hecho (2026-12-01, ADR 0104):** importaciones con almacén y fuera del alcance «no existen»; «otra ubicación» en las fichas; copiador sellado por root (`sellar-copiador`, `copiar-archivos`); `clientIp` sin `X-Real-IP` y Caddy redacta `?t=`. Revisor independiente «unir»; unido a `claude/focused-johnson-vv8mzp`. Pendiente: `ReadWritePaths`, reparto de la cola entre empresas y probar `sellar-copiador` y `copiar-archivos --recount` en el servidor (Ubuntu 26.04) |
| ~~WMS-113~~ | `overrides` de `cross-spawn` a 7.1.2 por GHSA-ghv9-86vm-4v8m (crítico, solo Windows), que dejaba en rojo la auditoría de dependencias de CI. **Hecho (2026-12-01, ADR 0002).** Quitarlo cuando Prisma traiga `cross-spawn >= 7.1.0`. | — |
| WMS-47 | Ambientes de desarrollo, pruebas y producción; VPS, dominio, Cloudflare, contenedores, respaldos fuera del servidor, monitoreo, logs centralizados, alertas, restauración periódica (**PC-8**) | Fundador elige proveedor |

Operar sin conexión (cola local con idempotencia) solo después de WMS-35 y
WMS-36, y solo para lo que la especificación 4.5 permite.

## Fase 5. Escalabilidad comercial

| ID | Paso | De quién |
| --- | --- | --- |
| WMS-69 | Licencias y suscripciones del WMS: módulos y usuarios adicionales, almacenes, planes mensuales o anuales, sobre los derechos (`entitlement`) que ya existen | Fundador fija precios; desarrollo |
| WMS-43 | Asistente de configuración inicial: almacenes, ubicaciones, equipo, parámetros, importación de productos y existencias | Desarrollo. **Hecho (2026-11-19, ADR 0083).** Amplía la guía de primer uso a «Configura tu empresa» (`/configuracion/inicial` e Inicio), derivada de lo que existe, sin tablas ni permisos nuevos; saltar no se recuerda. Desbloquea WMS-44 y WMS-45 (sin abrir; WMS-45 cerrado sin hacer el 2026-11-20). Pendiente: plantillas por giro (WMS-45, cerrado sin hacer); el fundador puede decidir que saltar se recuerde. |
| WMS-44 | Empresa de demostración con datos ficticios por giro | Desarrollo. **Hecho (2026-11-20, ADR 0089).** El fundador dijo que sí el 2026-11-19; como «por giro» sigue sin decidir (WMS-45, cerrado sin hacer el 2026-11-20), los datos son genéricos, de ningún giro. El personal de plataforma la crea desde la consola interna (`/interno/demostraciones`, en dos pasos) para una cuenta existente con el correo confirmado y sin empresa (nunca del personal); `createDemoCompany` crea en una transacción la empresa con `organization.isDemo` (inmutable), el plan fijo (todos los módulos, 100 productos, 3 usuarios, 1 almacén, 1 GB, 14 días) y `demo_company`, y el trabajo `platform.demo_prepare` (un solo intento) carga el juego `generic` por los servicios reales. Una demostración rechaza pagos manuales, órdenes de compra por correo, llaves de la API, webhooks y transferir la titularidad; la app muestra «Empresa de demostración». Migración `20261120120000_wms44_demo_company`; revisor independiente en una vuelta («unir»); 3,271 pruebas. **Decidido por el fundador (2026-11-20): se queda así** (una empresa propia por cuenta; la empresa real se crea con otro correo). Pendiente, como paso propio sin abrir: convertir la demostración en empresa real o permitir una empresa real además de la demostración. Pendiente: varios juegos de datos (WMS-45, plantillas por giro: cerrado sin hacer el 2026-11-20), registro público, borrar o reiniciar; las pantallas de la consola, el comportamiento con un worker real y dos procesos y el aviso con una demostración real no se revisaron en navegador. |
| WMS-45 | Plantillas por giro (almacén general, comercial, manufactura, 3PL) que activan módulos, parámetros y campos personalizados | **Cerrado sin hacer (fundador, 2026-11-20: «Deja la plantilla de giro como no»).** No se abre. La necesidad la cubre lo que ya existe: ajustes de operación (WMS-49), campos personalizados (WMS-58), módulos contratables y el asistente de configuración inicial (WMS-43); la regla de nada pensado para un solo giro sigue. |
| WMS-46 | Manuales: por rol, de instalación, de actualización y de respaldo y restauración | Desarrollo. **Hecho (2026-11-19).** Pendiente: pasada de actualización al cerrar la tanda del 2026-11-19 |
| WMS-70 | Portal de administración de clientes: estado de cada empresa, uso, versión, salud; actualizaciones automáticas en todos los clientes (**PC-10**) | Desarrollo. **En curso como «WMS Operations Center» en `/interno` (pedido del fundador, 2026-11-30), en las entregas WMS-105 a WMS-111.** Las actualizaciones automáticas siguen siendo el despliegue por GitHub Actions (una sola instalación para todas las empresas). |
| WMS-105 | Base del centro de operaciones: roles del personal (ADMIN, SUPPORT, BILLING, VIEWER), matriz `console.*`, bitácora de plataforma solo de agregar, contraseña y código para asignar planes y registrar o anular pagos, barra lateral, Inicio con estados comerciales y salud reales, lista de empresas paginada con filtros, Bitácora y Personal | Desarrollo. **Hecho (2026-11-30, ADR 0096).** Revisor independiente de seguridad. Pendiente: pantalla para administrar personal (hoy solo línea de comandos, a propósito), copia inmutable de la bitácora fuera de la base, aviso al titular cuando cambie su plan, reautenticación para crear demostraciones, revisión en navegador (`verify:ui`/`verify:a11y`) de las pantallas nuevas. |
| WMS-106 | Ficha completa de la empresa en la consola: Resumen, Plan y módulos (reutiliza `ProvisionForm`), Configuración (solo lectura), Consumo e Historial; **sin directorio de usuarios** (fundador, 2026-11-30) | **Hecho (2026-12-01, ADR 0097).** Pendiente: tickets y SLA en Resumen e Historial (WMS-107/108); medición histórica de llamadas a la API. |
| WMS-109 | Monitoreo con AWS CloudWatch (CPU, red, estado; memoria y disco si se instala el agente) | **Preparado y apagado (2026-12-01, ADR 0101).** Para encenderlo, el fundador: cuenta y región, autorizar costos, rol IAM de solo lectura en la instancia, IMDSv2 obligatorio y `MONITORING_DRIVER=cloudwatch` (pasos en `docs/MONITOREO.md`). Sin probar contra AWS real; S3 Object Lock solo evaluado. |
| WMS-107 | Mesa de ayuda: tickets `TK-0001` (crean titular y Administración), conversación, notas internas, adjuntos, horas | **Hecho (2026-12-01, ADR 0098).** Los adjuntos se guardan pero no se descargan hasta que el fundador elija un escáner antimalware. Pendiente: adjuntos del personal, aviso al personal por ticket nuevo. |
| WMS-108 | SLA y contratos de soporte (plantillas, contrato por empresa, horario y festivos, horas incluidas) | **Hecho (2026-12-01, ADR 0099).** Valores provisionales, no contractuales, por aprobar del fundador; la empresa no ve el SLA; sin avisos por vencer. |
| WMS-110 | Base de conocimiento interna (sin acceso de clientes), con versiones y ligada a tickets | **Hecho (2026-12-01, ADR 0100).** Sin adjuntos en artículos. |
| WMS-111 | Búsqueda de la consola: empresas, tickets, demostraciones y artículos | **Hecho (2026-12-01, ADR 0102).** Buscar no deja rastro del texto en la bitácora. |
| WMS-48 | Lo comercial: nombre, precios, contrato, SLA, retención, términos y privacidad revisados | Fundador |

Después: piloto en una empresa real; medir y corregir antes de escalar.

## Modularidad y pasos comerciales (propuestos el 2026-12-01, sin abrir)

Detalle en `docs/arquitectura/AUDITORIA_MODULARIDAD.md` y `docs/comercial/REQUERIMIENTOS_MANUFACTURA.md`. Ninguno se abre sin indicación del fundador.

- **Decidido (fundador, 2026-12-01):** Almacén avanzado y Analítica serán módulos aparte; el orden es primero pruebas y después reorganizar.
- **MOD-B** (primero): pruebas de pantallas y servicios para las seis combinaciones de módulos, incluida la desactivación con trabajo abierto. Listo cuando cada combinación permitida funciona sin mostrar nada de módulos no contratados.
- **MOD-A:** relaciones opcionales entre módulos declaradas en el contrato y una prueba que falle si un módulo usa tablas de otro sin declararlo.
- **MOD-C:** separar la interfaz de Inventario para pantallas de la que solo usan otros módulos, con regla de `eslint-plugin-boundaries`.
- **MOD-D:** carpeta de integraciones dentro de Inventario (sin cambiar quién escribe existencias; revisor independiente).
- **MOD-E:** módulo «Almacén avanzado» que gobierna los ajustes de acomodo, tarimas, empaque, olas, cross-docking, reposición y capacidad.
- **Analítica:** módulo con gráficas, periodos anuales, atascos y pérdidas en dinero (coincide con WMS-120).
- **Tentativos para el prospecto de manufactura** (números asignados al abrirse): WMS-114 límite de restauraciones por pieza, WMS-115 adjuntar documentos al pedido, WMS-116 solicitudes de producción automáticas, WMS-117 subensambles en cadena y recetas grandes, WMS-118 carga al camión con escaneo, WMS-119 compra automática con autorización, WMS-120 Analítica.

## Decisiones del fundador que este plan necesita

1. **Orden:** almacenes y ubicaciones configurables (WMS-18, WMS-22, WMS-20,
   WMS-21) antes de empaque y despacho, como pide la Fase 1. Aprobado por el fundador el 2026-11-10.
2. **Ventas (WMS-63):** reintegrarla como módulo opcional o dejarla fuera.
   Plantillas por giro (WMS-45): resuelta el 2026-11-20, no se hace («Deja la plantilla de giro como no»).
3. **Proveedor de infraestructura y de timbrado** (WMS-47, WMS-61).
4. **Precios del WMS** (WMS-69, WMS-48). Modelo propuesto el 2026-12-01 (implementación + licencia mensual + bolsa de horas, tres paquetes) en `docs/comercial/MODELO_DE_COBRO.md`; sin decidir.
5. **Cuenta de una demostración y su empresa real (WMS-44, ADR 0089), resuelta el 2026-11-20:** «Lo de la cuenta déjalo así de momento, yo le comento al cliente, igual déjalo anotado, que solo se puede una empresa por correo». La cuenta que recibe una demostración no puede tener después su empresa real (`createOrganization` rechaza a quien tiene una membresía activa; la marca no cambia, nada se borra y a los 14 días queda en solo lectura): una empresa propia por cuenta (por correo); la real se crea con otro correo y el fundador se lo comenta al cliente. Convertir la demostración en empresa real o permitir una empresa real además de la demostración quedan como paso propio futuro, sin abrir.
6. ~~**Material sin costo en el reporte de producción (WMS-29, ADR 0087)**~~ **Resuelta con WMS-92 (2026-11-20):** el fundador decidió que lo producido tome el costo de los materiales que sí lo tienen; sin ningún material con costo, entra al promedio vigente del producto (alternativa que puede cambiar: valor cero).
7. **Límites de la verificación de Calidad (WMS-30B, ADR 0091), a decidir por el fundador si quiere cambiarlos:** (a) «Cambiar estado» con `inventory.status.release` puede liberar a mano lo producido no retenido aunque su lote espere etapas (cerrarlo exigiría que «Cambiar estado» consulte las etapas del lote); (b) las piezas sin lote son intercambiables, así que iniciar por un reporte listo puede tomar piezas de otro que espera (se distingue con lote); (c) desechar piezas presentes no es destino de la verificación; (d) Almacén y Supervisor verifican lo producido sin Calidad.
8. **Cierre de la orden de producción (WMS-31, ADR 0093), a decidir por el fundador si quiere cambiarlo:** el material sobrante queda libre en el área sin tarea de regreso, y se cierra con verificaciones abiertas (siguen después del cierre). Tampoco hay autorización para cerrar con faltante (pide motivo).

## Correspondencia con el plan v2

| v2 | v3 |
| --- | --- |
| Etapa B (WMS-15..17) | Fase 2, después de almacenes y ubicaciones |
| Etapa C (WMS-18..22) | Fase 1 |
| Trazabilidad (WMS-22B del v2; no es el WMS-22B de este plan) | Dentro de WMS-21 |
| Etapa D (WMS-23..26) | Fase 2 |
| Etapa E (WMS-27..31) | Fase 3 |
| Etapa F (WMS-32..34) | Fase 4 |
| Etapa G (WMS-35..42) | Transversal; WMS-36 con la Fase 2, WMS-41 con aprobaciones |
| Etapa H (WMS-43..48) | Fase 5 y transversal (WMS-47) |
| Etapa I (API, CFDI) | Fase 3 (WMS-60, WMS-61) |
| — | Nuevos: WMS-49..70 y, de la retroalimentación de campo, WMS-71..73 |
