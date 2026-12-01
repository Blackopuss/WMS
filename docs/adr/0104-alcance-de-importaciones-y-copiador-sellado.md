# ADR 0104 — Alcance de las importaciones de pedidos y copiador de respaldos sellado

Fecha: 2026-12-01 · Estado: aceptada · Paso: WMS-100 (pendientes de prioridad
baja de la auditoría de seguridad 6) · Usa ADR 0038 (alcance por almacén y
zona), ADR 0070 (almacenamiento externo de archivos), ADR 0024 (despliegue) y
el párrafo de WMS-13B (importar pedidos)

## Contexto

La auditoría 6 (`docs/seguridad/AUDITORIA_6.md`) dejó tres hallazgos de
prioridad baja:

- **WMS-SEC-08:** una importación de pedidos (`outbound_import`) no sabía de
  qué almacén era: sus pedidos tomaban el almacén activo de quien la
  confirmaba. La lista y la revisión la mostraban a toda persona con
  `inventory.outbound.read`, así que alguien limitado a un almacén veía
  destinatarios y pedidos de otro. Además, el aviso «ya se importó como
  PS-0012» nombraba un pedido de otro almacén.
- **WMS-SEC-09:** la ficha del reporte de producción nombra la ubicación de
  cada material consumido y la de una verificación de Calidad nombra el
  destino de cada resultado. Quien alcanza el área (por ejemplo, limitado a
  una zona) veía nombres de ubicaciones de fuera de su zona.
- **WMS-SEC-10:** el copiador de archivos (`scripts/storage-copy.mts`) corre
  desde `/srv/almacen/current`, que la cuenta `almacen` puede escribir, y es
  el que recibe por la entrada estándar el token del bucket de respaldo. Quien
  lograra ejecutar código como `almacen` podía cambiar ese código y llevarse
  el token en el siguiente respaldo (riesgo que WMS-67 dejó aceptado).

## Decisión

### Importaciones de pedidos con almacén (WMS-SEC-08)

1. `outbound_import.facilityId` (columna nueva, opcional, llave compuesta a
   `facility`, índice `(organizationId, facilityId, createdAt)`): al subir el
   archivo se guarda el almacén activo de quien lo sube (`activeFacilityOf`).
2. Confirmar crea los pedidos **en el almacén de la importación**, ya no en el
   almacén activo de quien confirma; `holdOpenFacility` toma ese almacén. Una
   importación sin almacén (anterior a este paso y sin pedidos) sigue como
   antes: sus pedidos van al almacén activo de quien confirma.
3. Una importación existe solo para quien alcanza su almacén
   (`facilityInScope`, la misma regla que un pedido): lista, revisión,
   confirmación y cancelación responden «no existe» fuera del alcance. Una
   importación sin almacén solo existe para quien no tiene límite.
4. El aviso de un pedido ya importado solo dice su número si ese pedido es
   de un almacén del alcance; si no, dice «ya se importó» sin número. La
   unicidad del «Pedido» sigue siendo de toda la empresa (`sourceKey`).
5. La revisión dice de qué almacén saldrán los pedidos (encabezado: archivo ·
   almacén).

**Importaciones que ya existían:** la migración
`20261201170000_wms100_outbound_import_facility` es de expansión y llena el
almacén de las importaciones confirmadas con el de sus pedidos (todos los de
una importación son del mismo almacén). Las listas o canceladas sin pedidos
quedan sin almacén: solo las ve quien no tiene límite.

### Ubicaciones de fuera del alcance en producción y Calidad (WMS-SEC-09)

La ficha del reporte de producción (`getProductionReport`) y la de una
verificación (`getInspection`) siguen existiendo para quien alcanza el área o
la casilla, pero cada ubicación que esa persona no alcanza
(`locationsOutOfScope`) se muestra como «otra ubicación»: no se nombra. El
renglón se queda (cantidad, lote y series son del reporte o de la
verificación que sí alcanza); no se agrega ni se cuenta nada de fuera.

### Copiador de respaldos sellado (WMS-SEC-10)

1. El copiador se arma como **un solo archivo** con esbuild
   (`scripts/build-storage-copier.mjs`, sin dependencias nuevas: esbuild ya
   viene con `tsx`): `deploy/empaquetar.sh` lo deja en `.next/copiador.mjs`
   del paquete e imprime su `sha256` («Copiador: sha256 …» en el registro del
   workflow «Desplegar»); el despliegue que compila en el servidor hace lo
   mismo.
