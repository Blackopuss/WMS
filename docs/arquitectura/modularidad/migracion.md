# Estrategia de migración

MOD-A · 2026-12-05 · ADR 0109. Cómo se llega a la arquitectura objetivo sin
que ninguna empresa pierda funciones ni información. **Nada de esto se
ejecuta hasta que el fundador apruebe la estrategia con los datos de la
consulta.**

## 1. Principios

1. **Nada se pierde.** Ninguna función que una empresa usa hoy deja de
   estar disponible para ella, y ningún dato se borra, se mueve ni se
   reescribe.
2. **Ningún derecho comercial cambia sin aprobación.** Dar o quitar un
   módulo a una empresa es una decisión del fundador, empresa por empresa o
   por regla aprobada.
3. **Solo migraciones de expansión** (ADR 0024). No se renombra ni se borra
   ninguna tabla, columna, clave de ajuste ni valor de enumeración. Así
   `volver` funciona sin tocar la base.
4. **Primero se mide.** La consulta de `consulta-empresas.md` va antes de
   decidir la regla.
5. **Cada etapa se puede revertir** sin restaurar datos.

## 2. Qué se sabe hoy de las empresas

- Los contratos no dan módulos por omisión. `provisionCompany` recibe la
  lista de módulos de quien asigna el plan; solo la empresa de demostración
  recibe todos los disponibles.
- Los derechos se guardan por empresa en `entitlement` (`kind = MODULE`,
  `key` = id del módulo, con vigencia).
- Según `AGENTS.md` (fundador, 2026-12-01), el servidor de AWS es solo de
  pruebas y no tiene clientes. Aun así se trata como si los tuviera.
- **Actualización (2026-12-06):** el fundador corrió la consulta en el
  servidor: una sola empresa, sin uso y con sus cuatro módulos vigentes
  hasta la misma fecha (resultado en `consulta-empresas.md`). Lo que sigue
  en este punto es lo que se sabía antes de consultar.
- No se había consultado el servidor. No se sabía cuántas empresas hay, qué
  módulos tienen, si alguna tiene vigencias distintas por módulo ni qué
  funciones avanzadas usan.

## 3. Asignación de los módulos nuevos

Opciones que se evaluaron:

| Opción | Regla | A favor | En contra |
| --- | --- | --- | --- |
| A. Derecho adquirido | Toda empresa con Inventario recibe Almacén avanzado y Analítica con la misma vigencia que su Inventario | Nadie pierde nada, sin excepciones que revisar | Empresas que nunca usaron lo avanzado lo reciben sin pagarlo |
| B. Por uso | Recibe Almacén avanzado quien tenga alguna señal de uso; Analítica, todas | Regala menos | Hay que definir «uso» campo por campo; una señal que falte deja a alguien sin una función |
| C. Caso por caso | El fundador decide cada empresa con su fila | Control total | Solo sirve con pocas empresas |

**Decidido por el fundador (2026-12-05): derecho adquirido (opción A).**
Ninguna empresa pierde funciones que ya tiene contratadas o usa. Antes de
MOD-C1 se verifican los contratos y la salida de la consulta, y la
asignación definitiva respeta las condiciones comerciales existentes. El
esquema comercial nuevo vale solo para las empresas que se den de alta
después. Precios, planes y paquetes no se modifican durante estas etapas.

Analítica no se puede asignar por uso: ver indicadores no deja rastro en la
base.

Señales de uso de Almacén avanzado, si se elige B (basta una):

- Más de un almacén activo.
- Alguna ubicación de jerarquía, y sobre todo existencias fuera de
  «General».
- Capacidad o restricciones.
- Tarimas, bultos de empaque, olas, reglas de reposición, programas de
  conteo.
- Tareas de acomodo, de reposición o de cross-docking.
- Traslados entre almacenes.
- Alcance por zona.
- Algún ajuste avanzado encendido: `inventory.putaway.mode`,
  `inventory.containers.mode`, `inventory.packing.mode`,
  `inventory.picking.mode`, `inventory.crossdock.mode`,
  `inventory.replenishment.mode`, `inventory.capacity.mode`.

Regla fija, con cualquier opción: **una empresa con existencias fuera de
«General» conserva el uso de esas ubicaciones** aunque no tenga Almacén
avanzado. Es la regla «congelar, no amputar» del ADR 0109.

## 4. Qué cambia y qué no en los datos

