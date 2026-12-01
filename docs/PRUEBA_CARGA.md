# Prueba de carga (PIL-06)

Fecha: 2026-10-26. Criterio: p95 < 500 ms en las lecturas comunes con 20
usuarios, con 100, 1,000 y 10,000 productos, y el entorno documentado.

**Resultado: cumple.** Con 20 personas trabajando a la vez (pausas de 1 a 4 s
entre clics, como en un mostrador), el peor p95 fue 207 ms: cambiar de página
en un catálogo de 10,000 productos.

## Cómo se repite

```bash
npm run build
DATABASE_NAME=almacen_test BETTER_AUTH_URL=http://localhost:3100 \
  MAIL_DRIVER=memory FILE_STORAGE_DIR=<tmp> npx next start -p 3100
npm run load:test
```

`scripts/load-test.mts` crea en `almacen_test` tres empresas (100, 1,000 y
10,000 productos) con sus existencias iniciales, entradas y salidas hechas con
los servicios reales (los saldos cuadran con el historial), entra con el
formulario real como una persona de Almacén y lee siete pantallas al azar.
Variables: `LOAD_USERS` (20), `LOAD_REQUESTS` (40 por persona),
`LOAD_SIZES`, `LOAD_MODES` (`solo,real,stress`) y `LOAD_REUSE=1` para usar las
empresas de una corrida anterior. Termina con código 1 si algo pasa de la meta
en `solo` o `real`, o si alguna respuesta no es 200.

## Entorno

- 4 núcleos, 16 GB de memoria; MySQL 9.4 en la misma máquina.
- La app compilada (`next start`, un solo proceso de Node 24) y el generador de
  carga en la misma máquina, así que los números son conservadores.
- Datos: por empresa, todos sus productos con saldo inicial, una entrada por
  cada 5 y una salida por cada 10 (10,000 productos ≈ 13,000 movimientos).

## Resultados (p95 en ms)

| Pantalla | 100 · real | 1,000 · real | 10,000 · real | 10,000 · una persona |
| --- | ---: | ---: | ---: | ---: |
| Inicio | 105 | 127 | 74 | 39 |
| Inventario | 110 | 136 | 159 | 90 |
| Inventario, otra página | 136 | 146 | 207 | 213 |
| Inventario, búsqueda | 110 | 116 | 181 | 133 |
| Ficha de producto | 126 | 159 | 99 | 46 |
| Movimientos | 121 | 124 | 105 | 69 |
| Movimientos de un producto | 112 | 109 | 82 | 58 |

Ninguna respuesta con error en ninguna corrida.

### Con Ventas (2026-11-01)

Las empresas de prueba tienen además Ventas: precio en uno de cada diez productos (hasta 300), una caja abierta y una venta cobrada por cada uno de esos productos; quien lee es Almacén y Cajero. Con 20 personas con pausas (p95 en ms):

| Pantalla | 100 · real | 1,000 · real | 10,000 · real |
| --- | ---: | ---: | ---: |
| Inventario, otra página | 218 | 156 | 312 |
| Ventas (mostrador) | 117 | 140 | 160 |
| Historial de ventas | 120 | 161 | 152 |
| Venta | 170 | 121 | 207 |
| Caja | 124 | 123 | 94 |
| Cotizaciones | 114 | 120 | 102 |
| Cuentas por cobrar | 154 | 100 | 108 |

Todas las pantallas quedaron por debajo de 500 ms en p95 y sin respuestas con error.

### Indicadores, Inicio e Inventario (WMS-91, 2026-12-01)

WMS-32 y WMS-34 dejaron Indicadores e Inicio sobre la meta con 10,000
productos. WMS-91 (ADR 0105) los bajó sin cambiar resultados. Mismo equipo
(4 núcleos, 16 GB), mismos datos (todo el historial dentro del periodo, el
peor caso para los indicadores) y estadísticas de la base al día; el script
mide ahora también Tareas, Pedidos, Conteos, «Sin acomodar» y
Reubicaciones. p95 en ms con 10,000 productos:

| Pantalla | Antes · solo | Después · solo | Antes · real | Después · real |
| --- | ---: | ---: | ---: | ---: |
| Inicio | 501 | 295 | 938 | 356 |
| Inventario | 289 | 162 | 698 | 312 |
| Inventario, página | 310 | 201 | 956 | 326 |
| Inventario, búsqueda | 338 | 167 | 887 | 402 |
| Indicadores | 739 | 257 | 964 | 356 |
| Indicadores, 90 días | 869 | 229 | 1,225 | 349 |
| Indicadores por almacén | 776 | 258 | 1,054 | 432 |

«Después · real» es una corrida con 100 lecturas por persona (≈90 por
pantalla): con 40 (≈35 por pantalla) el p95 es ruidoso y, según la corrida,
todo quedó bajo 500 ms o cuatro pantallas quedaron entre 503 y 642 ms; para la
meta cuenta la de 100 lecturas. Las
demás pantallas quedaron bajo 450 ms en todas las corridas; la tabla
completa está en el ADR 0105. Con 100 y 1,000 productos, todo bajo 340 ms
de p95 con 20 personas.

