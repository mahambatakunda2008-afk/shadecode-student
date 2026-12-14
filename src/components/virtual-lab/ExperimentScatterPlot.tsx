"use client";

export interface ExperimentPlotPoint {
  x: number;
  y: number;
  label?: string;
}

interface ExperimentScatterPlotProps {
  points: ExperimentPlotPoint[];
  xLabel: string;
  yLabel: string;
  referenceY?: number;
  connectPoints?: boolean;
  ariaLabel: string;
}

/** Lightweight, offline-safe SVG plot shared by Virtual Lab investigations. */
export default function ExperimentScatterPlot({
  points,
  xLabel,
  yLabel,
  referenceY,
  connectPoints = false,
  ariaLabel,
}: ExperimentScatterPlotProps) {
  const valid = points.filter(point => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (valid.length === 0) {
    return <div className="mt-4 rounded-lg bg-[var(--surface-2)] p-6 text-center text-xs text-[var(--muted-foreground)]">Record a measurement to build your graph.</div>;
  }

  const width = 420;
  const height = 250;
  const left = 62;
  const right = 18;
  const top = 18;
  const bottom = 54;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const rawMinX = Math.min(...valid.map(point => point.x));
  const rawMaxX = Math.max(...valid.map(point => point.x));
  const rawMinY = Math.min(...valid.map(point => point.y), ...(referenceY === undefined ? [] : [referenceY]));
  const rawMaxY = Math.max(...valid.map(point => point.y), ...(referenceY === undefined ? [] : [referenceY]));
  const xPadding = rawMinX === rawMaxX ? Math.max(Math.abs(rawMinX) * 0.1, 0.5) : (rawMaxX - rawMinX) * 0.08;
  const yPadding = rawMinY === rawMaxY ? Math.max(Math.abs(rawMinY) * 0.1, 0.5) : (rawMaxY - rawMinY) * 0.1;
  const minX = rawMinX - xPadding;
  const maxX = rawMaxX + xPadding;
  const minY = rawMinY - yPadding;
  const maxY = rawMaxY + yPadding;
  const x = (value: number) => left + ((value - minX) / (maxX - minX)) * plotWidth;
  const y = (value: number) => top + plotHeight - ((value - minY) / (maxY - minY)) * plotHeight;
  const ticks = Array.from({ length: 5 }, (_, index) => minY + ((maxY - minY) * index) / 4);
  const ordered = [...valid].sort((a, b) => a.x - b.x);
  const polyline = ordered.map(point => `${x(point.x)},${y(point.y)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel} className="mt-3 w-full">
      {ticks.map((tick, index) => (
        <g key={index}>
          <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke="currentColor" opacity=".13" />
          <text x={left - 8} y={y(tick) + 3} textAnchor="end" fontSize="10" fill="currentColor" opacity=".75">{tick.toFixed(2)}</text>
        </g>
      ))}
      <path d={`M${left} ${top} V${top + plotHeight} H${width - right}`} fill="none" stroke="currentColor" opacity=".55" />
      {referenceY !== undefined && (
        <line x1={left} x2={width - right} y1={y(referenceY)} y2={y(referenceY)} stroke="currentColor" strokeDasharray="5 4" opacity=".65" />
      )}
      {connectPoints && ordered.length > 1 && <polyline points={polyline} fill="none" stroke="#0ea5e9" strokeWidth="2" strokeLinejoin="round" opacity=".75" />}
      {valid.map((point, index) => (
        <circle key={point.label ?? index} cx={x(point.x)} cy={y(point.y)} r="4.5" fill="#0ea5e9">
          {point.label ? <title>{point.label}</title> : null}
        </circle>
      ))}
      <text x={left + plotWidth / 2} y={height - 12} textAnchor="middle" fontSize="11" fill="currentColor">{xLabel}</text>
      <text x="14" y={top + plotHeight / 2} transform={`rotate(-90 14 ${top + plotHeight / 2})`} textAnchor="middle" fontSize="11" fill="currentColor">{yLabel}</text>
    </svg>
  );
}
