import type { Metadata } from "next";

import { Button } from "@/components/ui/button";

import { SITE } from "../content";
import { CtaBand, PageHero, Spread } from "../sections";

export const metadata: Metadata = {
  title: "Nosotros",
  description:
    "WARESYS hace software de almacén para empresas que mueven mercancía, de cualquier giro. Hecho en México.",
};

const PRINCIPLES = [
  {
    title: "Claro antes que completo",
    text: "Cada pantalla responde una pregunta del día a día. Si algo necesita manual para entenderse, lo rediseñamos.",
  },
  {
    title: "El historial no se borra",
    text: "Un error se corrige con otro movimiento, nunca borrando el anterior. Así el inventario siempre se puede explicar.",
  },
  {
    title: "Tus datos son tuyos",
    text: "Exportas catálogo, existencias y movimientos cuando quieras. Si dejas el servicio, te llevas todo.",
  },
  {
    title: "Seguro desde el inicio",
    text: "Verificación en dos pasos, permisos por rol y una bitácora de cambios. Revisamos la seguridad en cada etapa.",
  },
];

export default function AboutPage() {
  return (
    <>
      <PageHero title="Hacemos software de almacén para empresas que mueven mercancía">
        WARESYS es un sistema de gestión de almacenes hecho en México. Empezó
        con una pregunta de almacén que nadie podía contestar sin ir a contar:
        «¿cuánto me queda y dónde está?».
      </PageHero>

      <Spread title="Por qué existe">
        <div className="max-w-2xl space-y-5 text-lg text-pretty text-muted-foreground">
          <p className="text-foreground">
            Muchas empresas reciben por tarima, surten por pieza, guardan en
            varios almacenes y llevan todo en una hoja de cálculo que alguien
            olvidó actualizar.
          </p>
          <p>
            Los sistemas grandes son caros y tardan meses en implementarse. Los
            pequeños no entienden que una caja trae cien piezas ni que un pedido
            llega en partes.
          </p>
          <p>
            WARESYS cubre ese hueco. Hace bien lo esencial del almacén, se le
            agregan Compras, Producción y Calidad cuando tu empresa los
            necesita, y se ajusta a tu forma de trabajar en lugar de pedirte que
            la cambies.
          </p>
        </div>
      </Spread>

      <Spread className="border-t bg-card/60" title="Cómo trabajamos">
        <dl>
          {PRINCIPLES.map(({ title, text }) => (
            <div
              key={title}
              className="grid gap-x-8 gap-y-2 border-t py-5 first:border-t-0 first:pt-0 sm:grid-cols-[2fr_3fr]"
            >
              <dt className="site-display text-lg leading-snug font-bold">
                {title}
              </dt>
              <dd className="text-pretty text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
      </Spread>

      <Spread
        id="contacto"
        title="Contacto"
        intro="Dudas, una demostración o un plan a la medida de tu operación."
      >
        <Button asChild size="lg">
          <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
        </Button>
      </Spread>

      <CtaBand />
    </>
  );
}
