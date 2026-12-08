# Consulta de solo lectura: qué usa cada empresa

MOD-A · 2026-12-05 · ADR 0109. La ejecuta el fundador en el servidor. Sirve
para decidir, con datos, la estrategia de migración (`migracion.md`). No se
piden credenciales y nadie más toca el servidor.

## Qué hace

Devuelve **una fila por empresa** con conteos. Solo tiene `SELECT`.

No devuelve nombres de empresas, personas, correos, productos, proveedores
ni cantidades de existencias. El único identificador es el id interno de la
empresa.

Se probó el 2026-12-05 contra MySQL 9.4 local con los datos de ejemplo
(`npm run db:seed` y `npm run db:seed:ejemplo`), dentro de una transacción de
solo lectura.

## Cómo ejecutarla

1. Usar el usuario de la aplicación (en la plantilla de producción,
   `almacen_app`, que no tiene permisos de esquema) sobre la base de la
   aplicación (`almacen`).
2. Envolverla en una transacción de solo lectura, como está abajo: si algo
   intentara escribir, MySQL lo rechaza.
3. Correrla en un momento de poco uso. Cada conteo usa un índice que
   empieza por `organizationId`; con pocas empresas tarda segundos.
4. Guardar la salida en formato vertical (`--vertical` o `\G`) y
   compartirla tal cual.

## Consulta