**Con 2 núcleos para Node y MySQL juntos** (simulación del servidor real con
`taskset` y `docker update --cpuset-cpus`) una persona queda bajo 320 ms,
pero 20 a la vez no llegan a la meta: Indicadores, Inicio, Inventario y la
ficha del lote quedan entre 500 y 1,000 ms. Es CPU (≈150 ms por lectura
entre MySQL y Node); un pool de conexiones mayor no ayuda. Lo siguiente es
memorizar por petición las lecturas repetidas de permisos y alcance (paso
propio con revisión de seguridad), una instancia con más núcleos o MySQL
aparte; ver el ADR 0105.

## Esfuerzo (20 personas sin pausa)

Sin pausas, un proceso de Node atiende de 22 a 30 lecturas por segundo y el
p95 sube a 0.7–1.4 s: es la cola de un solo núcleo, no el tamaño del
catálogo (con 100 productos ya pasa lo mismo). Una persona en mostrador hace
una lectura cada pocos segundos, así que 20 personas son unas 7 lecturas por
segundo, lejos de ese tope.

**Si un día hay más tráfico:** correr dos o más procesos de `next start` (uno
por núcleo) detrás de Caddy multiplica ese tope; es un cambio en `deploy/`, no
en la app. Antes de eso conviene medir en el servidor real: la EC2 puede tener
menos núcleos que esta máquina.

## Lo que esto habilita

El plan pedía no publicar los niveles de 3,000 y 10,000 productos hasta probar
su rendimiento: con 10,000 productos las pantallas comunes quedan por debajo de
la meta. Falta confirmarlo una vez en el servidor de producción.

## Prueba en el servidor

Para probar la aplicación ya desplegada con personas reales a la vez (pedido
del fundador, 2026-12-01; ADR 0103). Hace falta una cuenta de personal de
plataforma con el rol ADMIN.

1. En el servidor, crear la empresa de prueba y sus cuentas:

   ```bash
   almacen stress:company crear <correo de personal ADMIN> 10
   ```

   Imprime una sola vez el id de la empresa, los correos
   (`carga.<n>.<marca>@carga.invalid`), el rol de cada uno y la contraseña
   compartida. La empresa se llama «Prueba de carga AAAA-MM-DD», es una
   empresa de demostración (datos ficticios que carga el worker en un par de
   minutos, sin pagos, sin correos a proveedores, sin API ni webhooks, y en
   solo lectura a los 14 días) y su cupo de usuarios se amplía a las cuentas
   más la titular. Los correos `.invalid` no salen del servidor.
2. Con esas cuentas, cada agente entra a la URL del servidor, acepta los
   términos la primera vez y trabaja como su rol.
3. Al terminar, cerrar el acceso:

   ```bash
   almacen stress:company desactivar <id de empresa> <correo de personal ADMIN>
   ```

   Desactiva las cuentas de prueba, les pone una contraseña nueva que no se
   imprime y cierra sus sesiones; no borra nada. Lo
   que hicieron (movimientos, tareas, bitácora) se queda en la empresa de
   prueba.

### Agentes en el navegador (pendiente)

Quedó para otra ocasión (fundador, 2026-12-01). Lo que falta, para quien lo
haga:

- Con las credenciales que imprime `crear` y la versión con este comando ya
  desplegada, unos 10 agentes, uno por cuenta, usan Playwright (Chromium) contra
  la URL del servidor.
- Cada uno entra con su cuenta (acepta términos la primera vez) y trabaja como su
  rol, con pausas de 1 a 4 s entre acciones: Inicio, Inventario, buscar, fichas,
  tareas, pedidos, recepción, conteos, y las operaciones que su rol permite dentro
  de la empresa de prueba (entradas, salidas, reubicar, tomar y entregar tareas,
  crear pedidos, capturar conteos, recibir órdenes). Nunca cambian configuración,
  equipo ni nada de otra empresa.
- Por acción se mide tiempo de respuesta, código y errores visibles; captura de
  pantalla solo cuando algo falla.
- Rampa: 1 agente 5 minutos, luego 5, luego 10.
- Límites de seguridad: 30 minutos en total como máximo; se detiene todo si los
  errores pasan de 2 %, si el p95 pasa de 5 s durante 2 minutos o si
  `/api/salud` deja de responder 200 (se revisa cada minuto).
- Todos los agentes salen de la misma IP: el límite de intentos fallidos de
  inicio de sesión por IP es de 20 en 15 minutos, así que una contraseña mal
  escrita repetida puede bloquear a los demás.
- Reporte en español con p50, p95 y p99 por pantalla y por acción, errores con su
  paso exacto, cuellos de botella, qué datos quedaron en la empresa de prueba y
  recomendaciones; se agrega aquí. Al terminar, `desactivar`.
