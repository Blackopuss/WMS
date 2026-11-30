# ADR 0022: Sitio público con three.js y anime.js

- **Estado:** aceptada.
- **Fecha:** 2026-10-16.

## Contexto

El fundador pidió el sitio público, adelantando parte de BIL-15:
- inicio;
- funciones;
- precios;
- nosotros;
- aviso de privacidad;
- términos.

Lo quiere muy dinámico, hecho con anime.js y three.js, y con la estética de la app. Mientras no haya servidor (BAS-09..11) no se puede avanzar a PIL.

## Decisión

- **Dependencias (versiones exactas, `npm audit` sin hallazgos nuevos):**
  - `three` 0.186.1 y `@types/three` 0.186.0 (esta última de desarrollo).
  - `animejs` 4.5.0.
- **Ubicación:** las páginas viven en `src/app/(sitio)/` y son Server Components con su propio encabezado y pie.
  - `/` deja de redirigir a `/inicio`.
  - Con cookie de sesión, el encabezado ofrece «Ir a mi almacén».
- **three.js:** solo se usa en el hero (`warehouse-3d.ts`).
  - Se carga con `import()` después de pintar la página, así que no entra en el paquete de las demás.
  - Los colores salen de los tokens `--scene-*` y siguen el tema.
  - No dibuja si el lienzo está fuera de pantalla o la pestaña oculta.
  - Con «reducir movimiento» se dibuja una sola vez, quieta y completa.
  - Sin WebGL se muestra la ilustración 2D (`WarehouseScene`).
- **anime.js:** se usa en tres lugares:
  - apariciones al hacer scroll y contadores (`SiteMotion`, con `data-reveal` y `data-count`);
  - demostraciones en bucle de las tarjetas (`demos.tsx`);
  - la calculadora de precios.
- **Reglas de animación:**
  - El contenido se ve sin JavaScript: solo se oculta, justo antes de animarlo, lo que está debajo de la pantalla.
  - El hero entra con CSS para no parpadear.
- **Pendientes del fundador:** todo está en `content.ts`.
  - Correo de contacto.
  - Razón social.
  - Precios de lanzamiento. Son una propuesta: FUN-06 no está aprobada y la página lo dice.
  - Los textos legales son borradores marcados como tales, hasta la revisión profesional (PIL-08).

## Consecuencias

- La app (`motion`) y el sitio (anime.js) usan bibliotecas de animación distintas. anime.js no entra en las pantallas de la app.
- Una sección pública nueva se agrega a `SITE_NAV`/`FOOTER_LINKS` y no va en `PROTECTED` de `proxy.ts`.
- Los precios mostrados no son los que cobra el sistema. Cuando existan planes publicados (`plan_offer`), la página debe leerlos de ahí (BIL-15).

## Actualización 2026-11-30 (WMS-102, WMS-103 y WMS-104)

Pedido del fundador: el nombre comercial es WARESYS, la animación del
montacargas debe verse en todo navegador y el sitio no debe parecer hecho con
IA.

- **Nombre.** El sitio y la app dicen WARESYS. «WMS» queda para lo interno
  (IDs de pasos, bases, archivos).
- **Animación del inicio.** El almacén 3D se monta donde haya WebGL, también
  sin aceleración gráfica: ahí dibuja con un pixel por pixel y 30 cuadros por
  segundo. Reemplaza la decisión de WMS-77 de cargarlo solo con tarjeta
  gráfica por hardware, que dejaba el dibujo quieto en navegadores con la
  aceleración apagada o bloqueada (el Edge del fundador). Sin WebGL, el dibujo
  2D hace la misma entrega con CSS. Costo aceptado: en equipos sin tarjeta
  gráfica el hilo principal trabaja más mientras el inicio está en pantalla.
- **Título.** El `h1` del inicio es «WARESYS» en grande y, dentro del mismo
  `h1`, «Software de almacén para empresas que mueven mercancía»: nombre,
  categoría y cliente. De 14 páginas de productos de inventario revisadas ese
  día, 12 nombran la categoría en el titular.
- **Tipografía.** Archivo (títulos y marca) e IBM Plex Sans (lectura), solo en
  el sitio; la app sigue con Inter. Dos descargas de fuente más en las páginas
  públicas.
- **Composición.** Tarjetas con ícono para lo que resuelve, para quién es,
  módulos y cómo empezar. Se probó primero con filas separadas por líneas y
  el fundador las rechazó ese mismo día. Sin etiqueta sobre los títulos, fondo
  de puntos, filas de números ni apariciones con desvanecido. `SiteMotion` se
  borró; anime.js queda en el 3D, las cuatro demostraciones y el camino de
  los tres pasos.
- **Recorrido con scroll.** Cinco pasos (recibir, acomodar, surtir, empacar,
  despachar) junto a una escena fija que sigue una caja. Unas 2.5 pantallas en
  escritorio. No se secuestra el scroll: `position: sticky` y una lectura de
  posiciones al hacer scroll que solo cambia `data-step` cuando el texto del
  paso ya subió al tercio superior (para que se lea antes de que la escena
  cambie); las piezas se mueven con
  transiciones de `transform` y `opacity`. Con «reducir movimiento» los
  estados cambian sin transición. Se descartaron las animaciones de scroll
  nativas de CSS porque los estados son discretos, y los márgenes de
  `IntersectionObserver` porque se ignoran dentro del marco de otra página.

Pendiente: medir Lighthouse otra vez, llevar el mismo criterio a `/funciones`
y `/precios`, y decidir un color de marca.
