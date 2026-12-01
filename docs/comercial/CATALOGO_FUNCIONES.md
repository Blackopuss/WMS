# Catálogo de funciones de WARESYS

Fecha: 2026-12-01. Describe **lo que ya existe** en el sistema, en palabras de cliente, para que pueda elegir qué contratar. Lo que todavía no existe está en `REQUERIMIENTOS_MANUFACTURA.md`.

También es la base para una **cotización en línea** (sección 4): cada fila es una opción con su costo, y el precio final es la suma.

Columnas:

- **Paquete:** propuesta de en qué paquete viene incluida (B = Básico, I = Intermedio, A = Avanzado). La decide el fundador.
- **Se enciende:** si es un ajuste que cada empresa prende o apaga (✔) o si viene siempre.
- **Horas impl.:** horas extra de implementación si el cliente la usa (configurar, cargar datos, capacitar). *Supuesto*.
- **Mensual:** recargo mensual si se vende como opción suelta. **Por definir** con los costos de `MODELO_DE_COBRO.md`.

## 1. Plataforma (viene con cualquier paquete)

| Función | Qué hace | Paquete | Se enciende | Horas impl. | Mensual |
| --- | --- | --- | --- | --- | --- |
| Cuentas y acceso seguro | Inicio de sesión, verificación en dos pasos, recuperación de contraseña, aviso de accesos sospechosos | B | | 1 | Incluido |
| Equipo, roles y permisos | El titular y 11 roles (administración, almacén, supervisor, almacenista, montacarguista, comprador, consulta, gerencia, operario y encargado de producción, inspector de calidad); cada persona ve solo lo que le toca | B | | 2 | Incluido |
| Alcance por almacén y zona | Limitar a una persona a ciertos almacenes o zonas | I | | 2 | |
| Varios almacenes | Más de un almacén por empresa, cada uno con sus ubicaciones | I | | 4 por almacén | Por almacén |
| Ubicaciones por niveles | Zona, pasillo, estante, nivel…; con capacidad (piezas, peso, volumen) y restricciones | B | | 4 | Incluido |
| Terminales compartidas con PIN | Un teléfono o tableta del piso para varias personas, cada una entra con su PIN | I | ✔ | 2 | |
| Aplicación instalable y escaneo | Se instala en el teléfono; escanea con lector USB o con la cámara en Android | B | | 1 | Incluido |
| Avisos | Campana con avisos en la app y, si la persona quiere, por correo | B | | 1 | Incluido |
| Resumen diario por correo | Lo que está por caducar y lo que está bajo el mínimo | I | ✔ | 1 | |
| Aprobaciones | Que ciertas operaciones (ajustes, desechos, compras, pérdidas) esperen la autorización de alguien | I | ✔ | 3 | |
| Motor de procesos | Etapas propias de la empresa sobre embarques y producción, con candado entre etapas, relevo entre áreas y foto por paso | A | ✔ | 8 | |
| Automatizaciones | Reglas «cuando pase X, haz Y» (avisar, abrir incidencia, abrir conteo, bloquear lote por caducar) | A | ✔ | 4 | |
| Campos personalizados | Datos propios en productos, ubicaciones y proveedores | I | ✔ | 2 | |
| Fotos de evidencia | Fotos en incidencias, tareas, recepciones, producción y calidad, sin ubicación GPS | B | ✔ | 1 | Incluido |
| Búsqueda global | Buscar cualquier producto, documento, lote, serie o ubicación desde un solo lugar | B | | 0 | Incluido |
| Bitácora | Quién hizo qué y cuándo, sin poder borrarse | B | | 0 | Incluido |
| API y webhooks | Conectar otros sistemas: leer existencias y pedidos, crear pedidos, recibir avisos de hechos | A | ✔ | 8 | |
| Asistente de configuración inicial | Guía paso a paso para dejar lista la empresa | B | | 0 | Incluido |
| Respaldos y almacenamiento externo | Respaldo cifrado y verificado; archivos en almacenamiento externo (R2) | B | | 2 | Incluido |

## 2. Inventario (base obligatoria)

