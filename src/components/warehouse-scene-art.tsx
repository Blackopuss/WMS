import { ArrowDownToLine, TriangleAlert } from "lucide-react";

import { cn } from "cn";

/**
 * Drawing of the warehouse illustration, shared by the animated scene of the
 * account screens (`WarehouseScene`) and the still one of the public site's
 * hero (`WarehouseSceneStill`). No client code and no motion here: the
 * still scene does not download motion (ADR 0080). Decorative: hidden from
 * screen readers.
 */

export type Box = { x: number; y: number; w: number; h: number };

// Two racks with three levels each (beam tops at y = 150, 210, 270).
const RACKS = [40, 270];
const LEVELS = [150, 210, 270];
const BOXES: Box[] = [
  { x: 52, y: 120, w: 40, h: 30 },
  { x: 98, y: 128, w: 30, h: 22 },
  { x: 150, y: 116, w: 44, h: 34 },
  { x: 54, y: 184, w: 34, h: 26 },
  { x: 132, y: 178, w: 46, h: 32 },
  { x: 60, y: 238, w: 46, h: 32 },
  { x: 112, y: 246, w: 30, h: 24 },
  { x: 282, y: 122, w: 38, h: 28 },
  { x: 326, y: 116, w: 34, h: 34 },
  { x: 380, y: 126, w: 40, h: 24 },
  { x: 284, y: 180, w: 48, h: 30 },
  { x: 372, y: 186, w: 36, h: 24 },
  { x: 292, y: 240, w: 36, h: 30 },
  { x: 334, y: 246, w: 30, h: 24 },
  { x: 378, y: 236, w: 44, h: 34 },
];

/** One box on a rack, drawn at its place. */
export function CrateShape({ box }: { box: Box }) {
  return (
    <>
      <rect
        x={box.x}
        y={box.y}
        width={box.w}
        height={box.h}
        rx={3}
        fill="var(--scene-box)"
      />
      <rect
        x={box.x}
        y={box.y + box.h - 6}
        width={box.w}
        height={6}
        rx={2}
        fill="var(--scene-box-shade)"
      />
      <rect
        x={box.x + box.w / 2 - 4}
        y={box.y}
        width={8}
        height={box.h - 6}
        fill="var(--scene-tape)"
        opacity={0.85}
      />
    </>
  );
}

/** One rack, seen from the front: two uprights and three beams. */
export function Rack({ x }: { x: number }) {
  return (
    <g>
      {[x, x + 164].map((ux) => (
        <rect
          key={ux}
          x={ux}
          y={96}
          width={6}
          height={204}
          rx={2}
          fill="var(--scene-rack)"
        />
      ))}
      {LEVELS.map((y) => (
        <rect
          key={y}
          x={x}
          y={y}
          width={170}
          height={7}
          rx={2}
          fill="var(--scene-beam)"
        />
      ))}
    </g>
  );
}

/** The box a forklift carries, on its forks at floor height. */
export function ForkliftLoad() {
  return (
    <>
      <rect
        x={66}
        y={276}
        width={34}
        height={26}
        rx={3}
        fill="var(--scene-box)"
      />
      <rect x={79} y={276} width={8} height={20} fill="var(--scene-tape)" />
    </>
  );
}

/** The forks: the part of the forklift that goes up and down. */
export function ForkliftForks() {
  return (
    <rect
      x={60}
      y={302}
      width={44}
      height={4}
      rx={1}
      fill="var(--scene-forklift-dark)"
    />
  );
}

/** Mast, body, cabin and wheels. */
export function ForkliftBody() {
  return (
    <>
      <rect
        x={56}
        y={256}
        width={6}
        height={52}
        rx={2}
        fill="var(--scene-forklift-dark)"
      />
      <rect
        x={4}
        y={286}
        width={54}
        height={24}
        rx={5}
        fill="var(--scene-forklift)"
      />
      <path
        d="M14 286 V262 a4 4 0 0 1 4 -4 H40 a4 4 0 0 1 4 4 V286"
        fill="none"
        stroke="var(--scene-forklift-dark)"
        strokeWidth={4}
        strokeLinejoin="round"
      />
      <rect
        x={0}
        y={290}
        width={8}
        height={14}
        rx={2}
        fill="var(--scene-forklift-dark)"
      />
      {[18, 48].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={312} r={9} fill="var(--scene-forklift-dark)" />
          <circle cx={cx} cy={312} r={3.5} fill="var(--scene-floor)" />
        </g>
      ))}
    </>
  );
}

