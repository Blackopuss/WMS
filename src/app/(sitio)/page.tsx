import {
  Boxes,
  ClipboardCheck,
  Container,
  Factory,
  FileSpreadsheet,
  ListChecks,
  MapPinned,
  PackageCheck,
  PackageSearch,
  ShoppingCart,
  TrendingDown,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { WarehouseSceneDelivery } from "@/components/warehouse-scene-art";

import { formatMoney, TIER_PRICES } from "./content";
import {
  LocationDemo,
  OrderDemo,
  PresentationDemo,
  ScanDemo,
  StepsPath,
} from "./demos";
import { HeroScene } from "./hero-scene";
import {
  CARD_CLASS,
  CtaBand,
  IconTile,
  Section,
  SectionTitle,
} from "./sections";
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
    icon: PackageSearch,
    problem: "El inventario no cuadra",
    fix: "Cada entrada, salida y cambio de lugar queda con quién lo hizo, cuándo y por qué.",
  },
  {
    icon: TrendingDown,
    problem: "Se acaba un producto y nadie avisó",
    fix: "Cada producto tiene su mínimo. Al llegar a él, aparece en la sugerencia de compra.",
  },
  {
    icon: MapPinned,
    problem: "Nadie sabe dónde quedó",
    fix: "Buscas el producto y ves en qué zona, pasillo y estante está, y cuánto hay ahí.",
  },
  {
    icon: ListChecks,
    problem: "Cada quien trabaja a su manera",
    fix: "Cada persona ve en su teléfono las tareas que le tocan, y quien supervisa ve lo que falta.",
  },
  {
    icon: PackageCheck,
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
    icon: Warehouse,
    who: "Comercios con bodega",
    what: "Existencias por ubicación, mínimos y conteos.",
    uses: "Inventario",
  },
  {
    icon: Truck,
    who: "Distribuidoras y mayoristas",
    what: "Pedidos, surtido, empaque verificado, embarques y compras.",
    uses: "Inventario y Compras",
  },
  {
    icon: Container,
    who: "Proveedores de materia prima",
    what: "Lotes, caducidad y rastreo de cada entrega.",
    uses: "Inventario y Compras",
  },
  {
    icon: Factory,
    who: "Fabricantes",
    what: "Recetas, órdenes de producción e inspección de lo producido.",
    uses: "Inventario, Producción y Calidad",
  },
];

const START = [
  {
    icon: FileSpreadsheet,
    title: "Sube tu Excel",
    text: "Importa tu catálogo y tus existencias desde el archivo que ya usas.",
  },
  {
    icon: Boxes,
    title: "Registra lo que entra y sale",
    text: "Por caja o por pieza, con un lector de código de barras o la cámara de un teléfono Android.",
  },
  {
    icon: Users,
    title: "Reparte el trabajo",
    text: "Invita a tu equipo, cada quien con su rol.",
  },
];

export default function LandingPage() {
  const from = TIER_PRICES[0]!;
  const modules = [
    {
      icon: Boxes,
      name: "Inventario",
      text: "Almacenes, ubicaciones y tareas, de recibir a despachar.",
      price: `Desde ${formatMoney(from.inventory)} al mes`,
    },
    {
      icon: ShoppingCart,
      name: "Compras",
      text: "Proveedores, órdenes y recepciones.",
      price: `Desde ${formatMoney(from.purchasing)} al mes`,
    },
    {
      icon: Factory,
      name: "Producción",
      text: "Recetas y órdenes de producción.",
      price: `${formatMoney(from.production)} al mes`,
    },
    {
      icon: ClipboardCheck,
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
      <Section>
        <SectionTitle title="Lo que deja de pasar en tu almacén" />
        <ul className="mt-12 grid gap-4 md:grid-cols-6">
          {PROBLEMS.map(({ icon, problem, fix }, index) => (
            <li
              key={problem}
              className={`${CARD_CLASS} ${index < 2 ? "md:col-span-3" : "md:col-span-2"}`}
            >
              <IconTile icon={icon} />
              <h3 className="mt-5 text-lg leading-snug font-bold">{problem}</h3>
              <p className="mt-2 text-pretty text-muted-foreground">{fix}</p>
            </li>
          ))}
        </ul>
      </Section>

      {/* What it does: one box through the warehouse */}
      <Section className="bg-card/60 pb-8 sm:pb-10">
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
            <StoryScene className="mx-auto max-h-[36svh] w-full lg:max-h-none" />
          </Story>
        </div>
      </Section>

      {/* Details that matter with real goods */}
      <Section>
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
      <Section className="bg-card/60">
        <SectionTitle title="Para quién es">
          Desde quien surte materia prima hasta quien fabrica.
        </SectionTitle>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COMPANIES.map(({ icon, who, what, uses }) => (
            <li key={who} className={`${CARD_CLASS} flex flex-col`}>
              <IconTile icon={icon} />
              <h3 className="mt-5 text-lg leading-snug font-bold">{who}</h3>
              <p className="mt-2 text-pretty text-muted-foreground">{what}</p>
              <p className="mt-auto pt-4 text-sm font-medium">{uses}</p>
            </li>
          ))}
        </ul>
      </Section>

      {/* Modules and price */}
      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:items-center">
          <div>
            <h2 className="text-3xl leading-[1.05] font-bold tracking-tight text-balance sm:text-4xl">
              Pagas por lo que usas
            </h2>
            <p className="mt-4 max-w-md text-lg text-pretty text-muted-foreground">
              Inventario es la base. Lo demás se agrega cuando lo necesitas.
            </p>
            <Button asChild variant="outline" className="mt-6">
              <Link href="/precios">Ver precios</Link>
            </Button>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {modules.map(({ icon, name, text, price }) => (
              <li
                key={name}
                className="flex items-start gap-4 rounded-2xl border bg-card p-5 shadow-sm"
              >
                <IconTile icon={icon} strong />
                <div>
                  <h3 className="leading-snug font-bold">{name}</h3>
                  <p className="text-sm font-medium tabular-nums">{price}</p>
                  <p className="mt-1 text-sm text-pretty text-muted-foreground">
                    {text}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      {/* How to start */}
      <Section className="bg-card/60">
        <SectionTitle title="Empiezas con el Excel que ya tienes" />
        <div className="relative mt-14">
          <StepsPath />
          <ol className="grid gap-10 md:grid-cols-3">
            {START.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="relative text-center">
                <span className="relative mx-auto grid size-14 place-items-center rounded-2xl border bg-background text-primary shadow-sm">
                  <Icon className="size-6" aria-hidden="true" />
                  <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                    {index + 1}
                  </span>
                </span>
                <h3 className="mt-5 text-lg font-bold">{title}</h3>
                <p className="mx-auto mt-2 max-w-xs text-pretty text-muted-foreground">
                  {text}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </Section>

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
      className={`flex flex-col justify-between gap-8 ${CARD_CLASS} ${className ?? ""}`}
    >
      <div className="min-h-24">{children}</div>
      <div>
        <h3 className="text-lg font-bold">{title}</h3>
        <p className="mt-1.5 text-muted-foreground">{text}</p>
      </div>
    </article>
  );
}