| Función | Qué hace | Paquete | Se enciende | Horas impl. | Mensual |
| --- | --- | --- | --- | --- | --- |
| Catálogo de productos | Productos con clave, código de barras, unidad, presentaciones (caja de 12…), categorías y marcas | B | | 4 | Incluido |
| Importar y exportar | Cargar productos y existencias desde Excel; exportar catálogo, existencias y movimientos | B | | 4 | Incluido |
| Existencias por ubicación | Cuánto hay, dónde y en qué estado (disponible, en inspección, dañado, en restauración…) | B | | 0 | Incluido |
| Entradas, salidas y reubicaciones | Registrar lo que entra, sale (uno o varios productos) o cambia de lugar | B | | 2 | Incluido |
| Ajustes y reversas | Corregir existencias con motivo; corregir un movimiento con su reversa | B | | 1 | Incluido |
| Lotes y caducidad | Control por lote; lo que caduca antes sale antes; lista «por caducar» | B | ✔ | 2 | Incluido |
| Números de serie | Control pieza por pieza y rastreo de cada serie | I | ✔ | 3 | |
| Rastreo | Seguir un lote, serie o documento de principio a fin | I | | 1 | |
| Reservas | Apartar mercancía para un pedido u orden | B | | 0 | Incluido |
| Mínimos y existencias bajas | Aviso cuando algo baja del mínimo | B | | 2 | Incluido |
| Conteos | Contar y aplicar diferencias | B | | 2 | Incluido |
| Conteos cíclicos | Programas que generan conteos diarios por zona o clase ABC; exactitud del inventario | I | ✔ | 4 | |
| Pedidos de salida | Pedido con líneas, prioridad y día de salida; importar pedidos desde Excel | B | | 2 | Incluido |
| Surtido con tareas | El pedido genera tareas de surtido hacia la zona de preparación | B | | 2 | Incluido |
| Embarques | Agrupar pedidos, confirmar la salida, hoja de embarque en PDF | B | | 2 | Incluido |
| Devoluciones de clientes | Recibir lo que regresa, inspeccionarlo y decidir (disponible, dañado, rechazado, restauración) | I | | 2 | |
| Estado «En restauración» | Lo que se repara o reacondiciona, sin quedar disponible | I | | 1 | |
| Traslados entre almacenes | Enviar, recibir y seguir lo que va en camino | I | | 2 | |
| Tareas del almacén | Mis tareas, disponibles, asignar, con foto al entregar | B | | 2 | Incluido |
| Incidencias | Reportar un problema con fotos y darle seguimiento | B | | 1 | Incluido |
| Equipos del almacén | Montacargas y equipos, mantenimiento, fuera de servicio, tareas que piden un equipo | I | | 3 | |
| Etiquetas | Etiquetas con código de barras y QR de productos, ubicaciones, lotes, series, tarimas, pedidos | B | | 2 | Incluido |
| Desechar | Dar de baja lo dañado o rechazado, con motivo y autorización opcional | B | | 1 | Incluido |
| Resumen del día | Lo que se hizo hoy y trabajo abierto por persona | B | | 0 | Incluido |

## 3. Almacén avanzado (hoy dentro de Inventario, apagado por omisión)

| Función | Qué hace | Paquete | Se enciende | Horas impl. | Mensual |
| --- | --- | --- | --- | --- | --- |
| Acomodo por tareas | Lo que llega genera una tarea con el lugar recomendado para guardarlo | I | ✔ | 4 | |
| Tarimas y contenedores | Armar, mover y desarmar tarimas como una sola cosa | I | ✔ | 3 | |
| Verificación y empaque | Escanear para empacar en bultos y verificar el pedido | I | ✔ | 3 | |
| Surtido por olas | Juntar varios pedidos y surtirlos en un solo recorrido | A | ✔ | 4 | |
| Cross-docking | Lo que llega se manda directo a pedidos que lo esperan | A | ✔ | 3 | |
| Reposición de surtido | Rellenar solas las ubicaciones de surtido desde almacenaje | A | ✔ | 4 | |
| Capacidad estricta | Impedir guardar más de lo que cabe | I | ✔ | 2 | |
| Sugerencias de reubicación | Qué conviene acercar, sacar o juntar | A | | 1 | |

## 4. Compras

| Función | Qué hace | Paquete | Se enciende | Horas impl. | Mensual |
| --- | --- | --- | --- | --- | --- |
| Proveedores | Alta con RFC, aviso de duplicados, productos por proveedor y último costo | I | | 3 | Módulo |
| Solicitudes de compra | Almacén pide, Compras atiende, con autorización opcional | I | | 2 | Módulo |
| Órdenes de compra | Borrador, envío al proveedor por correo con PDF, cierre con faltante | I | | 2 | Módulo |
| Recepción | Recibir parcial, por lote, en tarima, con dañado y rechazo con nota y foto | I | | 3 | Módulo |
| Inspección al recibir | Lo que llega de ciertos productos entra «en inspección» | I | ✔ | 1 | Módulo |
| Devolución al proveedor | Regresar lo recibido | I | | 1 | Módulo |
| Sugerencias de compra | Qué pedir y a quién según mínimos y lo que viene en camino | I | | 2 | Módulo |
| Comparar proveedores | Costo, días de entrega y cumplimiento | I | | 0 | Módulo |
| Reportes de compras | Pendientes por recibir y compras por proveedor | I | | 0 | Módulo |

