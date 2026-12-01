# Modelo de cobro y cálculo de costos

Fecha: 2026-12-01. Estado: **propuesta para el fundador**, nada decidido. No cambia el sistema.

Sirve para responder tres preguntas:

1. ¿Cuánto me cuesta a mí cada cliente?
2. ¿Cuánto cobro por implementar?
3. ¿Cuánto cobro al mes?

**Todos los números de ejemplo son supuestos** para mostrar el cálculo (marcados con *supuesto*). Se reemplazan por los tuyos en las casillas «Tu valor». Montos en pesos mexicanos, sin IVA.

## 1. El modelo

| Cobro | Cuándo | Qué paga el cliente |
| --- | --- | --- |
| **Implementación** | Una vez, al empezar | Entender su proceso, configurar el sistema, cargar sus datos, preparar equipo, capacitar, piloto, arranque acompañado, documentación e instalar su servidor |
| **Licencia mensual** | Cada mes | Usar el sistema, actualizaciones, respaldos, administración y vigilancia de su servidor, soporte de incidentes |
| **Bolsa de horas** (opcional) | Cuando la compra | Cambios, capacitaciones nuevas, ajustes de proceso, ayuda que no es un incidente |
| **Servidor (VPS)** | Cada mes, directo al proveedor | Lo paga el cliente (decisión del 2026-12-01); recomendado 4 vCPU para unas 20 personas a la vez |

Regla de oro: **la implementación paga tu trabajo de arranque; la licencia paga mantener vivo el sistema y tu ganancia recurrente.** Si la mensualidad solo cubre incidentes, ganas más cuando el cliente tiene problemas y nada cuando todo va bien.

## 2. Paso 1: tu costo por hora

Antes de cualquier precio hay que saber cuánto te cuesta una hora de trabajo.

```text
costo por hora = (sueldo que quieres + gastos fijos del mes) ÷ horas facturables del mes
horas facturables = horas trabajadas × porcentaje que sí se le cobra a un cliente
```

No todas las horas se cobran: ventas, administración, aprender y mejorar el producto no se facturan. Un 50 a 60 % facturable es realista.

| Concepto | Ejemplo (*supuesto*) | Tu valor |
| --- | --- | --- |
| Sueldo mensual que quieres ganar | 60,000 | |
| Gastos fijos del mes (internet, equipo, contador, herramientas, GitHub, dominio, asistentes de IA) | 10,000 | |
| Horas trabajadas al mes | 160 | |
| Porcentaje facturable | 55 % | |
| **Horas facturables** | 88 | |
| **Costo por hora** | (60,000 + 10,000) ÷ 88 = **~795** | |
| Margen sobre el costo | 30 % | |
| **Tarifa por hora que cobras** | 795 × 1.30 = **~1,035** | |

Si contratas a alguien para implementar, haz el mismo cálculo con su sueldo, prestaciones e impuestos (en México el costo real de un empleado suele ser bastante más que su sueldo neto; que lo calcule tu contador).

## 3. Paso 2: precio de la implementación

```text
precio implementación = (horas × tarifa) × (1 + imprevistos) + viáticos
```

### Horas por paquete (*supuesto*, ajústalas con tus primeros clientes)

| Actividad | Básico | Intermedio | Avanzado |
| --- | --- | --- | --- |
| Entrevistas y entender el proceso | 8 | 24 | 50 |
| Configurar almacenes, ubicaciones, roles y ajustes | 8 | 24 | 40 |
| Cargar productos y existencias iniciales | 8 | 16 | 30 |
| Etiquetas y equipo (lectores, impresoras, teléfonos) | 4 | 16 | 30 |
| Capacitación por rol | 8 | 24 | 50 |
| Prueba piloto | 4 | 16 | 40 |
| Arranque acompañado (primeros días en piso) | 8 | 24 | 40 |
| Documentación del proceso del cliente | 4 | 12 | 20 |
| Instalar y asegurar el servidor | 4 | 4 | 4 |
| **Total de horas** | **56** | **160** | **304** |

### Resultado con la tarifa del ejemplo (1,035 por hora, 20 % de imprevistos, sin viáticos)

| | Básico | Intermedio | Avanzado |
| --- | --- | --- | --- |
| Horas × tarifa | 57,960 | 165,600 | 314,640 |
| + 20 % imprevistos | 11,592 | 33,120 | 62,928 |
| **Precio sugerido** | **~70,000** | **~200,000** | **~380,000** |

Los **300,000** que pensabas quedan cerca del Avanzado con estos supuestos. Para el Básico serían demasiado: una empresa que solo quiere inventario no los pagaría.

**Viáticos** (si vas a la planta del cliente): transporte, hospedaje y comida por visita. Cóbralos aparte o súmalos como un monto fijo por visita, nunca dentro de las horas.

### Reglas para que la implementación no te haga perder

- **Documento de alcance firmado:** cuántas visitas, cuántas personas se capacitan, cuántos productos y ubicaciones se cargan, qué procesos se configuran.
- **Lo que no está en el alcance se cotiza aparte** (control de cambios) o se descuenta de una bolsa de horas.
- **Pago en partes** (ejemplo): 50 % al firmar, 30 % al terminar el piloto, 20 % al arrancar.
- **Los datos los entrega el cliente** en la plantilla de importación y a tiempo. Si los entrega tarde o sucios, limpiarlos son horas extra.
- Lleva el registro de horas reales de cada implementación. Con 2 o 3 clientes vas a saber las horas de verdad y ajustas la tabla.

## 4. Paso 3: precio de la licencia mensual