```sql
START TRANSACTION READ ONLY;

SELECT
  o.id AS empresa,
  o.isDemo AS es_demostracion,
  DATE(o.createdAt) AS creada,
  (SELECT s.status FROM subscription s WHERE s.organizationId = o.id LIMIT 1) AS suscripcion,
  (SELECT GROUP_CONCAT(CONCAT(e.`key`, ':', IF(e.validUntil IS NULL, 'sin fin', IF(e.validUntil > NOW(), DATE(e.validUntil), 'vencido'))) ORDER BY e.`key` SEPARATOR ' | ')
     FROM entitlement e WHERE e.organizationId = o.id AND e.kind = 'MODULE') AS modulos,
  (SELECT GROUP_CONCAT(CONCAT(e.`key`, '=', e.value) ORDER BY e.`key` SEPARATOR ' | ')
     FROM entitlement e WHERE e.organizationId = o.id AND e.kind = 'LIMIT') AS limites,
  (SELECT COUNT(*) FROM membership m WHERE m.organizationId = o.id AND m.status = 'ACTIVE') AS personas_activas,
  (SELECT DATE(MAX(sm.createdAt)) FROM stock_movement sm WHERE sm.organizationId = o.id) AS ultimo_movimiento,

  (SELECT COUNT(*) FROM product p WHERE p.organizationId = o.id) AS productos,
  (SELECT COUNT(*) FROM stock_movement sm WHERE sm.organizationId = o.id) AS movimientos,
  (SELECT COUNT(*) FROM outbound_order oo WHERE oo.organizationId = o.id) AS pedidos,
  (SELECT COUNT(*) FROM shipment sh WHERE sh.organizationId = o.id) AS embarques,
  (SELECT COUNT(*) FROM customer_return cr WHERE cr.organizationId = o.id) AS devoluciones_clientes,
  (SELECT COUNT(*) FROM stock_count sc WHERE sc.organizationId = o.id AND sc.programId IS NULL) AS conteos_manuales,
  (SELECT COUNT(*) FROM equipment eq WHERE eq.organizationId = o.id) AS equipos,

  (SELECT COUNT(*) FROM facility f WHERE f.organizationId = o.id AND f.archivedAt IS NULL) AS almacenes_activos,
  (SELECT COUNT(*) FROM facility f WHERE f.organizationId = o.id AND f.archivedAt IS NOT NULL) AS almacenes_archivados,
  (SELECT COUNT(*) FROM location l WHERE l.organizationId = o.id AND l.levelId IS NOT NULL AND l.isStaging IS NULL AND l.isTransit IS NULL) AS ubicaciones_de_jerarquia,
  (SELECT GROUP_CONCAT(CONCAT(t.type, ':', t.n) ORDER BY t.type SEPARATOR ' | ')
     FROM (SELECT l.organizationId, l.type, COUNT(*) AS n FROM location l
            WHERE l.levelId IS NOT NULL AND l.isStaging IS NULL AND l.isTransit IS NULL
            GROUP BY l.organizationId, l.type) t
    WHERE t.organizationId = o.id) AS ubicaciones_por_uso,
  (SELECT COUNT(*) FROM stock_balance sb JOIN location l ON l.organizationId = sb.organizationId AND l.id = sb.locationId
    WHERE sb.organizationId = o.id AND sb.quantity > 0 AND l.levelId IS NOT NULL AND l.isStaging IS NULL AND l.isTransit IS NULL) AS saldos_fuera_de_general,
  (SELECT COUNT(*) FROM location_capacity lc WHERE lc.organizationId = o.id) AS ubicaciones_con_capacidad,
  (SELECT COUNT(*) FROM location_restriction lr WHERE lr.organizationId = o.id) AS restricciones_de_ubicacion,
  (SELECT COUNT(*) FROM container c WHERE c.organizationId = o.id AND c.purpose = 'STORAGE') AS tarimas,
  (SELECT COUNT(*) FROM container c WHERE c.organizationId = o.id AND c.purpose = 'PACKING') AS bultos_de_empaque,
  (SELECT COUNT(*) FROM pick_wave pw WHERE pw.organizationId = o.id) AS olas,
  (SELECT COUNT(*) FROM replenishment_rule rr WHERE rr.organizationId = o.id) AS reglas_de_reposicion,
  (SELECT COUNT(*) FROM count_program cp WHERE cp.organizationId = o.id) AS programas_de_conteo,
  (SELECT COUNT(*) FROM stock_count sc WHERE sc.organizationId = o.id AND sc.programId IS NOT NULL) AS conteos_ciclicos,
  (SELECT COUNT(*) FROM warehouse_task wt WHERE wt.organizationId = o.id AND wt.kind = 'PUTAWAY') AS tareas_de_acomodo,
  (SELECT COUNT(*) FROM warehouse_task wt WHERE wt.organizationId = o.id AND wt.kind = 'REPLENISH') AS tareas_de_reposicion,
  (SELECT COUNT(*) FROM warehouse_task wt WHERE wt.organizationId = o.id AND wt.crossDockMovementId IS NOT NULL) AS tareas_de_cross_docking,
  (SELECT COUNT(*) FROM facility_transfer ft WHERE ft.organizationId = o.id) AS traslados_entre_almacenes,
  (SELECT COUNT(DISTINCT ms.membershipId) FROM membership_scope ms WHERE ms.organizationId = o.id) AS personas_con_alcance,
  (SELECT COUNT(*) FROM membership_scope ms WHERE ms.organizationId = o.id AND ms.locationId IS NOT NULL) AS alcances_por_zona,
  (SELECT GROUP_CONCAT(CONCAT(os.`key`, '=', os.value) ORDER BY os.`key` SEPARATOR ' | ')
     FROM organization_setting os WHERE os.organizationId = o.id) AS ajustes_cambiados,

  (SELECT COUNT(*) FROM audit_event ae WHERE ae.organizationId = o.id AND ae.action = 'inventory.export_created' AND ae.targetId = 'indicadores') AS exportaciones_de_indicadores,

  (SELECT COUNT(*) FROM purchase_order po WHERE po.organizationId = o.id) AS ordenes_de_compra,
  (SELECT COUNT(*) FROM purchase_receipt pr WHERE pr.organizationId = o.id) AS recepciones,

  (SELECT COUNT(*) FROM recipe r WHERE r.organizationId = o.id) AS recetas,
  (SELECT COUNT(*) FROM production_order po WHERE po.organizationId = o.id) AS ordenes_de_produccion,
  (SELECT COUNT(*) FROM production_order po WHERE po.organizationId = o.id AND po.status IN ('DRAFT', 'RELEASED', 'IN_PROGRESS')) AS ordenes_de_produccion_abiertas,
  (SELECT COUNT(*) FROM production_report pr WHERE pr.organizationId = o.id) AS reportes_de_produccion,
  (SELECT COUNT(*) FROM location l WHERE l.organizationId = o.id AND l.type = 'PRODUCTION' AND l.archivedAt IS NULL) AS areas_de_produccion,

  (SELECT COUNT(*) FROM quality_plan qp WHERE qp.organizationId = o.id) AS planes_de_inspeccion,
  (SELECT COUNT(*) FROM quality_inspection qi WHERE qi.organizationId = o.id AND qi.byQuality = 1) AS verificaciones_con_calidad,
  (SELECT COUNT(*) FROM quality_inspection qi WHERE qi.organizationId = o.id AND qi.byQuality = 0) AS verificaciones_sin_calidad,
  (SELECT COUNT(*) FROM quality_inspection qi WHERE qi.organizationId = o.id AND qi.state = 'OPEN') AS verificaciones_abiertas,
  (SELECT GROUP_CONCAT(CONCAT(t.origin, ':', t.n) ORDER BY t.origin SEPARATOR ' | ')
     FROM (SELECT qi.organizationId, qi.origin, COUNT(*) AS n FROM quality_inspection qi
            GROUP BY qi.organizationId, qi.origin) t
    WHERE t.organizationId = o.id) AS verificaciones_por_origen
FROM organization o
ORDER BY o.createdAt;

COMMIT;
```

