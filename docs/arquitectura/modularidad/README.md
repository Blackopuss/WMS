# Reorganización modular

MOD-A · 2026-12-05 · Rama `Reacomodo` · ADR 0109

Objetivo del fundador: un único WMS SaaS multiempresa, con módulos
comercialmente independientes, dependencias técnicas justificadas,
integridad de datos y capacidad de crecer sin mantener versiones distintas
por cliente.

**Estado:** MOD-A, MOD-D1 y MOD-B aprobadas el 2026-12-05. Sigue una
etapa propia para el defecto D-03 (alta simultánea de empresas), que el
fundador aprobó el 2026-12-05. MOD-C1 está implementada en
`Reacomodo` (2026-12-07) y cerrada el 2026-12-10 (diseño e implementación en el ADR
0110). Todas sus decisiones están resueltas: D-1 a D-8, D-11 y D-12 el
2026-12-05, D-5b al revisar el ADR, D-13 y las condiciones de D-10 con la
autorización del 2026-12-07, y D-9 y el alcance de D-10 el 2026-12-08. La
migración de derechos está escrita y sin ejecutar: cada ejecución pide su
propia autorización. MOD-B2, MOD-C2 y MOD-D2 no están abiertas.

## Documentos

| Documento | Qué responde |
| --- | --- |
| [`../../adr/0109-arquitectura-modular.md`](../../adr/0109-arquitectura-modular.md) | La decisión: niveles, tipos de dependencia, reglas |
| [`dependencias.md`](dependencias.md) | Mapa actual y mapa definitivo, integraciones opcionales, combinaciones, dependencias ocultas, comprobación ejecutada |
| [`responsabilidades.md`](responsabilidades.md) | De quién es cada cosa; frontera entre Inventario y Calidad en la verificación |
| [`clasificacion-de-archivos.md`](clasificacion-de-archivos.md) | Cada área del núcleo y cada archivo de Inventario, con su destino |
| [`excepciones.md`](excepciones.md) | Lo que hoy rompe las reglas, con evidencia y etapa en que se corrige |
| [`migracion.md`](migracion.md) | Cómo se migra sin que nadie pierda nada |
| [`consulta-empresas.md`](consulta-empresas.md) | Consulta de solo lectura que ejecuta el fundador, y sus campos |
| [`etapas.md`](etapas.md) | Estrategia de pruebas y criterios de aceptación por etapa |
| [`informe-mod-d1.md`](informe-mod-d1.md) | Resultado de MOD-D1: pruebas agregadas, resultados, cobertura y riesgos |
| [`informe-mod-b.md`](informe-mod-b.md) | Resultado de MOD-B: estado efectivo, D-01, D-02, pruebas y riesgos |
| [`diagnostico-d-03.md`](diagnostico-d-03.md) | D-03: causa, evidencia, alternativas y resultado de la corrección aprobada |
| [`defectos.md`](defectos.md) | Defectos encontrados, con su estado y evidencia |
| [`plan-mod-c1.md`](plan-mod-c1.md) | Plan técnico de MOD-C1, revisado por el fundador: alcance, diseño, empresas existentes, pruebas, riesgos y decisiones |
| [`../../adr/0110-implementacion-mod-c1.md`](../../adr/0110-implementacion-mod-c1.md) | Cómo se implementa MOD-C1: contratos, permisos, segunda llave, puerto de Calidad, Analítica vencida, área de sistema, migración y pruebas |

`../AUDITORIA_MODULARIDAD.md` (2026-12-01) fue el punto de partida. Estos
documentos la reemplazan.

## Etapas

| Etapa | Qué | Estado |
| --- | --- | --- |
| MOD-A | Auditoría y documentación | Aprobada el 2026-12-05 |
| MOD-D1 | Red de seguridad: pruebas sobre lo que hay hoy | Aprobada el 2026-12-05 ([informe](informe-mod-d1.md)) |
| MOD-B | Dependencias modulares: relaciones en el contrato y estado efectivo | Aprobada el 2026-12-05 ([informe](informe-mod-b.md)) |
| D-03 | Alta simultánea de empresas sin interbloqueo | Aprobada el 2026-12-05 (alternativa A; [diagnóstico y resultado](diagnostico-d-03.md)) |
| MOD-B2 | Aportaciones al núcleo, segunda llave, ciclo del núcleo y escrituras cruzadas | Sin abrir |
| MOD-C1 | Separación comercial de Almacén avanzado y Analítica; Calidad pasa a depender solo de Inventario | Cerrada el 2026-12-10 (implementada el 2026-12-07, ADR 0110, commit `1d476f4`). Decisiones resueltas, D-9 y D-10 incluidas. Migración de derechos escrita, con `--personal` desde el 2026-12-10, y sin ejecutar |
| MOD-C2 | Separación física | Plan escrito el 2026-12-10 (`plan-mod-c2.md`), sin implementar; espera las decisiones C2-1 a C2-14 |
| MOD-D2 | Validación final | Sin abrir |

