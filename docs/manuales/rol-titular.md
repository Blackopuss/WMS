# Manual del titular

El titular es la persona que creó la empresa. No es un rol que se asigne: es una condición de la empresa (solo hay uno). Puede hacer todo lo del [Administrador](rol-administrador.md) y, además, lo que solo le toca a él. Antes lee [lo común](comun.md).

## Cómo entras
Con correo y contraseña, y **verificación en dos pasos obligatoria** (el sistema te la pide al crear la empresa). Guarda tus códigos de recuperación. El titular **nunca** entra con PIN.

## Lo que ves en el menú
Todo lo que tengan contratado tu plan y tus módulos: Inicio, Tareas, Recepción, Pedidos, Producción (si está contratada), Inventario, Movimientos, Conteos, Incidencias, Compras y Configuración.

## Lo que solo hace el titular
- **Ver y entender tu plan:** **Configuración › Mi plan** muestra la vigencia, los cupos (**Productos activos**, **Usuarios** y **Archivos**) y los módulos. No hay botón de contratar ni cobro en línea: para contratar o renovar, escribe al correo de contacto que aparece ahí; el personal de la plataforma lo activa cuando se confirma el pago.
- **Permitir que soporte vea tu empresa:** en **Configuración › Soporte** toca **Permitir acceso** (24 horas, solo lectura, queda en la bitácora) y **Quitar acceso** cuando termines.
- **Contratar y cancelar:** hoy no hay pantalla en la app para hacerlo (todavía no disponible en la app); se pide por el correo de contacto de **Mi plan**.
- **Transferir la empresa a otra persona del equipo:** en **Configuración › Titularidad de la empresa** eliges a la persona (debe estar activa en tu equipo), marcas los roles que conservarás tú (viene marcado **Consulta**), escribes tu contraseña y el código de tu app de dos pasos (o un código de recuperación) y tocas **Ofrecer la empresa**. Nada cambia hasta que la persona acepta; la oferta vale 7 días y puedes quitarla con **Cancelar la oferta**. La persona necesita tener activa la verificación en dos pasos para aceptar. Al aceptar, ella pasa a ser titular, tú te quedas solo con los roles que elegiste, se cierra el acceso de soporte si estaba abierto y los dos reciben un correo y un aviso. Si tu equipo no tiene a nadie más, primero invita a la persona desde **Equipo**. No se hace desde una terminal con PIN.
- Al activarse un aviso de renovación (los últimos 15 días del plan), te aparece en Inicio y en **Mi plan**. Si el plan vence, todo queda en **solo lectura** hasta renovar.

## Primeros pasos con una empresa nueva
Mientras tu empresa no registre su primer movimiento, **Inicio** muestra **Configura tu empresa** con el paso que sigue. La lista completa está en **Configuración › Configuración inicial**, en este orden:
1. **Revisa tu almacén:** nombre y código del almacén principal; agrega otros almacenes o sucursales (**Revisar almacenes**).
2. **Crea tus ubicaciones:** zonas, pasillos y estantes (**Crear ubicaciones**, **Cambiar niveles**).
3. **Invita a tu equipo:** cada persona con su rol (**Invitar personas**).
4. **Elige cómo trabaja tu almacén:** cinco ajustes del recorrido diario (surtido por pedido u olas, de dónde se surte primero, acomodo, tarimas y empaque) con su opción usual marcada; **Ver todos los ajustes** abre **Configuración › Operación**.
5. **Trae tus productos:** **Subir Excel** o **Agregar uno a mano**.
6. **Di cuánto tienes:** **Capturar existencias** (o el mismo Excel con existencias).
7. **Registra tu primer movimiento:** **Registrar entrada** o **Registrar salida**.

Cada paso se puede saltar con **Saltar este paso**; nada es obligatorio para empezar a trabajar con la ubicación «General». El avance se calcula con lo que ya existe: un paso que no hiciste y que quedó antes de uno hecho aparece como **(saltado)** y lo puedes hacer después desde la misma pantalla.

## Sugerencias de reubicación
**Inventario › Sugerencias de reubicación** (pantalla «Sugerencias de reubicación»): lo que conviene mover en tu almacén y en tus zonas, con una línea de por qué: **Acercar a surtido** (lo que sale seguido y no tiene lugar de surtido), **Sacar de surtido** (lo que no se ha movido y ocupa un lugar de surtido) y **Juntar** (el mismo producto y lote repartido en varias ubicaciones de almacenaje). **Crear tarea** hace una tarea de traslado normal con lo que el sistema decide en ese momento; **Ver la tarea** la abre. Lo que ya tiene una tarea en camino no se vuelve a sugerir. Qué se sugiere se ajusta en Configuración › Operación, en «Sugerencias de reubicación».

## Indicadores del almacén
Los indicadores son parte del módulo **Analítica** (MOD-C1): sin él no aparecen, y con su derecho vencido cada pantalla dice «El derecho de Analítica venció» hasta renovarlo. **Rendimiento por zona**, **De recibir a acomodar** y **Comparar almacenes** necesitan además **Almacén avanzado**.