## Campos y para qué sirve cada uno

### Identificación y plan

| Campo | Qué es | Para qué |
| --- | --- | --- |
| `empresa` | Id interno | Distinguir filas |
| `es_demostracion` | 1 si es una demostración | Las demostraciones reciben todos los módulos |
| `creada` | Día de alta | Contexto |
| `suscripcion` | Estado de la suscripción, si tiene | Saber si está vencida o suspendida |
| `modulos` | Cada módulo con su vigencia: «sin fin», una fecha o «vencido» | Qué tiene contratado. Detecta vigencias distintas por módulo, que es lo que cambia con el estado efectivo |
| `limites` | Productos, personas, almacenes, almacenamiento | El límite `facilities` dice si ya paga por varios almacenes |
| `personas_activas` | Membresías activas | Tamaño |
| `ultimo_movimiento` | Día del último movimiento | Saber si la empresa está en uso |

### Uso de la base de Inventario

`productos`, `movimientos`, `pedidos`, `embarques`,
`devoluciones_clientes`, `conteos_manuales`, `equipos`. Dicen si la empresa
opera de verdad. Nada de esto cambia de módulo.

### Uso de lo que pasa a Almacén avanzado

| Campo | Señal de uso |
| --- | --- |
| `almacenes_activos`, `almacenes_archivados` | Más de un almacén |
| `ubicaciones_de_jerarquia` | Ubicaciones creadas por la empresa (no «General», «Preparación» ni tránsito) |
| `ubicaciones_por_uso` | Cuántas por uso: almacenaje, surtido, recepción, cuarentena, restauración, producción |
| `saldos_fuera_de_general` | Existencias guardadas en esas ubicaciones: lo que nunca debe quedar inaccesible |
| `ubicaciones_con_capacidad`, `restricciones_de_ubicacion` | Capacidad y restricciones |
| `tarimas`, `bultos_de_empaque` | Tarimas y empaque |
| `olas` | Surtido por olas |
| `reglas_de_reposicion`, `tareas_de_reposicion` | Reposición |
| `programas_de_conteo`, `conteos_ciclicos` | Conteos cíclicos |
| `tareas_de_acomodo` | Acomodo por tareas |
| `tareas_de_cross_docking` | Cross-docking |
| `traslados_entre_almacenes` | Traslados |
| `personas_con_alcance`, `alcances_por_zona` | Alcance por almacén y por zona |
| `ajustes_cambiados` | Todo ajuste de operación con valor distinto al de omisión. Muestra qué modos avanzados están encendidos |

### Uso de lo que pasa a Analítica

| Campo | Señal de uso |
| --- | --- |
| `exportaciones_de_indicadores` | Veces que se descargaron indicadores |

Ver indicadores en pantalla no deja rastro en la base. Por eso Analítica no
se puede asignar solo por uso; ver `migracion.md`, sección 3.

### Compras, Producción y Calidad

| Campo | Para qué |
| --- | --- |
| `ordenes_de_compra`, `recepciones` | Uso real de Compras |
| `recetas`, `ordenes_de_produccion`, `ordenes_de_produccion_abiertas`, `reportes_de_produccion` | Uso real de Producción y trabajo abierto |
| `areas_de_produccion` | Áreas que ya existen: no cambian con el área de sistema |
| `planes_de_inspeccion` | Uso de criterios de Calidad |
| `verificaciones_con_calidad`, `verificaciones_sin_calidad` | Cuántas hizo Calidad y cuántas se hicieron sin Calidad |
| `verificaciones_abiertas` | Trabajo abierto que cruza el cambio de dueño de la verificación |
| `verificaciones_por_origen` | Producido, recibido, devuelto u otro |

## Segunda consulta (MOD-B): vigencias distintas entre un módulo y su dependencia

Desde MOD-B un módulo solo opera si las dependencias que declara también
están vigentes. Antes de desplegar MOD-B conviene saber si alguna empresa
tiene hoy un módulo vigente cuya dependencia ya venció, nunca se contrató
o vence antes: esa empresa verá el módulo dependiente en solo lectura
(consulta y exportación; nada se borra) hasta que se renueve la
dependencia. Es la corrección del defecto D-01, no un cambio de derechos.

