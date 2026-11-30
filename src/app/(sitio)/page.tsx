import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { WarehouseSceneDelivery } from "@/components/warehouse-scene-art";

import { formatMoney, TIER_PRICES } from "./content";
import { LocationDemo, OrderDemo, PresentationDemo, ScanDemo } from "./demos";
import { HeroScene } from "./hero-scene";
import { CtaBand, Section, Spread } from "./sections";
import { Story, type StoryStep } from "./story";
import { StoryScene } from "./story-scene";

export const metadata: Metadata = {
  title: {
    absolute:
      "WARESYS · Software de almacén para empresas que mueven mercancía",
  },
  description:
    "WARESYS registra cada entrada, cada salida y cada cambio de lugar de tu almacén: sabes cuánto tienes, en qué estante está y quién lo movió.",
};

/** What goes wrong in a warehouse run on paper or a spreadsheet, and the fix. */
const PROBLEMS = [
  {
    problem: "El inventario no cuadra",
    fix: "Cada entrada, salida y cambio de lugar queda con quién lo hizo, cuándo y por qué.",
  },
  {
    problem: "Se acaba un producto y nadie avisó",
    fix: "Cada producto tiene su mínimo. Al llegar a él, aparece en la sugerencia de compra.",
  },
  {
    problem: "Nadie sabe dónde quedó",
    fix: "Buscas el producto y ves en qué zona, pasillo y estante está, y cuánto hay ahí.",
  },
  {
    problem: "Cada quien trabaja a su manera",
    fix: "Cada persona ve en su teléfono las tareas que le tocan, y quien supervisa ve lo que falta.",
  },
  {
    problem: "Sale un pedido incompleto o equivocado",
    fix: "Cada pieza se escanea al empacar, antes de que el pedido salga.",
  },
];

/** The day of one box, in the order it happens. */
const STORY: StoryStep[] = [
  {
    title: "Recibir",
    text: "Contra la orden de compra, completa o en partes, con su lote o su número de serie.",
    doc: "Recepción OC-0042",
    record: "3 cajas × 100 = 300 piezas · lote L-2291",
  },
  {
    title: "Acomodar",
    text: "El sistema recomienda el lugar y crea la tarea para quien maneja el montacargas.",
    doc: "Tarea T-0118",
    record: "Acomodo en A-02-01, lugar recomendado",
  },
  {
    title: "Surtir",
    text: "Al liberar un pedido nacen las tareas de surtido. Lo que caduca antes sale antes.",
    doc: "Pedido PS-0012",
    record: "24 piezas de A-02-01 · lote L-2291",
  },
  {
    title: "Empacar",
    text: "Cada pieza se escanea al entrar a su bulto: sale lo que se pidió.",
    doc: "Empaque PS-0012",
    record: "24 de 24 piezas verificadas · 1 bulto",
  },
  {
    title: "Despachar",
    text: "El embarque junta los pedidos listos, con transportista y hoja impresa.",
    doc: "Embarque EM-0007",
    record: "Despachado · rastreo hasta el lote",
  },
];

const OUTBOUND_STEPS = ["Liberado", "Surtido", "Empacado", "Despachado"];

/** Who it is for, by what each kind of company moves. */
const COMPANIES = [
  {
    who: "Comercios con bodega",
    what: "Existencias por ubicación, mínimos y conteos.",
    uses: "Inventario",
  },
  {
    who: "Distribuidoras y mayoristas",
    what: "Pedidos, surtido, empaque verificado, embarques y compras.",
    uses: "Inventario y Compras",
  },
  {
    who: "Proveedores de materia prima",
    what: "Lotes, caducidad y rastreo de cada entrega.",
    uses: "Inventario y Compras",
  },
  {
    who: "Fabricantes",
    what: "Recetas, órdenes de producción e inspección de lo producido.",
    uses: "Inventario, Producción y Calidad",
  },
];