**Inventario › Indicadores** (pantalla «Indicadores»; también el enlace **Indicadores** junto a **Lo que se hizo hoy** en Inicio): de un periodo (**7 días**, **30 días**, **90 días**, **Este mes**, **Mes anterior**, o fechas en **Más filtros**), pedidos completos y a tiempo, tiempo de surtido, **De recibir a acomodar**, exactitud, **Productos de mayor movimiento** con su rotación y días de inventario, **Sin movimiento**, **Rendimiento por persona** y **Rendimiento por zona**. Toca un producto o una persona para ver solo lo suyo (**Quitar** lo deshace). Con varios almacenes, eliges cuál en **Más filtros**. Desde una terminal con PIN no ves **Rendimiento por persona**. Con costos ves además el valor de lo que salió y de lo que no se mueve. Arriba, **Comparado con el periodo anterior** pone cada cifra principal junto a la del periodo anterior y su cambio. Si alcanzas más de un almacén, **Comparar almacenes** los pone lado a lado (**Ver un almacén** regresa); quien ve toda la empresa tiene además la fila **Toda la empresa**. Al pie, **Descargar en Excel** o **Descargar en CSV** baja lo que estás viendo (no desde una terminal con PIN). En **Lo que se hizo hoy**, **Trabajo abierto por persona** dice cuántas tareas sin terminar tiene cada quien en tu almacén y cuántas con problema; toca una persona para ver sus tareas en **Tareas › Abiertas** (**Ver todas las abiertas** quita el filtro).

## Indicadores de producción y calidad
Si la empresa tiene Producción: **Producción › Indicadores de producción** (enlace **Indicadores de producción** bajo el título de Producción): de un periodo (**7 días**, **30 días**, **90 días**, **Este mes**, **Mes anterior**, o fechas en **Más filtros**) y de tu almacén (con varios, eliges cuál en **Más filtros**): órdenes cerradas **Completas**, **A tiempo** (contra su día de entrega) y **Completas y a tiempo**, **De liberar a cerrar**, **De liberar al primer reporte** y **Canceladas**; **Lo producido** por producto (buenas, malas y **Rendimiento**), **Merma de material**, **Material contra receta** (de las órdenes cerradas: lo que pide la receta para las buenas contra lo que se usó) y **Por área**. Arriba, **Comparado con el periodo anterior**. Solo cuentan las áreas que alcanzas. Con costos ves además el valor de lo producido, su costo por unidad y el valor de la merma.

Si además tiene Calidad: **Calidad › Indicadores de calidad** (enlace **Indicadores de calidad** en **Verificaciones** y bajo el título de Producción): de un periodo y de tu almacén, **Aprobadas a la primera** (verificaciones decididas sin rechazos ni faltantes), **Con defectos**, **Abiertas ahora**, **De iniciar a decidir** y **De reportar a decidir**; **Por origen**, **Por producto** (esperado, aprobado y no aprobado) y **Por defecto**. Arriba, **Comparado con el periodo anterior**. Solo cuentan los lugares que alcanzas.

## Automatizaciones

En **Configuración › Automatizaciones** creas reglas que se leen como una frase: «**Cuando** un lote está por caducar, **en** un almacén, **si** ya caducó, **entonces** bloquear el lote y avisar a Supervisor de almacén». Botón **Crear automatización**: eliges qué la activa (existencias que cambian de estado, existencias corregidas, mercancía que llega o se rechaza, un producto en o bajo su mínimo, un lote por caducar, una tarea sin tomar, un pedido que no salió en su día), en qué almacén, las condiciones y de una a tres acciones (**Avisar**, **Abrir una incidencia**, **Abrir un conteo de la ubicación** y, solo con lotes por caducar, **Bloquear el lote**). Avisar, abrir una incidencia y abrir un conteo se hacen una vez por lote, tarea o pedido; **Bloquear el lote** se repite cada hora mientras el lote siga por caducar y le quede algo libre (lo apartado para un pedido nunca se bloquea). La regla actúa a tu nombre y con tus permisos: si dejas de poder hacer lo que pide, se apaga sola y avisa. En su ficha ves el historial (qué pasó y qué hizo, o por qué no; si hay muchísimo por revisar, dice «No se terminó de revisar» o «No se alcanzó a revisar» y la siguiente revisión sigue donde se quedó), **Editar automatización**, **Apagar** o **Encender** y **Archivar**. Hasta 20 por empresa. Solo la ve quien no está limitado a almacenes o zonas.

## Lo que no puedes hacer (y a quién pedirlo)
- Cambiar precios o activar módulos tú mismo: lo hace el personal de la plataforma.
- Modificar o borrar movimientos o la bitácora: nadie puede; las correcciones se hacen con un nuevo movimiento (reversa o ajuste).

## Si tienes un problema
**Reportar un problema** (ver [común](comun.md), sección 8) es para problemas del almacén. Para ayuda con el sistema, abre un ticket: en **Configuración › Tickets de soporte** toca **Nuevo ticket**, escribe el **Asunto**, elige **¿De qué se trata?** y **¿Qué tan urgente es?**, cuéntanos qué pasa en **Cuéntanos qué pasa** y, si ayuda, agrega hasta 3 **Imágenes**; toca **Enviar ticket**. El ticket queda como **TK-0001** (el número sigue por empresa) y la respuesta del equipo de soporte llega a la campana (**Respuestas de soporte**). En el ticket contestas con **Enviar respuesta**, lo cierras con **Cerrar ticket** y, si quedó **Resuelto** pero el problema sigue, lo reabres con **Reabrir ticket**. Las imágenes quedan **En revisión de seguridad: todavía no se puede descargar**. Solo el titular y la Administración ven los tickets; si hace falta que soporte mire tu empresa, da acceso como se describe arriba.

Vigente al 2026-12-07 (Analítica y Almacén avanzado como módulos aparte: MOD-C1; tickets de soporte: WMS-107; configuración inicial: WMS-43; indicadores: WMS-32; reactivar un almacén: WMS-85; tableros: WMS-34; sugerencias de reubicación: WMS-65; titularidad: WMS-90; automatizaciones: WMS-64; indicadores de producción y calidad: WMS-33)
