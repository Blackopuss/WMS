# Módulo Analítica (`analytics`)

Carpeta `src/modules/analytics` (solo el contrato, `contract.ts`). MOD-C1,
ADR 0110. Opcional, depende de `inventory`, sin integraciones y con
`whenLapsed: "closed"`: con el derecho vencido no queda en solo lectura
sino cerrado (código `module_lapsed`, mensaje propio). Dueño de los
permisos `analytics.*` (indicadores de almacén, de producción y de
calidad, exactitud de conteos y rendimiento por persona).

Los indicadores siguen calculándose en sus módulos (`indicators.ts` de
Inventario, Producción y Calidad, `count-accuracy.ts`) sobre las tablas
operativas; Analítica no tiene tablas ni borra nada: al renovar, todo
vuelve igual. La exportación `indicadores` lee el estado sin la memoria
del proceso (`assertModuleReadable(…, { fresh: true })`). Los bloques por
zona, el tiempo de acomodo y la vista por almacén piden además Almacén
avanzado. El resumen del día, «Trabajo abierto por persona» y los reportes
de Compras son operativos y siguen en su módulo. Pruebas en
`tests/modularity/analytics.int.test.ts`.