Se ejecuta igual que la primera: solo lectura, sin pedir credenciales y
sin que nadie más toque el servidor. Devuelve una fila por cada caso; cero
filas quiere decir que ninguna empresa cambia de comportamiento.

```sql
START TRANSACTION READ ONLY;
SELECT e.organizationId AS empresa,
       e.`key` AS modulo,
       d.dependencia,
       e.validUntil AS vence_modulo,
       dep.validUntil AS vence_dependencia,
       CASE
         WHEN dep.id IS NULL THEN 'dependencia nunca contratada'
         WHEN dep.validFrom > NOW(3) THEN 'dependencia aun no empieza'
         WHEN dep.validUntil IS NOT NULL AND dep.validUntil <= NOW(3)
           THEN 'dependencia vencida: el modulo queda en solo lectura'
         ELSE 'la dependencia vence antes que el modulo'
       END AS situacion
FROM entitlement e
JOIN (
  SELECT 'purchasing' AS modulo, 'inventory' AS dependencia
  UNION ALL SELECT 'production', 'inventory'
  UNION ALL SELECT 'quality', 'production'
  UNION ALL SELECT 'quality', 'inventory'
) d ON d.modulo = e.`key`
LEFT JOIN entitlement dep
  ON dep.organizationId = e.organizationId
 AND dep.kind = 'MODULE'
 AND dep.`key` = d.dependencia
WHERE e.kind = 'MODULE'
  AND e.validFrom <= NOW(3)
  AND (e.validUntil IS NULL OR e.validUntil > NOW(3))
  AND (
    dep.id IS NULL
    OR dep.validFrom > NOW(3)
    OR (dep.validUntil IS NOT NULL AND dep.validUntil <= NOW(3))
    OR (dep.validUntil IS NOT NULL
        AND (e.validUntil IS NULL OR e.validUntil > dep.validUntil))
  )
ORDER BY e.organizationId, e.`key`, d.dependencia;
COMMIT;
```

| Campo | Qué es |
| --- | --- |
| `empresa` | Identificador interno de la empresa (no su nombre) |
| `modulo` | El módulo vigente: `purchasing`, `production` o `quality` |
| `dependencia` | El módulo del que depende |
| `vence_modulo`, `vence_dependencia` | Fin de cada derecho; vacío = sin fecha de fin |
| `situacion` | Qué pasa: dependencia vencida, nunca contratada, que aún no empieza, o que vence antes que el módulo |

Probada el 2026-12-05 en una base temporal con cinco empresas armadas (dos
sin diferencias, que no salen, y tres con cada situación, que sí salen) y
en la base local de desarrollo (cero filas). La lista de dependencias de
la consulta es la de los contratos de hoy; si cambian (MOD-C1), cambia la
consulta.

## Resultado en el servidor (2026-12-06)

El fundador corrió las dos consultas en el servidor de AWS (solo pruebas,
sin clientes) con el usuario de la aplicación. Resumen sin el id interno:

- **Primera:** una sola empresa. No es demostración, alta 2026-11-29, una
  persona activa, sin fila de suscripción. Módulos `inventory`,
  `purchasing`, `production` y `quality`, los cuatro vigentes hasta el
  2026-12-11. Límites: 10,000 productos, 1 almacén, 15 personas, 5 GB.
  Uso cero en todo: sin productos, movimientos, pedidos, órdenes,
  verificaciones ni nada de lo que pasa a Almacén avanzado o Analítica
  (un almacén, sin ubicaciones propias, sin ajustes cambiados, sin
  exportaciones de indicadores).
- **Segunda:** cero filas. Ninguna empresa tiene un módulo vigente con su
  dependencia vencida, sin contratar o que venza antes.

Con estos datos el fundador resolvió el 2026-12-08: D-9 no aplica (no hay
empresas reales con Calidad vigente y Producción no vigente; la única
empresa es de pruebas en AWS) y D-10 queda con su alcance precisado (la
migración asigna los derechos solo a las empresas que existan al
ejecutarla con autorización, hoy la de pruebas, y no es una regla
automática para clientes futuros). Ver `plan-mod-c1.md`, sección 13, y
el ADR 0110, secciones 9 y 13.

## Qué no cubre

- Uso de pantallas de solo lectura (indicadores, sugerencias de
  reubicación, ocupación).
- Qué persona usa cada cosa.
- Empresas que no estén en este servidor.