/** Forklift drawing, positioned at the origin of its group. */
export function ForkliftShape() {
  return (
    <>
      <ForkliftLoad />
      <ForkliftForks />
      <ForkliftBody />
    </>
  );
}

/** Classes of a floating card over the scene. */
export const FLOATING_CARD_CLASS =
  "absolute flex items-center gap-3 rounded-xl border bg-card/95 px-3.5 py-2.5 text-sm shadow-lg backdrop-blur";

type CardProps = {
  className: string;
  delay: number;
  children: React.ReactNode;
};

/**
 * The scene with its moving parts given by the caller: still pieces for the
 * hero, motion pieces for the account screens.
 */
export function SceneArt({
  className,
  Crate,
  Forklift,
  Card,
}: {
  className?: string;
  Crate: (props: { box: Box; index: number }) => React.ReactNode;
  Forklift: () => React.ReactNode;
  Card: (props: CardProps) => React.ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn("@container relative select-none", className)}
    >
      <svg viewBox="0 0 480 340" className="h-full w-full" role="presentation">
        <defs>
          <linearGradient id="scene-floor-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--scene-floor)" stopOpacity="1" />
            <stop offset="1" stopColor="var(--scene-floor)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Floor with lane markings */}
        <rect
          x={0}
          y={300}
          width={480}
          height={40}
          fill="url(#scene-floor-fade)"
        />
        {Array.from({ length: 8 }, (_, i) => (
          <rect
            key={i}
            x={10 + i * 62}
            y={326}
            width={34}
            height={3}
            rx={1.5}
            fill="var(--scene-beam)"
            opacity={0.55}
          />
        ))}
        {RACKS.map((x) => (
          <Rack key={x} x={x} />
        ))}
        {BOXES.map((box, i) => (
          <Crate key={i} box={box} index={i} />
        ))}
        <Forklift />
      </svg>

      <>
        <Card className="top-[6%] left-[4%] @max-md:hidden" delay={1.1}>
          <span className="grid size-8 place-items-center rounded-lg bg-success/15 text-success">
            <ArrowDownToLine className="size-4" />
          </span>
          <span>
            <span className="block font-medium">Entrada registrada</span>
            <span className="block text-muted-foreground tabular-nums">
              3 cajas × 100 = 300 pzas
            </span>
          </span>
        </Card>
        <Card className="top-[2%] right-[2%]" delay={1.6}>
          <span className="grid size-8 place-items-center rounded-lg bg-warning/15 text-warning">
            <TriangleAlert className="size-4" />
          </span>
          <span>
            <span className="block font-medium">Existencia baja</span>
            <span className="block text-muted-foreground tabular-nums">
              Artículo A-1024 · 12 pzas
            </span>
          </span>
        </Card>
      </>
    </div>
  );
}

function StillCrate({ box }: { box: Box; index: number }) {
  return (
    <g>
      <CrateShape box={box} />
    </g>
  );
}

function StillForklift() {
  return (
    <g transform="translate(150 0)">
      <ForkliftShape />
    </g>
  );
}

function StillCard({ className, children }: CardProps) {
  return <div className={cn(FLOATING_CARD_CLASS, className)}>{children}</div>;
}

/**
 * Forklift of the public site's hero. Parked with its load while the scene
 * is still; when an ancestor carries `data-delivery="on"` (the browser has
 * no WebGL, so the 3D warehouse never takes over) it drives in, lifts the
 * box onto the empty place of the first rack and backs out, over and over.
 * CSS only (`hero-*` in globals.css): no script, off with reduced motion.
 */
function DeliveryForklift() {
  return (
    <>
      <g className="hero-delivered">
        <g transform="translate(96 -32)">
          <ForkliftLoad />
        </g>
      </g>
      <g className="hero-truck">
        <g className="hero-lift">
          <g className="hero-load">
            <ForkliftLoad />
          </g>
          <ForkliftForks />
        </g>
        <ForkliftBody />
      </g>
    </>
  );
}

/**
 * The finished scene with nothing moving: for places where it stands in for
 * something else (the 3D hero of the public site) and should not keep the
 * main thread busy nor download motion.
 */
export function WarehouseSceneStill({ className }: { className?: string }) {
  return (
    <SceneArt
      className={className}
      Crate={StillCrate}
      Forklift={StillForklift}
      Card={StillCard}
    />
  );
}

/** The hero's 2D scene: still, or delivering a box (see `DeliveryForklift`). */
export function WarehouseSceneDelivery({ className }: { className?: string }) {
  return (
    <SceneArt
      className={className}
      Crate={StillCrate}
      Forklift={DeliveryForklift}
      Card={StillCard}
    />
  );
}
