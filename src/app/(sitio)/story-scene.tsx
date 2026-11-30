import {
  CrateShape,
  ForkliftBody,
  ForkliftForks,
  Rack,
  type Box,
} from "@/components/warehouse-scene-art";

/**
 * The warehouse of the story (WMS-104), from the receiving door on the left
 * to the truck on the right. One box, outlined, goes through it: the
 * `story-*` classes move the pieces according to the `data-step` of the
 * `.story` around it (globals.css). Drawn by the server; without JavaScript
 * it shows the first step.
 */

const SHELVED: Box[] = [
  { x: 262, y: 120, w: 40, h: 30 },
  { x: 308, y: 128, w: 30, h: 22 },
  { x: 360, y: 116, w: 44, h: 34 },
  { x: 264, y: 184, w: 34, h: 26 },
  { x: 342, y: 178, w: 46, h: 32 },
  // The first place of the bottom level stays free: the box goes there.
  { x: 308, y: 238, w: 46, h: 32 },
  { x: 362, y: 246, w: 30, h: 24 },
];
const WAITING: Box[] = [
  { x: 18, y: 276, w: 30, h: 26 },
  { x: 52, y: 270, w: 30, h: 32 },
];
/** The box of the story, where the forklift picks it up. */
const CRATE: Box = { x: 162, y: 276, w: 34, h: 26 };

export function StoryScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 96 640 240" className={className} role="presentation">
      <defs>
        <linearGradient id="story-floor-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--scene-floor)" stopOpacity="1" />
          <stop offset="1" stopColor="var(--scene-floor)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect
        x={0}
        y={300}
        width={640}
        height={36}
        fill="url(#story-floor-fade)"
      />
      {Array.from({ length: 10 }, (_, i) => (
        <rect
          key={i}
          x={12 + i * 64}
          y={328}
          width={34}
          height={3}
          rx={1.5}
          fill="var(--scene-beam)"
          opacity={0.55}
        />
      ))}

      {/* Receiving door, with what came in the same delivery */}
      <rect
        x={8}
        y={170}
        width={84}
        height={134}
        rx={2}
        fill="none"
        stroke="var(--scene-rack)"
        strokeWidth={4}
      />
      {[186, 200, 214].map((y) => (
        <rect
          key={y}
          x={12}
          y={y}
          width={76}
          height={3}
          fill="var(--scene-rack)"
          opacity={0.45}
        />
      ))}
      {WAITING.map((box) => (
        <CrateShape key={box.x} box={box} />
      ))}

      <Rack x={250} />
      {SHELVED.map((box) => (
        <CrateShape key={`${box.x}-${box.y}`} box={box} />
      ))}
      <rect
        className="story-slot"
        x={259}
        y={241}
        width={40}
        height={30}
        rx={4}
        fill="none"
        stroke="var(--primary)"
        strokeWidth={2}
        strokeDasharray="5 4"
      />

      {/* Picking cart */}
      <rect
        x={438}
        y={296}
        width={52}
        height={5}
        rx={1}
        fill="var(--scene-forklift-dark)"
      />
      <rect
        x={488}
        y={262}
        width={4}
        height={38}
        rx={1}
        fill="var(--scene-forklift-dark)"
      />
      {[449, 479].map((cx) => (
        <circle
          key={cx}
          cx={cx}
          cy={309}
          r={6}
          fill="var(--scene-forklift-dark)"
        />
      ))}

      {/* Packing table with its scanner */}
      <rect
        x={503}
        y={270}
        width={58}
        height={6}
        rx={1}
        fill="var(--scene-rack)"
      />
      {[508, 552].map((x) => (
        <rect
          key={x}
          x={x}
          y={276}
          width={4}
          height={44}
          fill="var(--scene-rack)"
        />
      ))}
      <rect
        x={556}
        y={224}
        width={4}
        height={46}
        fill="var(--scene-forklift-dark)"
      />
      <rect
        x={538}
        y={220}
        width={22}
        height={8}
        rx={2}
        fill="var(--scene-forklift-dark)"
      />

      {/* Truck that takes it away */}
      <rect
        x={590}
        y={204}
        width={90}
        height={88}
        rx={3}
        fill="var(--scene-floor)"
        stroke="var(--scene-rack)"
        strokeWidth={4}
      />
      <circle cx={624} cy={307} r={12} fill="var(--scene-forklift-dark)" />
      <circle cx={624} cy={307} r={4.5} fill="var(--scene-floor)" />

      <g transform="translate(96 0)">
        <g className="story-truck">
          <g className="story-lift">
            <ForkliftForks />
          </g>
          <ForkliftBody />
        </g>
      </g>

      <g className="story-crate">
        <CrateShape box={CRATE} />
        <rect
          x={CRATE.x - 3}
          y={CRATE.y - 3}
          width={CRATE.w + 6}
          height={CRATE.h + 6}
          rx={5}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={2}
        />
      </g>
      <rect
        className="story-beam"
        x={529}
        y={228}
        width={3}
        height={44}
        fill="var(--destructive)"
      />
    </svg>
  );
}