```text
costo mensual por cliente = (horas al mes × costo por hora) + costos directos
precio licencia = costo mensual por cliente ÷ (1 − margen) + aportación al producto
```

### Lo que te cuesta cada cliente al mes (*supuesto*)

| Concepto | Ejemplo | Tu valor |
| --- | --- | --- |
| Administrar su servidor: actualizar, revisar respaldos y salud, alertas | 3 h | |
| Soporte de incidentes incluido | 4 h | |
| Horas incluidas para dudas y ajustes menores | 2 h | |
| **Horas al mes** | 9 h × 795 = **7,155** | |
| Almacenamiento de respaldos (Cloudflare R2; cobra por GB guardado: verificar su precio vigente) | 50 | |
| Correo SMTP (avisos, recuperación de contraseña) | 100 | |
| Otros (monitoreo, herramientas por cliente) | 100 | |
| **Costo mensual por cliente** | **~7,400** | |

### Aportación al producto

Además de cubrir el costo de cada cliente, la licencia debe pagar el desarrollo continuo: mejoras, correcciones de seguridad y funciones nuevas. Si cada mes dedicas, por ejemplo, 40 horas al producto (≈ 31,800 con el costo del ejemplo) y esperas tener 10 clientes, cada uno aporta unos **3,200** al mes.

### Resultado (*supuesto*, margen del 30 %)

| | Básico | Intermedio | Avanzado |
| --- | --- | --- | --- |
| Horas al mes incluidas | 5 | 9 | 16 |
| Costo de esas horas (795) | 3,975 | 7,155 | 12,720 |
| Costos directos | 250 | 250 | 350 |
| Precio para margen 30 % (÷ 0.70) | 6,036 | 10,579 | 18,671 |
| + aportación al producto | 3,200 | 3,200 | 3,200 |
| **Licencia mensual sugerida** | **~9,200** | **~14,000** | **~22,000** |

El Avanzado lleva más horas porque Producción y Calidad generan más dudas y más cambios de proceso.

## 5. Bolsa de horas

| Concepto | Sugerencia |
| --- | --- |
| Precio por hora | Tu tarifa (1,035 en el ejemplo); con descuento al comprar bolsas grandes |
| Bolsas | 10, 20 y 40 horas |
| Vigencia | 3 a 6 meses; lo no usado vence (dilo en el contrato) |
| Qué consume horas | Cambios de proceso, capacitar a personal nuevo, cargar datos otra vez, reportes a la medida, visitas |
| Qué **no** consume horas | Fallas del sistema (eso es soporte incluido en la licencia) |

## 6. Soporte incluido en la licencia

Define con números qué promete cada paquete. La consola ya tiene mesa de ayuda y tiempos de respuesta (SLA) provisionales, a la espera de tus valores reales.

| | Básico | Intermedio | Avanzado |
| --- | --- | --- | --- |
| Canal | Correo y mesa de ayuda | + teléfono en horario laboral | + atención prioritaria |
| Respuesta a algo que detiene la operación | 1 día hábil (*supuesto*) | 4 horas hábiles | 2 horas |
| Horario | Lunes a viernes | Lunes a viernes | Lunes a sábado |

Prometer menos y cumplir vale más que prometer 24 horas sin poder atenderlas.

## 7. Lo que paga el cliente aparte

Díselo desde la cotización para que no haya sorpresas:

- **Servidor (VPS):** recomendado 4 vCPU para unas 20 personas usando la app a la vez; con 2 vCPU solo si son pocas. El precio depende del proveedor: cotízalo y ponlo en la propuesta.
- **Equipo de piso:** lectores USB, teléfonos Android con Chrome (el escaneo con cámara funciona ahí, no en iPhone), impresoras de etiquetas.
- **Dominio propio**, si lo quiere (si no, funciona con la dirección del servidor).
- **Internet** en el almacén con cobertura donde se trabaja.

## 8. Ejemplo completo: un cliente Intermedio el primer año (*supuesto*)

| Concepto | Monto |
| --- | --- |
| Implementación | 200,000 |
| Licencia 12 meses × 14,000 | 168,000 |
| Bolsa de 20 horas | 20,700 |
| **Ingreso del primer año** | **388,700** |
| Tu costo: 160 h de implementación + 9 h × 12 meses + 20 h de bolsa = 288 h × 795 | 228,960 |
| Costos directos 12 × 250 | 3,000 |
| **Ganancia del primer año** | **~156,700** |
| Desde el segundo año, al mes: 14,000 − 7,405 | ~6,600 |

Del segundo año en adelante el cliente ya no paga implementación. Por eso la licencia tiene que dejarte ganancia por sí sola.

## 9. Lo que falta

| Pendiente | Quién |
| --- | --- |
| Tus valores reales en las casillas de los pasos 1, 3 y 4 | Fundador |
| Qué módulos van en cada paquete (propuesta: Básico = Inventario; Intermedio = + Compras + Almacén avanzado; Avanzado = todo) | Fundador |
| Límites de cada paquete (usuarios, almacenes, productos) y precio de cada extra | Fundador |
| Comparar con lo que cobran otros WMS en México (implementación y licencia) | Primera búsqueda en `PRECIOS_MERCADO.md`; faltan cotizaciones reales |
| Contratos de implementación y de licencia, IVA, facturación, pesos o dólares | Contador y abogado |
| Actualizar `/precios` y los términos cuando se decida (el sitio mostraría la licencia y «Implementación según cotización») | Paso propio, después de decidir |

Con 2 o 3 clientes reales conviene revisar este documento: horas reales de implementación, horas reales de soporte al mes y cuántos clientes atiende una persona.