const START = [
  {
    title: "Sube tu Excel",
    text: "Importa tu catálogo y tus existencias desde el archivo que ya usas.",
  },
  {
    title: "Registra lo que entra y sale",
    text: "Por caja o por pieza, con un lector de código de barras o la cámara de un teléfono Android.",
  },
  {
    title: "Reparte el trabajo",
    text: "Invita a tu equipo, cada quien con su rol.",
  },
];

export default function LandingPage() {
  const from = TIER_PRICES[0]!;
  const modules = [
    {
      name: "Inventario",
      text: "Almacenes, ubicaciones y tareas, de recibir a despachar.",
      price: `Desde ${formatMoney(from.inventory)} al mes`,
    },
    {
      name: "Compras",
      text: "Proveedores, órdenes y recepciones.",
      price: `Desde ${formatMoney(from.purchasing)} al mes`,
    },
    {
      name: "Producción",
      text: "Recetas y órdenes de producción.",
      price: `${formatMoney(from.production)} al mes`,
    },
    {
      name: "Calidad",
      text: "Inspección y defectos. Va junto con Producción.",
      price: `${formatMoney(from.quality)} al mes`,
    },
  ];

  return (
    <>
      {/* Hero: the name, then what it is and for whom in one line */}
      <section className="border-b">
        <div className="mx-auto max-w-6xl px-4 pt-8 pb-12 sm:px-6 lg:pt-10 lg:pb-14">
          <h1>
            <span className="block text-[clamp(2.6rem,14vw,10.5rem)] leading-[0.86] font-black tracking-[-0.02em] [font-stretch:125%]">
              WARESYS
            </span>
            <span className="mt-4 block max-w-3xl text-2xl leading-tight font-bold tracking-tight text-balance sm:text-3xl lg:mt-6 lg:text-4xl">
              Software de almacén para empresas que mueven mercancía
            </span>
          </h1>
          <div className="mt-8 grid items-start gap-x-12 gap-y-8 lg:grid-cols-[5fr_7fr]">
            <div>
              <p className="max-w-md text-xl leading-snug text-pretty text-muted-foreground">
                Sabes cuánto tienes, en qué estante está y quién lo movió, sin
                ir a contar.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg">
                  <Link href="/registro">Crear cuenta</Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/funciones">Ver funciones</Link>
                </Button>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                Desde {formatMoney(from.inventory)} al mes.
              </p>
            </div>
            <div className="lg:-mt-24">
              <HeroScene>
                <WarehouseSceneDelivery className="aspect-[48/34] w-full" />
              </HeroScene>
            </div>
          </div>
        </div>
      </section>

      {/* What it solves */}
      <Spread title="Lo que deja de pasar en tu almacén">
        <dl>
          {PROBLEMS.map(({ problem, fix }) => (
            <div
              key={problem}
              className="grid gap-x-8 gap-y-2 border-t py-5 first:border-t-0 first:pt-0 sm:grid-cols-[2fr_3fr]"
            >
              <dt className="site-display text-lg leading-snug font-bold">
                {problem}
              </dt>
              <dd className="text-pretty text-muted-foreground">{fix}</dd>
            </div>
          ))}
        </dl>
      </Spread>

      {/* What it does: one box through the warehouse */}
      <Section className="border-t pb-8 sm:pb-10">
        <div className="max-w-2xl">
          <h2 className="text-3xl leading-[1.05] font-bold tracking-tight text-balance sm:text-4xl">
            Sigue una caja, de la puerta al camión
          </h2>
          <p className="mt-4 text-lg text-pretty text-muted-foreground">
            Cada paso es una tarea para alguien de tu equipo.
          </p>
        </div>
        <div className="mt-6 lg:mt-2">
          <Story steps={STORY}>
            <StoryScene className="w-full" />
          </Story>
        </div>
      </Section>

      {/* Details that matter with real goods */}
      <Section className="border-t">
        <h2 className="max-w-3xl text-3xl leading-[1.05] font-bold tracking-tight text-balance sm:text-4xl">
          Compras por caja, sacas por pieza. WARESYS hace la cuenta.
        </h2>
        <div className="mt-10 grid gap-4 md:grid-cols-6">
          <FeatureCard
            className="md:col-span-4"
            title="Presentaciones"
            text="Cajas, paquetes o rollos con su contenido. Capturas como llega la mercancía y el saldo queda en piezas, kilos o metros."
          >
            <PresentationDemo />
          </FeatureCard>
          <FeatureCard
            className="md:col-span-2"
            title="Lector o cámara"
            text="Con cualquier lector USB o Bluetooth que escriba como teclado, o con la cámara de un teléfono Android."
          >
            <ScanDemo />
          </FeatureCard>
          <FeatureCard
            className="md:col-span-2"
            title="Ubicaciones"
            text="Cada existencia sabe en qué zona, pasillo y estante está."
          >
            <LocationDemo />
          </FeatureCard>
          <FeatureCard
            className="md:col-span-4"
            title="Del pedido al camión"
            text="Libera el pedido y el sistema arma las tareas de surtido; luego se verifica al empacar y sale en un embarque con su hoja."
          >
            <OrderDemo steps={OUTBOUND_STEPS} />
          </FeatureCard>
        </div>
      </Section>

      {/* Who it is for */}
      <Spread
        title="Para quién es"
        intro="Desde quien surte materia prima hasta quien fabrica."
      >
        <ul>
          {COMPANIES.map(({ who, what, uses }) => (
            <li
              key={who}
              className="grid gap-x-8 gap-y-1 border-t py-5 first:border-t-0 first:pt-0 sm:grid-cols-[2fr_3fr]"
            >
              <p className="site-display text-lg leading-snug font-bold">
                {who}
              </p>
              <div>
                <p className="text-pretty text-muted-foreground">{what}</p>
                <p className="mt-1.5 text-sm font-medium">{uses}</p>
              </div>
            </li>
          ))}
        </ul>
      </Spread>

      {/* Modules and price */}
      <Spread
        className="border-t bg-card/60"
        title="Pagas por lo que usas"
        intro="Inventario es la base. Lo demás se agrega cuando lo necesitas."
      >
        <ul>
          {modules.map(({ name, text, price }) => (
            <li
              key={name}
              className="grid gap-x-8 gap-y-1 border-t py-5 first:border-t-0 first:pt-0 sm:grid-cols-[1fr_2fr_auto]"
            >
              <p className="site-display text-lg leading-snug font-bold">
                {name}
              </p>
              <p className="text-pretty text-muted-foreground">{text}</p>
              <p className="font-medium tabular-nums sm:text-right">{price}</p>
            </li>
          ))}
        </ul>
        <Button asChild variant="outline" className="mt-6">
          <Link href="/precios">Ver precios por tamaño de catálogo</Link>
        </Button>
      </Spread>

      {/* How to start */}
      <Spread title="Empiezas con el Excel que ya tienes">
        <ol>
          {START.map(({ title, text }, index) => (
            <li
              key={title}
              className="grid grid-cols-[2.5rem_1fr] gap-x-4 border-t py-5 first:border-t-0 first:pt-0"
            >
              <span className="site-display text-2xl leading-none font-extrabold tabular-nums">
                {index + 1}
              </span>
              <div>
                <h3 className="text-lg leading-snug font-bold">{title}</h3>
                <p className="mt-1.5 max-w-xl text-pretty text-muted-foreground">
                  {text}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Spread>

      <CtaBand />
    </>
  );
}

function FeatureCard({
  title,
  text,
  className,
  children,
}: {
  title: string;
  text: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <article
      className={`flex flex-col justify-between gap-8 rounded-lg border bg-card p-6 ${className ?? ""}`}
    >
      <div className="min-h-24">{children}</div>
      <div>
        <h3 className="text-lg font-bold">{title}</h3>
        <p className="mt-1.5 text-muted-foreground">{text}</p>
      </div>
    </article>
  );
}
