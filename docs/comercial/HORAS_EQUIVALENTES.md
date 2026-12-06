# Horas equivalentes de un programador por función

Estimación de lo que tardaría un programador en construir cada función de WARESYS, para cotizar. No son las horas que tardó este proyecto (se hizo con agentes de IA; ver «Cómo se calculó»). La hoja de Excel `HORAS_EQUIVALENTES.xlsx` trae la misma tabla con la tarifa en una celda que se puede cambiar.

| # | Función | Módulo | Qué incluye | Horas mín. | Horas estimadas | Horas máx. |
|---|---|---|---|---|---|---|
| 1 | Inicio de sesión y seguridad de la cuenta | Núcleo | Registro, confirmar correo, iniciar y cerrar sesión, límite de intentos, recuperar contraseña, dos pasos con códigos de recuperación, sesiones activas, historial de accesos y alertas, aceptación de términos | 245 | 370 | 495 |
| 2 | Multiempresa y aislamiento de datos | Núcleo | Varias empresas en un solo sistema sin que una vea datos de otra; bitácora de cambios | 90 | 140 | 185 |
| 3 | Usuarios, roles, permisos e invitaciones | Núcleo | Roles (titular, administración, almacén, supervisor, almacenista, montacarguista, comprador, gerencia, consulta, producción, calidad), invitaciones, permisos por almacén y zona, sesiones del equipo, transferir titularidad | 345 | 520 | 695 |
| 4 | Planes, módulos y contratación | Núcleo | Planes, módulos contratables, cupos y vigencia, pagos manuales | 220 | 325 | 435 |
| 5 | Terminales compartidas con PIN | Núcleo | Dispositivo compartido del piso donde cada persona entra con su PIN | 80 | 120 | 160 |
| 6 | Catálogo de productos | Inventario | Alta y edición de productos, presentaciones y unidades, categorías, mínimos | 150 | 225 | 300 |
| 7 | Ubicaciones, almacenes y capacidad | Inventario | Varios almacenes, niveles y ubicaciones, capacidad y restricciones, archivar y reactivar | 255 | 380 | 505 |
| 8 | Movimientos (entradas, salidas, ajustes, reubicar, reversas) y costo promedio | Inventario | Entradas, salidas (también varias a la vez con lector), ajustes, reubicaciones, reversas, estados (dañado, cuarentena, restauración), desechar, costo promedio y valor del inventario, recibir en inspección y retener mercancía | 505 | 755 | 1,005 |
| 9 | Conteos y conteos cíclicos | Inventario | Conteos físicos, conteos cíclicos programados por clase ABC, exactitud | 225 | 335 | 450 |
| 10 | Lotes, caducidad, series y rastreo | Inventario | Control por lote y caducidad, números de serie, rastreo de un lote, serie o documento | 170 | 255 | 340 |
| 11 | Importar y exportar (Excel, CSV, PDF) | Inventario | Importar productos, existencias, salidas y pedidos desde Excel/CSV; exportar catálogo, existencias e historial; PDF | 460 | 690 | 920 |
| 12 | Tareas del almacén y acomodo | Almacén avanzado | Tareas de traslado y acomodo con recomendación de lugar, asignación, foto al entregar | 350 | 520 | 695 |
| 13 | Pedidos, surtido y olas | Almacén avanzado | Pedidos de salida, reservas, surtido con tareas, surtido por olas, reposición de ubicaciones de surtido, cross-docking | 425 | 640 | 850 |
| 14 | Empaque, embarques y devoluciones de clientes | Almacén avanzado | Verificación y empaque por bultos, embarques con hoja PDF, devoluciones de clientes | 375 | 560 | 750 |
| 15 | Traslados entre almacenes | Almacén avanzado | Traslados entre almacenes con mercancía en tránsito, recepción parcial, hoja PDF | 185 | 280 | 370 |
| 16 | Tarimas, etiquetas e impresión | Almacén avanzado | Tarimas y contenedores, etiquetas con código de barras y QR | 215 | 320 | 425 |
| 17 | Compras (proveedores, órdenes, recepción, solicitudes, reportes) | Compras | Proveedores, órdenes de compra con PDF y envío por correo, recepción parcial y con rechazo, devoluciones, solicitudes de compra, sugerencias y reportes | 690 | 1,035 | 1,380 |
| 18 | Producción (recetas, órdenes, reportes, cierre, reproceso) | Producción | Recetas con versiones, órdenes de producción, solicitudes, reporte de lo producido con lote y costo, merma, cierre, reproceso, pedido del cliente ligado a producción | 765 | 1,145 | 1,530 |
| 19 | Calidad (planes, defectos, verificación) | Calidad | Planes de inspección, catálogo de defectos, verificación de lo producido, recibido y devuelto | 325 | 485 | 645 |
| 20 | Avisos, incidencias, aprobaciones y correo | Núcleo | Campana de avisos, avisos por correo y resumen diario, incidencias, motor de aprobaciones | 355 | 535 | 710 |
| 21 | Equipos del almacén | Almacén avanzado | Registro de equipos, mantenimiento y uso en tareas | 75 | 115 | 150 |
| 22 | Fotos de evidencia y almacenamiento de archivos | Núcleo | Fotos de evidencia sin metadatos, archivos privados, almacenamiento externo (Cloudflare R2) | 135 | 205 | 275 |
| 23 | Campos personalizados y ajustes por empresa | Núcleo | Campos que define cada empresa y ajustes de operación por empresa | 140 | 210 | 280 |
| 24 | Motor de procesos y automatizaciones | Núcleo | Etapas configurables por empresa sobre los documentos y reglas automáticas (avisar, abrir incidencia o conteo, bloquear) | 390 | 585 | 780 |
| 25 | API y webhooks | Núcleo | API con llaves y webhooks firmados para integraciones | 175 | 260 | 350 |
| 26 | Búsqueda global | Núcleo | Buscar productos, documentos, lotes, series y ubicaciones desde un solo cuadro | 45 | 70 | 90 |
| 27 | Indicadores, tableros y sugerencias de reubicación | Analítica | Indicadores de almacén, producción y calidad, tableros por rol con exportación, sugerencias de reubicación, resumen del día | 220 | 325 | 435 |
| 28 | Asistente inicial y empresa de demostración | Núcleo | Guía de configuración inicial y empresas de demostración con datos de ejemplo | 55 | 85 | 110 |
| 29 | Consola interna y mesa de ayuda | Operación del proveedor | Consola del proveedor: empresas, personal, bitácora, mesa de ayuda, SLA, base de conocimiento, monitoreo | 510 | 770 | 1,025 |
| 30 | Sitio público y app instalable | Operación del proveedor | Sitio de ventas (inicio, funciones, precios, legales) y app instalable con escaneo por cámara | 175 | 265 | 350 |
| 31 | Interfaz común (menú, componentes, diseño) | Núcleo | Menú, componentes, modo oscuro, accesibilidad, estados de carga y error | 170 | 250 | 335 |
| 32 | Despliegue, respaldos y scripts | Operación del proveedor | Instalación en servidor, despliegue automático, respaldos cifrados y restauración, prueba de carga | 200 | 305 | 405 |
| | **Total** | | | **8,720** | **13,080** | **17,430** |