2. `sellar-copiador` (root, en `/usr/local/lib/almacen`) copia el copiador de
   la versión activa a `/usr/local/lib/almacen/copiador/copiador.mjs` (dueño
   root, 644, carpeta 755) y anota versión, commit y `sha256` en
   `copiador/origen`. Lee el archivo **con los permisos de `almacen`**
   (`runuser … head`), así un enlace plantado hacia un archivo de root no se
   copia. `instalar.sh` lo corre después del primer despliegue y al
   reinstalar si todavía no hay copiador; después solo cambia cuando el
   fundador lo vuelve a correr. **Un despliegue nunca vuelve a sellar.**
3. `copiar-archivos` (root) es la única forma de correr el copiador con el
   bucket de respaldo: comprueba que el copiador, su carpeta y
   `/usr/local/lib/almacen` sean de root y nadie más pueda escribirlos, y lo
   corre **como `almacen`** (`runuser`, entorno vacío, `node` de
   `/usr/local/bin`, carpeta `/srv/almacen/current` para leer `.env.local`),
   pasándole por la entrada estándar `/etc/almacen/archivos-respaldo.env`
   cuando se habla del bucket de respaldo. `respaldo` y `restaurar` lo usan
   en lugar de `almacen storage:copy`.
4. Corre como `almacen` y no como root a propósito: la configuración y la
   base las controla `almacen`, y un copiador de root con esos datos podría
   leer o escribir archivos de root. Que otro proceso de `almacen` no lea su
   memoria lo cuida Yama (`kernel.yama.ptrace_scope` ≥ 1, el valor de
   Ubuntu; `instalar.sh` lo pone si estuviera en 0).

**Qué cambia para el fundador:** nada en la configuración
(`/etc/almacen/archivos-respaldo.env` y `ARCHIVOS=externo` siguen igual). Si
un paso cambia el copiador (`src/platform/files/storage-copy*`, el almacén
S3 o el esquema que lee), después de desplegarlo hay que correr
`sudo /usr/local/lib/almacen/sellar-copiador` y comparar su `sha256` con el
del registro de «Desplegar» de ese commit. Las migraciones solo agregan, así
que un copiador sellado de una versión anterior sigue leyendo la base nueva.

5. `desplegar` avisa, sin fallar nunca, cuando el `sha256` del copiador de
   la versión nueva no es el sellado (`copiador/origen`): el copiador cambia
   con cualquier cambio del código que importa, así que el aviso es un
   recordatorio para revisar si hace falta sellar, no una alarma.
6. `esbuild` queda declarado en `devDependencies` con la misma versión exacta
   que ya traía `tsx` (0.28.2): el lockfile solo agrega esa línea.

## Riesgo que queda

- Quien ya ejecuta código como `almacen` **en el momento de sellar** puede
  dejar su propio copiador en la versión activa. Se reduce de «en cada
  respaldo» a «solo cuando el fundador sella», y el `sha256` impreso permite
  compararlo con el que armó GitHub. Para cerrarlo del todo haría falta que
  root reciba el copiador por un canal que `almacen` no toca (otra llave de
  CI con un comando forzado de root); no se hizo porque cambia la
  configuración del despliegue.
- El Bucket Lock o la retención del bucket de respaldo siguen siendo
  obligatorios con `ARCHIVOS=externo` (ADR 0070).
- El workflow «Despliegue de prueba» corre en Ubuntu 24.04 y el servidor es
  Ubuntu 26.04, cuyas herramientas básicas (coreutils en Rust) podrían
  portarse distinto con `env -C`, `stat -c`, `readlink -e`, `install -d -o
  -g -m` o `head -c`. Antes de usar `ARCHIVOS=externo` hay que comprobar en
  el servidor `sudo /usr/local/lib/almacen/sellar-copiador` y
  `sudo /usr/local/lib/almacen/copiar-archivos --recount`.

## Decisiones que el fundador puede cambiar

- Que una importación pertenezca al almacén de quien la sube (alternativa:
  elegir el almacén al subir).
- Que las importaciones viejas sin pedidos solo las vea quien no tiene
  límite.
- «otra ubicación» en lugar de quitar el renglón.
- Sellar a mano (alternativa: un canal de root propio desde GitHub).

## Pruebas

- `tests/inventory/scope.int.test.ts`: «imports of outbound orders
  (WMS-100)» y «places outside the zone in production and Calidad
  (WMS-100)».
- Workflow «Despliegue de prueba», paso «Copiador de archivos sellado
  (WMS-100)»: dueño y permisos, que `almacen` no pueda escribir ni
  reemplazar el copiador, que alterar la versión activa no cambie lo sellado,
  que corra con root y no sin él, y que un enlace a `/etc/shadow` no se
  selle.