## 5. Producción

| Función | Qué hace | Paquete | Se enciende | Horas impl. | Mensual |
| --- | --- | --- | --- | --- | --- |
| Recetas | Materiales y lo que sale, con versiones; hasta 100 materiales por receta | A | | 8+ | Módulo |
| Órdenes de producción | Crear, liberar (aparta materiales), asignar personas, cancelar | A | | 4 | Módulo |
| Surtir a producción | Tareas que llevan el material del almacén al área | A | ✔ | 2 | Módulo |
| Solicitudes de producción | El piso pide producir lo que está por acabarse | A | | 2 | Módulo |
| Reporte de producción | Cuánto se hizo y cuántas malas, con foto, lote y consumo de material | A | | 3 | Módulo |
| Merma de material | Registrar lo que se echó a perder, con autorización opcional | A | | 1 | Módulo |
| Numeración de lotes | Nomenclatura propia de los lotes producidos | A | ✔ | 1 | Módulo |
| Reproceso | Orden para restaurar lo dañado o en restauración | A | | 2 | Módulo |
| Cierre de la orden | Conciliación de lo pedido, lo hecho, lo verificado y el material | A | | 1 | Módulo |
| Pedido a producción | Lo que falta de un pedido se manda a producir y regresa al pedido | A | ✔ | 2 | Módulo |
| Indicadores de producción | Avance, tiempos, merma y material contra receta | A | | 1 | Módulo |

## 6. Calidad

| Función | Qué hace | Paquete | Se enciende | Horas impl. | Mensual |
| --- | --- | --- | --- | --- | --- |
| Planes de inspección | Qué revisar de cada producto, por muestra o completo | A | | 4+ | Módulo |
| Catálogo de defectos | Defectos con gravedad | A | | 1 | Módulo |
| Verificación | Inspeccionar lo producido, recibido o devuelto y decidir: aprobar, rechazar, cuarentena, restauración | A | | 3 | Módulo |
| Pérdidas con autorización | Lo que falta al verificar espera autorización | A | ✔ | 1 | Módulo |
| Indicadores de calidad | Aprobado, rechazado, defectos y tiempos | A | | 1 | Módulo |

## 7. Indicadores (hoy dentro de Inventario; base del futuro módulo de Analítica)

| Función | Qué hace | Paquete | Horas impl. | Mensual |
| --- | --- | --- | --- | --- |
| Indicadores de almacén | Rotación, sin movimiento, exactitud, pedidos completos y a tiempo, tiempos de surtido y acomodo | I | 1 | |
| Rendimiento por persona y zona | Tareas, tiempos y movimientos por persona | I | 0 | |
| Comparar con el periodo anterior y por almacén | Hasta 92 días, en tablas | I | 0 | |
| Descargar indicadores | Excel o CSV | I | 0 | |

## 8. Cotizador en línea (para después)

El sitio ya tiene una calculadora en `/precios` (tamaño del negocio y módulos). Para la versión de «elige lo que quieres y suma» haría falta:

```text
mensual = paquete base + Σ recargo mensual de cada opción + usuarios extra + almacenes extra
implementación = horas base del paquete × tarifa + Σ horas impl. de cada opción × tarifa + viáticos
desarrollo a la medida = se cotiza aparte (REQUERIMIENTOS_MANUFACTURA.md)
```

Antes de construirlo hay que llenar:

1. **Paquete base** de cada nivel (precio y horas de implementación).
2. **Recargo mensual** de cada fila marcada como opción. Regla sugerida: el costo de soporte que agrega al mes (horas × costo por hora) más su valor para el cliente, sin bajar del 30 % de margen.
3. **Horas impl.** reales: las de este documento son supuestas; se ajustan con los primeros clientes.
4. **Qué se puede elegir suelto** y qué solo dentro de un paquete. Conviene pocas opciones sueltas: demasiadas confunden y hacen difícil dar soporte.

**Sobre «en este color»:** hoy la app no tiene marca por cliente (logo y colores propios). Sería un desarrollo nuevo; se podría vender como opción, pero no está en esta lista porque no existe.

**Aviso:** el cotizador da un **precio estimado**. La implementación de una manufacturera siempre necesita diagnóstico; el cotizador debería decir «precio final después del diagnóstico» para esos casos.