## Por módulo

| Módulo | Horas mín. | Horas estimadas | Horas máx. |
|---|---|---|---|
| Núcleo | 2,445 | 3,675 | 4,900 |
| Inventario | 1,765 | 2,640 | 3,520 |
| Almacén avanzado | 1,625 | 2,435 | 3,240 |
| Compras | 690 | 1,035 | 1,380 |
| Producción | 765 | 1,145 | 1,530 |
| Calidad | 325 | 485 | 645 |
| Analítica | 220 | 325 | 435 |
| Operación del proveedor | 885 | 1,340 | 1,780 |

## Cómo se calculó

- Base: líneas de código de la aplicación por función en la rama `pruebas` al 2026-12-01 (unas 261,000), sin pruebas (unas 120,000 más) ni código generado. Las migraciones y el código compartido se repartieron en proporción.
- Ritmo de un programador: 30 líneas probadas por hora (mínimo), 20 (estimado) y 15 (máximo); incluye diseño, programación, pruebas y revisión.
- No incluye gestión del proyecto, implementación en la planta del cliente, capacitación, carga de datos ni soporte: eso se cotiza con los paquetes de `MODELO_DE_COBRO.md`.
- Ventas se quitó del producto (ADR 0032) y no está en la tabla.
- Las horas reales del proyecto (con agentes de IA) fueron de unas 216 a 450 en total; sirven para el costo interno, no para el precio.
