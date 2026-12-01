# Manual de Gerencia

Gerencia es para quien dirige: **consulta y exporta todo lo operativo** (incluidos costos, equipo y bitácora) y **no cambia nada**. No opera el piso, no cambia la configuración y no ve el cobro. Antes lee [lo común](comun.md).

## Cómo entras
Correo y contraseña. Los dos pasos son opcionales (pero recomendables). Gerencia no entra con PIN salvo que la empresa elija «Todos los que no usan verificación en dos pasos».

## Lo que ves en el menú
Inicio, Tareas, Recepción, Pedidos, Producción (si está contratada), Inventario, Movimientos, Conteos, Incidencias, Compras y Configuración (solo lo que puedes leer).

## Tus tareas del día
1. **Inicio:** revisa **Lo que se hizo hoy** (entradas, salidas, recepciones, tareas terminadas, pedidos surtidos y despachados, y **Quién hizo qué hoy**), **Existencias bajas** y **Últimos movimientos**. Cada número abre su lista. En **Lo que se hizo hoy**, **Trabajo abierto por persona** dice cuántas tareas sin terminar tiene cada quien en tu almacén y cuántas con problema; toca una persona para ver sus tareas en **Tareas › Abiertas** (**Ver todas las abiertas** quita el filtro).
2. **Inventario:** busca productos, abre su ficha y consulta existencias, lotes y series. Con tu rol ves **Tu inventario vale <importe> a costo** y los costos de los productos.
3. **Movimientos:** historial con filtros por producto, fechas, tipo y persona. Para rastrear algo, **Inventario › Rastrear lote, serie o pedido**.
4. **Compras:** órdenes, proveedores, **Qué pedir**, **Reportes** (pendientes por recibir y compras por proveedor, con importes) y solicitudes.
5. **Conteos › Exactitud** (pantalla «Exactitud de inventario»): qué tan bien coincide lo contado con el sistema, por semana o mes, con el valor de las diferencias.
6. **Inventario › Sugerencias de reubicación** (pantalla «Sugerencias de reubicación»): lo que conviene mover en tu almacén y en tus zonas, con una línea de por qué: **Acercar a surtido** (lo que sale seguido y no tiene lugar de surtido), **Sacar de surtido** (lo que no se ha movido y ocupa un lugar de surtido) y **Juntar** (el mismo producto y lote repartido en varias ubicaciones de almacenaje). Solo puedes verlas; las tareas las crea Almacén o Supervisión.
7. **Inventario › Indicadores** (pantalla «Indicadores»; también el enlace **Indicadores** junto a **Lo que se hizo hoy** en Inicio): de un periodo (**7 días**, **30 días**, **90 días**, **Este mes**, **Mes anterior**, o fechas en **Más filtros**), pedidos completos y a tiempo, tiempo de surtido, **De recibir a acomodar**, exactitud, **Productos de mayor movimiento** con su rotación y días de inventario, **Sin movimiento**, **Rendimiento por persona** y **Rendimiento por zona**. Toca un producto o una persona para ver solo lo suyo (**Quitar** lo deshace). Con varios almacenes, eliges cuál en **Más filtros**. Desde una terminal con PIN no ves **Rendimiento por persona**. Con tu rol ves el valor a costo de lo que salió y de lo que no se mueve. Arriba, **Comparado con el periodo anterior** pone cada cifra principal junto a la del periodo anterior y su cambio. Si alcanzas más de un almacén, **Comparar almacenes** los pone lado a lado (**Ver un almacén** regresa); quien ve toda la empresa tiene además la fila **Toda la empresa**. Al pie, **Descargar en Excel** o **Descargar en CSV** baja lo que estás viendo (no desde una terminal con PIN).
8. **Planes de inspección y defectos** (si Calidad está contratada): el bloque **Inspección** de la ficha del producto y **Configuración › Defectos**.
9. **Configuración:** puedes leer **Equipo** (personas y sus sesiones), **Terminales compartidas**, **Bitácora** y **Mi plan** (vigencia y cupos).

## Indicadores de producción y calidad
Si la empresa tiene Producción: **Producción › Indicadores** (pantalla «Indicadores de producción», enlace **Indicadores** bajo el título de Producción): de un periodo (**7 días**, **30 días**, **90 días**, **Este mes**, **Mes anterior**, o fechas en **Más filtros**) y de tu almacén (con varios, eliges cuál en **Más filtros**): órdenes cerradas **Completas**, **A tiempo** (contra su día de entrega) y **Completas y a tiempo**, **De liberar a cerrar**, **De liberar al primer reporte** y **Canceladas**; **Lo producido** por producto (buenas, malas y **Rendimiento**), **Merma de material**, **Material contra receta** (de las órdenes cerradas: lo que pide la receta para las buenas contra lo que se usó) y **Por área**. Arriba, **Comparado con el periodo anterior**. Solo cuentan las áreas que alcanzas. Con tu rol ves el valor de lo producido, su costo por unidad y el valor de la merma.

Si además tiene Calidad: **Calidad › Indicadores de calidad** (enlace **Indicadores de calidad** en **Verificaciones** y bajo el título de Producción): de un periodo y de tu almacén, **Aprobadas a la primera** (verificaciones decididas sin rechazos ni faltantes), **Con defectos**, **Abiertas ahora**, **De iniciar a decidir** y **De reportar a decidir**; **Por origen**, **Por producto** (esperado, aprobado y no aprobado) y **Por defecto**. Arriba, **Comparado con el periodo anterior**. Solo cuentan los lugares que alcanzas.

## Automatizaciones

En **Configuración › Automatizaciones** ves las reglas de la empresa («Cuando pasa algo…, entonces…») y el historial de cada una: qué pasó y qué hizo, o por qué no (si hay muchísimo por revisar, dice «No se terminó de revisar» o «No se alcanzó a revisar» y la siguiente revisión sigue donde se quedó). No las creas ni las cambias; eso lo hacen el titular y Administración. Si estás limitado a almacenes o zonas, no las ves.

## Descargar información
Donde hay un enlace **Descargar en Excel** o **Descargar PDF** (inventario, movimientos, embarques, traslados, órdenes de compra y reportes de compras), lo puedes usar.

## Lo que no puedes hacer (y a quién pedirlo)
- Registrar entradas, salidas, ajustes, conteos o tareas: pídelo al [Supervisor de almacén](rol-supervisor-almacen.md) o a [Almacén](rol-almacen.md).
- Crear o confirmar órdenes de compra: [Comprador](rol-comprador.md).
- Invitar o cambiar roles, o cambiar la configuración: [Administrador](rol-administrador.md).
- Contratar o ver el cobro: [titular](rol-titular.md).

## Si ves algo raro
**Reportar un problema** ([común](comun.md), sección 8) no está en tu rol; avisa a quien administra o a supervisión. (Gerencia lee incidencias.)

Vigente al 2026-12-01 (indicadores de producción y calidad: WMS-33; indicadores: WMS-32; tableros: WMS-34; sugerencias de reubicación: WMS-65; automatizaciones: WMS-64)
