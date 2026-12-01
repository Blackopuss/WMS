const WIDTH = 300;
const HEIGHT = 60;
export function Sparkline({
  points,
}: {
  points: { at: Date; value: number }[];
}) {
  const first = points[0]!.at.getTime();
  const last = points.at(-1)!.at.getTime();
  const span = Math.max(last - first, 1);
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const range = high - low;
  const path = points
    .map((point, index) => {
      const x = ((point.at.getTime() - first) / span) * WIDTH;
      const y =
        range === 0
          ? HEIGHT / 2
          : HEIGHT - 2 - ((point.value - low) / range) * (HEIGHT - 4);
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="h-16 w-full text-primary"
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