| Tema | Cambio | Migración de datos |
| --- | --- | --- |
| Derechos de Almacén avanzado y Analítica | Filas nuevas en `entitlement` | Solo insertar, según la regla aprobada |
| Calidad sin Producción | Cambia el contrato; ninguna fila | Ninguna. Quien tiene Calidad ya tiene Producción |
| Estado efectivo | Un módulo baja a solo lectura si su dependencia venció | Ninguna. La consulta muestra si alguna empresa quedaría afectada |
| Permisos `analytics.*` y `warehouse.*` | Cambia a qué módulo pertenece una función | Ninguna en la base: se guardan roles, no permisos. Se revisan dos textos guardados: requisitos de avisos por correo en cola y capacidades de llaves de API |
| Roles | No cambian | Ninguna |
| Ajustes de operación | Cambia el módulo dueño de la definición | Ninguna. Las claves (`inventory.putaway.mode`…) no se renombran |
| Tablas | Cambia el dueño en la documentación (`scripts/data-model.mjs`) | Ninguna. Ninguna tabla se renombra |
| Área de producción de sistema | Ubicación nueva por almacén, al primer uso | Ninguna. Las áreas que ya existen siguen igual |
| «Preparación» | Las nuevas nacen sin nivel | Ninguna. Las que ya existen conservan su nivel |
| Niveles por omisión de un almacén | Los crea Almacén avanzado al primer uso | Ninguna. Los que ya existen se quedan |
| Verificación | Cambia el dueño del código | Ninguna (`responsabilidades.md`, 3.5) |
| Productos, proveedores, ubicaciones | Cambia la carpeta del código | Ninguna |
| Plan y precios | Módulos nuevos en `plan_module_price` | Versión nueva del plan (ADR 0008: las versiones no se editan) |
| Términos | Enumeran los módulos | Ninguna en MOD-C1 (D-5b, 2026-12-05): la versión vigente se mantiene y nadie acepta de nuevo. Se actualizan en una revisión comercial y legal posterior, cuando se definan los módulos y sus precios; esa versión nueva hará que todas las cuentas acepten de nuevo |

## 5. Orden

| Paso | Qué | Quién | Cuándo |
| --- | --- | --- | --- |
| 1 | Ejecutar la consulta y compartir la salida | Fundador | Antes de MOD-C1 |
| 2 | Proponer la regla de asignación con esos datos | Quien implementa | Antes de MOD-C1 |
| 3 | Aprobar la regla | Fundador | Antes de MOD-C1 |
| 4 | Pruebas de migración sobre una copia de esa forma de datos: antes y después, mismas filas y mismas funciones | Quien implementa | MOD-C1 |
| 5 | Migración de expansión que inserta los derechos | Despliegue normal, con respaldo verificado antes de migrar | MOD-C1 |
| 6 | Comprobar con la misma consulta que nada cambió salvo los derechos nuevos | Fundador | Después de MOD-C1 |

MOD-D1 y MOD-B no dependen de la consulta: no cambian derechos ni datos.

## 6. Reversión

| Etapa | Cómo se revierte | Qué queda |
| --- | --- | --- |
| MOD-A | Revertir el commit | Nada |
| MOD-D1 | Borrar las pruebas nuevas | Nada |
| MOD-B | Revertir el código | Nada: no cambia datos |
| MOD-C1 | `volver` a la versión anterior | Filas de derechos de módulos que el código anterior no conoce. Hay que comprobar antes que las ignora (pantalla «Mi plan», consola, `provisionCompany`); es una prueba de MOD-D1 |
| MOD-C2 | Revertir commit por commit; cada movimiento es un commit | Nada: solo cambian rutas de archivos |

## 7. Riesgos de la migración

| Riesgo | Cómo se contiene |
| --- | --- |
| Una empresa pierde acceso a existencias en ubicaciones de jerarquía | Regla fija de la sección 3 y prueba con ese caso |
| Un ajuste avanzado encendido deja de aplicarse con trabajo a medias | Los puntos que terminan lo empezado no llevan la llave de módulo; `moduleOpenWork` avisa |
| Vigencias distintas por módulo dejan a un módulo en solo lectura por sorpresa | La consulta lo muestra antes; se decide empresa por empresa |
| El código anterior falla con un derecho desconocido | Prueba antes de desplegar (sección 6) |
| Un permiso renombrado queda en un texto guardado | Búsqueda previa y lectura tolerante |
| La cuenta demo y la empresa de demostración dejan de mostrar todo | Reciben todos los módulos disponibles, como hoy |