Estas letras reemplazan a las de la propuesta del 2026-12-01, donde MOD-A
eran las relaciones opcionales, MOD-B las pruebas, MOD-C la interfaz de
Inventario, MOD-D la carpeta de integraciones y MOD-E «Almacén avanzado».
Todo aquello está contenido en las etapas de arriba.

## Decisiones del fundador

2026-12-05:

1. Inventario opera con el almacén principal y «General». Los productos son
   de Inventario.
2. Almacén avanzado: jerarquías, varios almacenes, pasillos, racks,
   capacidad, acomodo, tarimas, olas, surtido avanzado, cross-docking y
   reposición.
3. Analítica independiente; consume indicadores aportados por los módulos
   operativos, sin consultar sus tablas.
4. Equipos y operaciones básicas, en Inventario. Los conteos básicos
   funcionan sin Almacén avanzado.
5. Calidad depende solo de Inventario; Producción y Compras son
   integraciones opcionales.
6. Producción no exige Almacén avanzado: área de producción de sistema.
7. La verificación operativa básica pasa a Inventario, con la frontera de
   `responsabilidades.md`, sección 3. Inventario no absorbe Calidad.
8. Empresas existentes: investigar primero; no retirar funciones ni cambiar
   derechos sin una estrategia de migración aprobada.
9. La suite existente se conserva; ninguna prueba se elimina ni se
   debilita.
10. La consulta al servidor la revisa y la ejecuta el fundador. No se piden
    credenciales ni se toca el servidor.
11. Orden: MOD-A → MOD-D1 → MOD-B → MOD-C → MOD-D2, con aprobación entre
    etapas.

Siguen vigentes las del 2026-12-01: no mover archivos sin pruebas de
regresión, no tocar el núcleo de movimientos y existencias, no cambiar el
esquema sin aprobación, una prueba no pasa solo por responder 200, sin mocks
en integraciones reales, cada etapa con su informe, y detenerse a consultar
si cambia el alcance.

Al aprobar MOD-A (2026-12-05):

12. **Empresas existentes: derecho adquirido.** Ninguna empresa pierde
    funciones que ya tiene contratadas o usa. Antes de MOD-C1 se verifican
    los contratos y la salida de la consulta; la asignación definitiva
    respeta las condiciones comerciales existentes.
13. **Empaque** pertenece a Almacén avanzado.
14. **Resumen del día:** los indicadores operativos y las acciones
    pendientes se quedan en sus módulos. Analítica ofrece históricos,
    comparaciones y tendencias.
15. **Compras por proveedor:** la gestión operativa es de Compras. Analítica
    ofrece estadísticas históricas y comparativas.
16. **Precios y paquetes: pendientes.** No se modifican precios, planes ni
    condiciones comerciales durante estas etapas.
17. **MOD-D1:** sin modificar funciones de producción, sin alterar el
    esquema, sin eliminar ni debilitar pruebas existentes, con prioridad a
    arquitectura, aislamiento y combinaciones, contra MySQL real, y con
    cada defecto registrado y no corregido en silencio. MOD-B no empieza
    sin su aprobación.

## Decisiones abiertas

| # | Tema | Propuesta | Hace falta antes de |
| --- | --- | --- | --- |
| 1 | Sin Calidad, ¿la verificación básica se extiende a lo recibido y lo devuelto? Hoy solo cubre lo producido | No en esta reorganización: sería una función nueva | Después de MOD-C2 |
| 2 | Precio y nombre comercial de los dos módulos nuevos; paquetes | Del fundador. Quedan pendientes por decisión suya | Antes de vender los módulos nuevos |
| 3 | ~~Nombres finales de los permisos `warehouse.*` y `analytics.*`~~ | **Resuelta:** el fundador aprobó los nombres del plan (D-3, 2026-12-05); están en el ADR 0110, sección 2 | — |

## Cómo se midió

- Importaciones: un script recorrió `src/` y contó qué nombres usa cada
  área de las demás.
- Tablas: otro buscó llamadas de Prisma y `lockRows` por modelo y las
  comparó con el área de cada tabla en `scripts/data-model.mjs`.
- Ejecución: 209 pruebas existentes y un recorrido temporal con solo
  Inventario y solo «General», contra MySQL 9.4 local
  (`dependencias.md`, sección 5).

Los scripts de medición y el recorrido fueron temporales y no están en el
repositorio. En MOD-D1 se convierten en pruebas permanentes.
