import { useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactElement, RefObject } from "react";

import type { I18n } from "@/i18n";
import { useI18n } from "@/i18n/provider";

/**
 * The charts of the sizing screens: hand-written SVG, no library, no measuring. Each one draws in a
 * fixed user-space of 720 units and lets CSS scale it to the width of its card, so a chart is
 * responsive without a single layout effect; `height` sets the aspect ratio. Every chart is a
 * `role="img"` with a `<title>` and an `aria-label`, and every gradient id comes from `useId` so two
 * charts on one page never share a paint server.
 *
 * Four of them answer the pointer, a finger and the arrow keys through one shared cursor
 * (`useChartCursor`) and one shared floating legend (`ChartTooltip`); the two others answer a plain
 * hover with `<title>` children. Nothing is measured while rendering, so the server markup and the
 * first client render always agree.
 */

/* The Tailwind palette, spelled out: an SVG gradient stop and a stroke need a real colour. */
const AMBER_300 = "#fcd34d";
const AMBER_400 = "#fbbf24";
const ORANGE_500 = "#f97316";
const SLATE_300 = "#cbd5e1";
const SLATE_400 = "#94a3b8";
const SLATE_500 = "#64748b";
const SLATE_700 = "#334155";
const SLATE_950 = "#020617";
const EMERALD_400 = "#34d399";
const SKY_400 = "#38bdf8";
const VIOLET_400 = "#a78bfa";
const ROSE_400 = "#fb7185";

/** Appends an alpha channel to a six-digit hex colour. */
const alpha = (hex: string, opacity: number): string =>
  `${hex}${Math.round(Math.min(1, Math.max(0, opacity)) * 255)
    .toString(16)
    .padStart(2, "0")}`;

const GRID_STROKE = alpha(SLATE_700, 0.8);
const AXIS_TEXT = SLATE_500;
const VALUE_TEXT = SLATE_400;
const PANEL_BACKGROUND = SLATE_950;

/** The drawing width every chart is written in; only the height varies. */
const CHART_WIDTH = 720;
const AXIS_FONT = 12;
const LABEL_FONT = 11;
const MONTHS_PER_YEAR = 12;
const HOURS_OF_DAY = 23;

/** Keeps a ratio inside 0-1 so a mismatched input never draws outside its bar. */
const clamp01 = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** A kWh figure a stack can add up: anything negative or not a number reads as zero. */
const nonNegative = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);

/** The smallest round step at or above `raw`: 1, 2, 5 times a power of ten. */
const niceStep = (raw: number): number => {
  const safe = Number.isFinite(raw) && raw > 0 ? raw : 1;
  const magnitude = 10 ** Math.floor(Math.log10(safe));
  const normalized = safe / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;

  return factor * magnitude;
};

type Axis = { readonly ticks: readonly number[]; readonly top: number };

/** Builds a 0-based axis: its rounded top and the ticks up to and including it. */
const buildAxis = (max: number, intervals = 3): Axis => {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 1;
  const step = niceStep(safeMax / intervals);
  const top = Math.max(step, Math.ceil(safeMax / step - 1e-9) * step);
  const count = Math.round(top / step);
  const ticks: number[] = [];

  for (let index = 0; index <= count; index += 1) {
    ticks.push(Number((index * step).toFixed(6)));
  }

  return { ticks, top };
};

/** The ticks of an axis that runs below zero, as a net present value does. */
const buildSignedTicks = (min: number, max: number, wanted = 4): readonly number[] => {
  const span = max - min;
  const step = niceStep(span / wanted);
  const first = Math.ceil(min / step - 1e-9) * step;
  const ticks: number[] = [];

  for (let value = first; value <= max + step * 1e-6; value += step) {
    ticks.push(Number(value.toFixed(6)));

    if (ticks.length > 24) {
      break;
    }
  }

  return ticks;
};

type Point = readonly [number, number];

/** An open path through the given points. */
const linePath = (points: readonly Point[]): string =>
  points
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`)
    .join(" ");

/** A path through the given points, closed down to `baseline`. */
const areaPath = (points: readonly Point[], baseline: number): string => {
  const first = points[0];
  const last = points[points.length - 1];

  if (first === undefined || last === undefined) {
    return "";
  }

  return `${linePath(points)} L${last[0].toFixed(2)} ${baseline.toFixed(2)} L${first[0].toFixed(2)} ${baseline.toFixed(2)} Z`;
};

/**
 * The `C` commands of a monotone cubic curve through the points, without their leading moveto, so a
 * caller can close the curve into an area or join it to another one. Monotone cubic interpolation
 * (Fritsch–Carlson) passes through every point and stays within the range of its two neighbours,
 * which is what keeps a stack of monthly kWh values from dipping below zero between two months, as a
 * plain cardinal spline does. Returns `""` below two points.
 */
const smoothCommands = (points: readonly Point[]): string => {
  const count = points.length;

  if (count < 2) {
    return "";
  }

  const slopes: number[] = [];

  for (let index = 0; index < count - 1; index += 1) {
    const from = points[index];
    const to = points[index + 1];

    if (from === undefined || to === undefined) {
      return "";
    }

    const span = to[0] - from[0];
    slopes.push(span === 0 ? 0 : (to[1] - from[1]) / span);
  }

  // One tangent per point: the average of the two slopes around it, flat on an extremum.
  const tangents: number[] = new Array<number>(count).fill(0);
  const leading = slopes[0] ?? 0;
  tangents[0] = leading;
  tangents[count - 1] = slopes[count - 2] ?? leading;

  for (let index = 1; index < count - 1; index += 1) {
    const before = slopes[index - 1] ?? 0;
    const after = slopes[index] ?? 0;
    tangents[index] = before * after <= 0 ? 0 : (before + after) / 2;
  }

  // The limiter keeps every pair of tangents inside the circle of radius 3 that the monotonicity
  // condition allows, shortening the ones that would make a segment overshoot its own endpoints.
  for (let index = 0; index < count - 1; index += 1) {
    const slope = slopes[index] ?? 0;
    const start = tangents[index] ?? 0;
    const end = tangents[index + 1] ?? 0;

    if (slope === 0) {
      tangents[index] = 0;
      tangents[index + 1] = 0;
      continue;
    }

    const startRatio = start / slope;
    const endRatio = end / slope;
    const magnitude = startRatio * startRatio + endRatio * endRatio;

    if (magnitude > 9) {
      const scale = 3 / Math.sqrt(magnitude);
      tangents[index] = scale * startRatio * slope;
      tangents[index + 1] = scale * endRatio * slope;
    }
  }

  const commands: string[] = [];

  for (let index = 0; index < count - 1; index += 1) {
    const from = points[index];
    const to = points[index + 1];

    if (from === undefined || to === undefined) {
      continue;
    }

    const third = (to[0] - from[0]) / 3;
    const start = tangents[index] ?? 0;
    const end = tangents[index + 1] ?? 0;

    commands.push(
      `C${(from[0] + third).toFixed(2)} ${(from[1] + start * third).toFixed(2)} ${(to[0] - third).toFixed(2)} ${(to[1] - end * third).toFixed(2)} ${to[0].toFixed(2)} ${to[1].toFixed(2)}`,
    );
  }

  return commands.join(" ");
};

/** A smooth open path through the points; `""` below two points, so no empty `d` is drawn. */
const smoothLinePath = (points: readonly Point[]): string => {
  const first = points[0];
  const commands = smoothCommands(points);

  if (first === undefined || commands === "") {
    return "";
  }

  return `M${first[0].toFixed(2)} ${first[1].toFixed(2)} ${commands}`;
};

/** A smooth area under the curve, closed down to `baseline`. */
const smoothAreaPath = (points: readonly Point[], baseline: number): string => {
  const first = points[0];
  const last = points[points.length - 1];
  const curve = smoothLinePath(points);

  if (first === undefined || last === undefined || curve === "") {
    return "";
  }

  return `${curve} L${last[0].toFixed(2)} ${baseline.toFixed(2)} L${first[0].toFixed(2)} ${baseline.toFixed(2)} Z`;
};

/**
 * The smooth band between two stacks that share their x positions: forward along `top`, then back
 * along `bottom`, which is what fills the "given away" sliver of the annual overview.
 */
const smoothBandPath = (top: readonly Point[], bottom: readonly Point[]): string => {
  const lastBottom = bottom[bottom.length - 1];
  const curve = smoothLinePath(top);
  const back = smoothCommands([...bottom].reverse());

  if (lastBottom === undefined || curve === "" || back === "") {
    return "";
  }

  return `${curve} L${lastBottom[0].toFixed(2)} ${lastBottom[1].toFixed(2)} ${back} Z`;
};

/** A gradient id that is unique per component instance and safe inside `url(#…)`. */
const useChartId = (prefix: string): string => {
  const rawId = useId();

  return `${prefix}-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
};

/** The frame every chart shares: fixed viewBox, fluid width, announced as an image. */
const frameProps = (title: string, height: number, interactive = false) =>
  ({
    viewBox: `0 0 ${CHART_WIDTH} ${height}`,
    preserveAspectRatio: "xMidYMid meet",
    className: interactive
      ? "block h-auto w-full overflow-visible rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
      : "block h-auto w-full overflow-visible",
    role: "img",
    "aria-label": title,
  }) as const;

/** The swatch shapes of the static legends, reused by the tooltip rows. */
const SWATCH_SOLAR = "h-1 w-4 rounded-full bg-linear-to-r from-amber-300 to-orange-500";
const SWATCH_HATCH = "h-1 w-4 rounded-full bg-rose-400/35";
const SWATCH_SLATE = "h-1 w-4 rounded-full bg-slate-500/70";
const SWATCH_VIOLET = "h-1 w-4 rounded-full bg-violet-400";
const SWATCH_SKY = "h-0 w-4 border-t-2 border-dashed border-sky-400";
const SWATCH_DASHED = "h-0 w-4 border-t-2 border-dashed border-slate-300/70";
const SWATCH_MONEY = "h-1 w-4 rounded-full bg-emerald-400";

/** How the cursor snaps to a slot: the band under the pointer, or the nearest point. */
type CursorMode = "band" | "point";

/** Where the cursor is, in CSS pixels of the chart's own box. */
type ChartPointer = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** One reading of the floating legend. */
type TooltipRow = {
  readonly swatch?: string;
  readonly label: string;
  readonly value: string;
};

type ChartCursor = {
  readonly active: number | null;
  readonly pointer: ChartPointer | null;
  readonly svgRef: RefObject<SVGSVGElement | null>;
  readonly hit: {
    readonly onPointerMove: (event: PointerEvent<SVGRectElement>) => void;
    readonly onPointerDown: (event: PointerEvent<SVGRectElement>) => void;
    readonly onPointerLeave: () => void;
    readonly onPointerCancel: () => void;
  };
  readonly onKeyDown: (event: KeyboardEvent<SVGSVGElement>) => void;
};

/**
 * The shared cursor of the interactive charts: one slot under the pointer, reachable with a mouse, a
 * finger and the arrow keys, and `null` until the reader asks for it. No geometry is measured while
 * rendering — it is read from the event's own boxes — so the server markup and the first client
 * render are identical. `positions` are the slot x fractions for data whose points are not evenly
 * spaced, such as a curve whose x axis is a power in kWc rather than a list index.
 */
const useChartCursor = (
  count: number,
  mode: CursorMode,
  positions?: readonly number[],
): ChartCursor => {
  const [cursor, setCursor] = useState<{
    readonly index: number;
    readonly pointer: ChartPointer;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const spread = positions !== undefined && positions.length === count ? positions : undefined;

  /** The slot nearest to a 0-1 ratio across the plot. */
  const slotAt = (ratio: number): number => {
    if (spread !== undefined) {
      let best = 0;
      let distance = Number.POSITIVE_INFINITY;

      spread.forEach((position, index) => {
        const gap = Math.abs(position - ratio);

        if (gap < distance) {
          distance = gap;
          best = index;
        }
      });

      return best;
    }

    if (mode === "band") {
      return Math.min(count - 1, Math.max(0, Math.floor(ratio * count)));
    }

    return Math.min(count - 1, Math.max(0, Math.round(ratio * (count - 1))));
  };

  /** The x fraction of a slot, used to place the tooltip when the cursor came from the keyboard. */
  const fractionOf = (index: number): number => {
    if (spread !== undefined) {
      return clamp01(spread[index] ?? 0);
    }

    if (mode === "band") {
      return count <= 0 ? 0 : (index + 0.5) / count;
    }

    return count <= 1 ? 0.5 : index / (count - 1);
  };

  const handlePointer = (event: PointerEvent<SVGRectElement>): void => {
    if (count <= 0) {
      return;
    }

    const target = event.currentTarget;
    // The ratio is read off the hit area, which is the plot; the tooltip is placed in the SVG box.
    const plot = target.getBoundingClientRect();
    const box = target.ownerSVGElement?.getBoundingClientRect() ?? plot;

    if (!Number.isFinite(plot.width) || plot.width <= 0) {
      return;
    }

    if (!Number.isFinite(box.width) || box.width <= 0 || !Number.isFinite(box.height)) {
      return;
    }

    const ratio = Math.min(1, Math.max(0, (event.clientX - plot.left) / plot.width));

    setCursor({
      index: slotAt(ratio),
      pointer: {
        x: Math.min(box.width, Math.max(0, event.clientX - box.left)),
        y: Math.min(box.height, Math.max(0, event.clientY - box.top)),
        width: box.width,
        height: box.height,
      },
    });
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>): void => {
    if (count <= 0) {
      return;
    }

    const current = cursor?.index ?? -1;
    let next: number | null = null;

    if (event.key === "ArrowLeft") {
      next = current <= 0 ? 0 : current - 1;
    } else if (event.key === "ArrowRight") {
      next = current < 0 ? 0 : Math.min(count - 1, current + 1);
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = count - 1;
    } else if (event.key === "Escape") {
      setCursor(null);

      return;
    }

    if (next === null) {
      return;
    }

    event.preventDefault();

    const box = svgRef.current?.getBoundingClientRect();
    const width = box !== undefined && Number.isFinite(box.width) ? box.width : 0;
    const height = box !== undefined && Number.isFinite(box.height) ? box.height : 0;

    // The keyboard has no pointer: park the card in the upper quarter, above the curves.
    setCursor({
      index: next,
      pointer: { x: fractionOf(next) * width, y: height * 0.25, width, height },
    });
  };

  return {
    active: cursor?.index ?? null,
    pointer: cursor?.pointer ?? null,
    svgRef,
    hit: {
      onPointerMove: handlePointer,
      onPointerDown: handlePointer,
      onPointerLeave: () => {
        setCursor(null);
      },
      onPointerCancel: () => {
        setCursor(null);
      },
    },
    onKeyDown,
  };
};

/**
 * The floating legend. It is mounted from the first render — an `aria-live` region has to be in the
 * page before its content changes to be announced — and only its text and its absolute position
 * change, so it adds no height and never shifts the chart. In the outer quarter it flips to the
 * other side of the cursor, and near the floor to above it, always 14 px clear of the pointer. It
 * carries `no-print` so no page it was hovering on can carry it into a PDF.
 */
const ChartTooltip = (props: {
  readonly pointer: ChartPointer | null;
  readonly title: string | null;
  readonly rows: readonly TooltipRow[];
}): ReactElement => {
  const { t } = useI18n();
  const pointer = props.pointer;
  const gap = 14;
  const flipLeft = pointer !== null && pointer.x > pointer.width * 0.75;
  const flipUp = pointer !== null && pointer.y > pointer.height * 0.6;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className={`no-print pointer-events-none absolute top-0 left-0 z-10 max-w-[16rem] rounded-xl border border-white/10 bg-[#0b1120]/95 px-3 py-2 text-[11px] leading-snug text-slate-300 shadow-xl backdrop-blur ${
        pointer === null ? "opacity-0" : ""
      }`}
      style={
        pointer === null
          ? undefined
          : {
              left: flipLeft ? pointer.x - gap : pointer.x + gap,
              top: flipUp ? pointer.y - gap : pointer.y + gap,
              transform: `translate(${flipLeft ? "-100%" : "0"}, ${flipUp ? "-100%" : "0"})`,
            }
      }
    >
      {props.title === null ? null : (
        <>
          {/* The card is the picture; this sentence is what a reader hears. */}
          <span className="sr-only">
            {/* A month title already ends in a full stop; an hour and a power do not. */}
            {`${props.title.endsWith(".") ? props.title : `${props.title}.`} ${props.rows
              .map((row) => t("chart.tooltipLine", { label: row.label, value: row.value }))
              .join(". ")}`}
          </span>
          <span aria-hidden="true" className="block">
            <span className="mb-1 block text-[10px] tracking-[0.18em] text-slate-400 uppercase">
              {props.title}
            </span>
            <span className="flex flex-col gap-0.5">
              {props.rows.map((row) => (
                <span key={row.label} className="flex items-baseline justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    {row.swatch === undefined ? null : (
                      <span className={`block ${row.swatch}`} />
                    )}
                    {row.label}
                  </span>
                  <span className="font-semibold text-slate-100 tabular-nums">{row.value}</span>
                </span>
              ))}
            </span>
          </span>
        </>
      )}
    </div>
  );
};

/** The dashed crosshair the cursor leaves on the plot. */
const CursorLine = (props: {
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}): ReactElement => (
  <line
    x1={props.x}
    x2={props.x}
    y1={props.top}
    y2={props.bottom}
    stroke={alpha(SLATE_300, 0.35)}
    strokeWidth={1}
    strokeDasharray="3 3"
  />
);

/** The dot of a series under the cursor, ringed in the panel colour so it stands off the fill. */
const CursorDot = (props: {
  readonly x: number;
  readonly y: number;
  readonly color: string;
}): ReactElement => (
  <circle
    cx={props.x}
    cy={props.y}
    r={3.4}
    fill={props.color}
    stroke={PANEL_BACKGROUND}
    strokeWidth={1.6}
  />
);

/** One month of a production and consumption profile, in kWh. */
export type MonthPoint = {
  readonly production: number;
  readonly consumption: number;
  readonly injected: number;
};

/** One hour of a day profile, in kWh. */
export type DayPoint = {
  readonly production: number;
  readonly consumption: number;
  readonly discharged: number;
  readonly imported: number;
};

/** Twelve grouped bars: production beside consumption, on a formatted kWh axis. */
export const MonthlyBars = (props: {
  readonly data: readonly MonthPoint[];
  readonly height?: number;
}): ReactElement => {
  const height = props.height ?? 240;
  const padding = { top: 12, right: 6, bottom: 28, left: 66 };
  const plotWidth = CHART_WIDTH - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const baseline = padding.top + plotHeight;
  const data = props.data;

  const peak = data.reduce(
    (max, point) => Math.max(max, point.production, point.consumption),
    0,
  );
  const axis = buildAxis(peak, 3);
  const yOf = (value: number): number => padding.top + plotHeight * (1 - clamp01(value / axis.top));

  const bandWidth = plotWidth / MONTHS_PER_YEAR;
  const barWidth = Math.min(16, Math.max(3, bandWidth * 0.3));
  const radius = Math.min(3, barWidth / 2);

  const { t, format } = useI18n();
  const solarId = `${useChartId("monthly")}-solar`;
  const title = t("chart.monthly.title", { top: format.kwhAxis(axis.top) });
  const cursor = useChartCursor(data.length === 0 ? 0 : MONTHS_PER_YEAR, "band");
  const activeIndex = cursor.active;
  const activePoint = activeIndex === null ? undefined : data[activeIndex];
  const activeCenter = activeIndex === null ? 0 : padding.left + bandWidth * (activeIndex + 0.5);
  const activeProduction = activePoint?.production ?? 0;
  const activeConsumption = activePoint?.consumption ?? 0;
  const activeInjected = activePoint?.injected ?? 0;

  return (
    <div className="relative">
      <svg
        {...frameProps(title, height, true)}
        ref={cursor.svgRef}
        tabIndex={0}
        onKeyDown={cursor.onKeyDown}
      >
      <title>{title}</title>
      <defs>
        <linearGradient id={solarId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={AMBER_300} />
          <stop offset="55%" stopColor={AMBER_400} />
          <stop offset="100%" stopColor={ORANGE_500} />
        </linearGradient>
      </defs>

      {axis.ticks.map((tick) => {
        const y = yOf(tick);

        return (
          <g key={tick}>
            <line
              x1={padding.left}
              x2={padding.left + plotWidth}
              y1={y}
              y2={y}
              stroke={GRID_STROKE}
              strokeWidth={1}
            />
            <text
              x={padding.left - 10}
              y={y + 4}
              textAnchor="end"
              fontSize={AXIS_FONT}
              fill={AXIS_TEXT}
            >
              {format.kwhAxis(tick)}
            </text>
          </g>
        );
      })}

      {Array.from({ length: MONTHS_PER_YEAR }, (_unused, index) => {
        const point = data[index];
        const production = point?.production ?? 0;
        const consumption = point?.consumption ?? 0;
        const center = padding.left + bandWidth * (index + 0.5);
        const productionY = yOf(production);
        const consumptionY = yOf(consumption);

        return (
          <g key={index}>
            <rect
              x={center - barWidth - 1}
              y={productionY}
              width={barWidth}
              height={Math.max(0, baseline - productionY)}
              rx={radius}
              fill={`url(#${solarId})`}
            />
            <rect
              x={center + 1}
              y={consumptionY}
              width={barWidth}
              height={Math.max(0, baseline - consumptionY)}
              rx={radius}
              fill="none"
              stroke={SLATE_500}
              strokeWidth={1.2}
            />
            <text
              x={center}
              y={height - 9}
              textAnchor="middle"
              fontSize={LABEL_FONT}
              fill={AXIS_TEXT}
            >
              {format.monthShort(index + 1)}
            </text>
          </g>
        );
      })}

      {/* The group is always there, so hovering never remounts the elements around it. */}
      <g>
        {activeIndex === null ? null : (
          <>
            <rect
              x={padding.left + bandWidth * activeIndex}
              y={padding.top}
              width={bandWidth}
              height={plotHeight}
              fill={alpha(AMBER_300, 0.07)}
            />
            <CursorLine x={activeCenter} top={padding.top} bottom={baseline} />
            <CursorDot
              x={activeCenter - barWidth / 2 - 1}
              y={yOf(activeProduction)}
              color={AMBER_300}
            />
            <CursorDot
              x={activeCenter + 1 + barWidth / 2}
              y={yOf(activeConsumption)}
              color={SLATE_400}
            />
          </>
        )}
      </g>

      <line
        x1={padding.left}
        x2={padding.left + plotWidth}
        y1={baseline}
        y2={baseline}
        stroke={alpha(SLATE_400, 0.35)}
        strokeWidth={1}
      />

      <rect
        {...cursor.hit}
        x={padding.left}
        y={padding.top}
        width={plotWidth}
        height={plotHeight}
        fill="transparent"
      />
      </svg>

      <ChartTooltip
        pointer={cursor.pointer}
        title={activeIndex === null ? null : format.monthShort(activeIndex + 1)}
        rows={
          activeIndex === null
            ? []
            : [
                {
                  swatch: SWATCH_SOLAR,
                  label: t("chart.production"),
                  value: format.kwh(activeProduction),
                },
                {
                  swatch: SWATCH_SLATE,
                  label: t("chart.consumption"),
                  value: format.kwh(activeConsumption),
                },
                {
                  swatch: SWATCH_HATCH,
                  label: t("chart.injected"),
                  value: format.kwh(activeInjected),
                },
              ]
        }
      />
    </div>
  );
};

/**
 * The legend of the day profile, under the plot. It takes the words of the page it is in, so a
 * chart in a French page and the same chart in an English one never share a label.
 */
const dayLegend = (t: I18n["t"]) => [
  { label: t("chart.production"), swatch: "h-1 w-5 rounded-full bg-linear-to-r from-amber-300 to-orange-500" },
  { label: t("chart.consumption"), swatch: "h-1 w-5 rounded-full bg-slate-500/70" },
  { label: t("chart.batteryDischarge"), swatch: "h-1 w-5 rounded-full bg-violet-400" },
  { label: t("chart.gridImport"), swatch: "h-0 w-5 border-t-2 border-dashed border-sky-400" },
];

/** A 24-hour profile: consumption and production as areas, battery and grid as lines. */
export const DayProfile = (props: {
  readonly data: readonly DayPoint[];
  readonly height?: number;
  readonly caption?: string;
}): ReactElement => {
  const { t, format } = useI18n();
  const height = props.height ?? 240;
  const padding = { top: 12, right: 10, bottom: 26, left: 62 };
  const plotWidth = CHART_WIDTH - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const baseline = padding.top + plotHeight;
  const data = props.data;

  const peak = data.reduce(
    (max, point) =>
      Math.max(max, point.production, point.consumption, point.discharged, point.imported),
    0,
  );
  const axis = buildAxis(peak, 3);
  const yOf = (value: number): number => padding.top + plotHeight * (1 - clamp01(value / axis.top));

  const lastIndex = Math.max(1, data.length - 1);
  const xOfIndex = (index: number): number => padding.left + (index / lastIndex) * plotWidth;
  const xOfHour = (hour: number): number => padding.left + (hour / HOURS_OF_DAY) * plotWidth;

  const consumption = data.map((point, index): Point => [xOfIndex(index), yOf(point.consumption)]);
  const production = data.map((point, index): Point => [xOfIndex(index), yOf(point.production)]);
  const discharged = data.map((point, index): Point => [xOfIndex(index), yOf(point.discharged)]);
  const imported = data.map((point, index): Point => [xOfIndex(index), yOf(point.imported)]);

  const chartId = useChartId("day");
  const solarId = `${chartId}-solar`;
  const slateId = `${chartId}-slate`;
  const title = t("chart.day.title", { top: format.kwhAxis(axis.top) });
  const cursor = useChartCursor(data.length, "point");
  const activeIndex = cursor.active;
  const activePoint = activeIndex === null ? undefined : data[activeIndex];
  const activeX = activeIndex === null ? 0 : xOfIndex(activeIndex);

  return (
    <div className="relative flex flex-col gap-2">
      <svg
        {...frameProps(title, height, true)}
        ref={cursor.svgRef}
        tabIndex={0}
        onKeyDown={cursor.onKeyDown}
      >
        <title>{title}</title>
        <defs>
          <linearGradient id={solarId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={AMBER_400} stopOpacity={0.65} />
            <stop offset="60%" stopColor={AMBER_400} stopOpacity={0.22} />
            <stop offset="100%" stopColor={ORANGE_500} stopOpacity={0.04} />
          </linearGradient>
          <linearGradient id={slateId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SLATE_500} stopOpacity={0.45} />
            <stop offset="100%" stopColor={SLATE_700} stopOpacity={0.06} />
          </linearGradient>
        </defs>

        {axis.ticks.map((tick) => {
          const y = yOf(tick);

          return (
            <g key={tick}>
              <line
                x1={padding.left}
                x2={padding.left + plotWidth}
                y1={y}
                y2={y}
                stroke={GRID_STROKE}
                strokeWidth={1}
              />
              <text
                x={padding.left - 10}
                y={y + 4}
                textAnchor="end"
                fontSize={AXIS_FONT}
                fill={AXIS_TEXT}
              >
                {format.kwhAxis(tick)}
              </text>
            </g>
          );
        })}

        <path d={areaPath(consumption, baseline)} fill={`url(#${slateId})`} />
        <path d={areaPath(production, baseline)} fill={`url(#${solarId})`} />
        <path d={linePath(consumption)} fill="none" stroke={SLATE_400} strokeWidth={1.2} />
        <path d={linePath(production)} fill="none" stroke={AMBER_300} strokeWidth={1.6} />
        <path d={linePath(discharged)} fill="none" stroke={VIOLET_400} strokeWidth={1.6} />
        <path
          d={linePath(imported)}
          fill="none"
          stroke={SKY_400}
          strokeWidth={1.4}
          strokeDasharray="5 4"
        />

        {[0, 6, 12, 18, 23].map((hour) => {
          const x = xOfHour(hour);

          return (
            <text
              key={hour}
              x={x}
              y={height - 8}
              textAnchor={hour === 0 ? "start" : hour === 23 ? "end" : "middle"}
              fontSize={LABEL_FONT}
              fill={AXIS_TEXT}
            >
              {format.hour(hour)}
            </text>
          );
        })}

        {/* The group is always there, so hovering never remounts the elements around it. */}
        <g>
          {activeIndex === null || activePoint === undefined ? null : (
            <>
              <CursorLine x={activeX} top={padding.top} bottom={baseline} />
              <CursorDot x={activeX} y={yOf(activePoint.production)} color={AMBER_300} />
              <CursorDot x={activeX} y={yOf(activePoint.consumption)} color={SLATE_400} />
              <CursorDot x={activeX} y={yOf(activePoint.discharged)} color={VIOLET_400} />
              <CursorDot x={activeX} y={yOf(activePoint.imported)} color={SKY_400} />
            </>
          )}
        </g>

        <line
          x1={padding.left}
          x2={padding.left + plotWidth}
          y1={baseline}
          y2={baseline}
          stroke={alpha(SLATE_400, 0.35)}
          strokeWidth={1}
        />

        <rect
          {...cursor.hit}
          x={padding.left}
          y={padding.top}
          width={plotWidth}
          height={plotHeight}
          fill="transparent"
        />
      </svg>

      <ChartTooltip
        pointer={cursor.pointer}
        title={activeIndex === null ? null : format.hour(activeIndex)}
        rows={
          activePoint === undefined
            ? []
            : [
                {
                  swatch: SWATCH_SOLAR,
                  label: t("chart.production"),
                  value: format.kwh(activePoint.production),
                },
                {
                  swatch: SWATCH_SLATE,
                  label: t("chart.consumption"),
                  value: format.kwh(activePoint.consumption),
                },
                {
                  swatch: SWATCH_VIOLET,
                  label: t("chart.batteryDischarge"),
                  value: format.kwh(activePoint.discharged),
                },
                {
                  swatch: SWATCH_SKY,
                  label: t("chart.gridImport"),
                  value: format.kwh(activePoint.imported),
                },
              ]
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
        {dayLegend(t).map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`block ${item.swatch}`} />
            {item.label}
          </span>
        ))}
      </div>

      {props.caption === undefined ? null : (
        <p className="text-[12px] leading-snug text-slate-400">{props.caption}</p>
      )}
    </div>
  );
};

/** One month of the annual flow: what the array produced, kept and gave away, and what was used. */
export type MonthFlow = {
  readonly production: number;
  readonly selfConsumed: number;
  readonly injected: number;
  readonly consumption: number;
};

/** The legend of the annual overview, under the plot, in the page's own words. */
const yearLegend = (t: I18n["t"]) => [
  {
    label: t("chart.selfConsumed"),
    swatch: "h-1 w-5 rounded-full bg-linear-to-r from-amber-300 to-orange-500",
  },
  { label: t("chart.injected"), swatch: "h-1 w-5 rounded-full bg-rose-400/35" },
  { label: t("chart.consumption"), swatch: "h-0 w-5 border-t-2 border-dashed border-slate-300/60" },
];

/**
 * The headline visual of the year: what the array keeps stacked under what it gives away, against a
 * dashed load curve. Two smooth stacked areas rather than bars, so the eye reads the shape of the
 * year first and the monthly split second.
 */
export const YearOverview = (props: {
  readonly data: readonly MonthFlow[];
  readonly height?: number;
  readonly caption?: string;
}): ReactElement => {
  const { t, format } = useI18n();
  const height = props.height ?? 300;
  const padding = { top: 16, right: 14, bottom: 26, left: 66 };
  const plotWidth = CHART_WIDTH - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const baseline = padding.top + plotHeight;
  const data = props.data;

  // An empty year still gets its twelve month labels, so the frame never looks broken.
  const slotCount = data.length === 0 ? MONTHS_PER_YEAR : data.length;
  const lastSlot = Math.max(1, slotCount - 1);
  const xOfSlot = (index: number): number =>
    slotCount === 1 ? padding.left + plotWidth / 2 : padding.left + (index / lastSlot) * plotWidth;

  // The stack, not a single series, is what the axis has to fit.
  const peak = data.reduce(
    (max, point) =>
      Math.max(
        max,
        nonNegative(point.selfConsumed) + nonNegative(point.injected),
        nonNegative(point.consumption),
      ),
    0,
  );
  const axis = buildAxis(peak, 3);
  const yOf = (value: number): number => padding.top + plotHeight * (1 - clamp01(value / axis.top));

  const kept = data.map(
    (point, index): Point => [xOfSlot(index), yOf(nonNegative(point.selfConsumed))],
  );
  const stacked = data.map(
    (point, index): Point => [
      xOfSlot(index),
      yOf(nonNegative(point.selfConsumed) + nonNegative(point.injected)),
    ],
  );
  const load = data.map(
    (point, index): Point => [xOfSlot(index), yOf(nonNegative(point.consumption))],
  );

  const totals = data.reduce(
    (sum, point) => ({
      production: sum.production + nonNegative(point.production),
      selfConsumed: sum.selfConsumed + nonNegative(point.selfConsumed),
      consumption: sum.consumption + nonNegative(point.consumption),
    }),
    { production: 0, selfConsumed: 0, consumption: 0 },
  );

  const chartId = useChartId("year");
  const solarId = `${chartId}-solar`;
  const hatchId = `${chartId}-hatch`;
  // `kwh` keeps a decimal below 100; a total of nothing reads better as "0 kWh".
  const annual = (value: number): string => format.kwh(value, value === 0 ? 0 : undefined);
  const title = t("chart.year.title", {
    production: annual(totals.production),
    selfConsumed: annual(totals.selfConsumed),
    consumption: annual(totals.consumption),
  });
  const cursor = useChartCursor(data.length, "point");
  const activeIndex = cursor.active;
  const activePoint = activeIndex === null ? undefined : data[activeIndex];
  const activeX = activeIndex === null ? 0 : xOfSlot(activeIndex);
  const activeSelfConsumed = activePoint === undefined ? 0 : nonNegative(activePoint.selfConsumed);
  const activeInjected = activePoint === undefined ? 0 : nonNegative(activePoint.injected);
  const activeConsumption = activePoint === undefined ? 0 : nonNegative(activePoint.consumption);
  // The coverage of the month: the part of the load the array carried itself.
  const activeCoverage =
    activeConsumption > 0 ? clamp01(activeSelfConsumed / activeConsumption) : 0;

  return (
    <div className="relative flex flex-col gap-2">
      <svg
        {...frameProps(title, height, true)}
        ref={cursor.svgRef}
        tabIndex={0}
        onKeyDown={cursor.onKeyDown}
      >
        <title>{title}</title>
        <defs>
          <linearGradient id={solarId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={AMBER_300} stopOpacity={0.85} />
            <stop offset="55%" stopColor={AMBER_400} stopOpacity={0.45} />
            <stop offset="100%" stopColor={ORANGE_500} stopOpacity={0.1} />
          </linearGradient>
          {/* A fine diagonal hatch: the part of the sun that leaves the roof. */}
          <pattern
            id={hatchId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill={alpha(ROSE_400, 0.12)} />
            <line x1="0" y1="0" x2="0" y2="6" stroke={alpha(ROSE_400, 0.5)} strokeWidth="1.4" />
          </pattern>
        </defs>

        {axis.ticks.map((tick) => {
          const y = yOf(tick);

          return (
            <g key={tick}>
              <line
                x1={padding.left}
                x2={padding.left + plotWidth}
                y1={y}
                y2={y}
                stroke={GRID_STROKE}
                strokeWidth={1}
              />
              <text
                x={padding.left - 10}
                y={y + 4}
                textAnchor="end"
                fontSize={AXIS_FONT}
                fill={AXIS_TEXT}
              >
                {format.kwhAxis(tick)}
              </text>
            </g>
          );
        })}

        {data.length > 1 ? (
          <>
            <path d={smoothAreaPath(kept, baseline)} fill={`url(#${solarId})`} />
            <path d={smoothBandPath(stacked, kept)} fill={`url(#${hatchId})`} />
            <path
              d={smoothLinePath(stacked)}
              fill="none"
              stroke={alpha(ROSE_400, 0.55)}
              strokeWidth={1.2}
            />
            <path
              d={smoothLinePath(load)}
              fill="none"
              stroke={alpha(SLATE_300, 0.5)}
              strokeWidth={1.4}
              strokeDasharray="5 5"
              strokeLinecap="round"
            />
          </>
        ) : null}

        {load.map(([x, y], index) => (
          <circle
            key={index}
            cx={x}
            cy={y}
            r={2.4}
            fill={PANEL_BACKGROUND}
            stroke={alpha(SLATE_300, 0.65)}
            strokeWidth={1.2}
          />
        ))}

        {Array.from({ length: slotCount }, (_unused, index) => (
          <text
            key={index}
            x={xOfSlot(index)}
            y={height - 9}
            textAnchor={index === 0 ? "start" : index === lastSlot ? "end" : "middle"}
            fontSize={LABEL_FONT}
            fill={AXIS_TEXT}
          >
            {format.monthShort(index + 1)}
          </text>
        ))}

        {/* The group is always there, so hovering never remounts the elements around it. */}
        <g>
          {activePoint === undefined ? null : (
            <>
              <CursorLine x={activeX} top={padding.top} bottom={baseline} />
              <CursorDot x={activeX} y={yOf(activeSelfConsumed)} color={AMBER_400} />
              <CursorDot
                x={activeX}
                y={yOf(activeSelfConsumed + activeInjected)}
                color={ROSE_400}
              />
              <CursorDot x={activeX} y={yOf(activeConsumption)} color={SLATE_300} />
            </>
          )}
        </g>

        <line
          x1={padding.left}
          x2={padding.left + plotWidth}
          y1={baseline}
          y2={baseline}
          stroke={alpha(SLATE_400, 0.35)}
          strokeWidth={1}
        />

        <rect
          {...cursor.hit}
          x={padding.left}
          y={padding.top}
          width={plotWidth}
          height={plotHeight}
          fill="transparent"
        />
      </svg>

      <ChartTooltip
        pointer={cursor.pointer}
        title={
          activePoint === undefined
            ? null
            : `${format.monthShort((activeIndex ?? 0) + 1)} · ${format.kwh(nonNegative(activePoint.production))}`
        }
        rows={
          activePoint === undefined
            ? []
            : [
                {
                  swatch: SWATCH_SOLAR,
                  label: t("chart.selfConsumed"),
                  value: format.kwh(activeSelfConsumed),
                },
                {
                  swatch: SWATCH_HATCH,
                  label: t("chart.injected"),
                  value: format.kwh(activeInjected),
                },
                {
                  swatch: SWATCH_DASHED,
                  label: t("chart.consumption"),
                  value: format.kwh(activeConsumption),
                },
                {
                  label: t("chart.coverage"),
                  value: format.pct(activeCoverage),
                },
              ]
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
        {yearLegend(t).map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`block ${item.swatch}`} />
            {item.label}
          </span>
        ))}
      </div>

      {props.caption === undefined ? null : (
        <p className="text-[12px] leading-snug text-slate-400">{props.caption}</p>
      )}
    </div>
  );
};

/** Two 100 %-stacked bars: where the production goes, and where the consumption comes from. */
export const EnergyBalance = (props: {
  readonly production: number;
  readonly selfConsumed: number;
  readonly injected: number;
  readonly consumption: number;
  readonly imported: number;
  readonly height?: number;
}): ReactElement => {
  const { t, format } = useI18n();
  const height = props.height ?? 168;
  const solarId = `${useChartId("balance")}-solar`;

  const producedTotal = props.selfConsumed + props.injected;
  const consumedTotal = props.selfConsumed + props.imported;

  const rows = [
    {
      title: t("chart.production"),
      noun: t("chart.year.noun"),
      total: format.kwh(props.production),
      ratio: producedTotal > 0 ? clamp01(props.selfConsumed / producedTotal) : 0,
      solarLabel: t("chart.selfConsumed"),
      solarValue: props.selfConsumed,
      otherLabel: t("chart.injected"),
      otherValue: props.injected,
    },
    {
      title: t("chart.consumption"),
      noun: t("chart.consumption.noun"),
      total: format.kwh(props.consumption),
      ratio: consumedTotal > 0 ? clamp01(props.selfConsumed / consumedTotal) : 0,
      solarLabel: t("chart.solar"),
      solarValue: props.selfConsumed,
      otherLabel: t("chart.grid"),
      otherValue: props.imported,
    },
  ] as const;

  const rowHeight = height / rows.length;
  const barHeight = Math.min(22, Math.max(10, rowHeight - 44));
  const gap = 2;
  const title = t("chart.balance.title", {
    production: format.pct(rows[0]?.ratio ?? 0),
    consumption: format.pct(rows[1]?.ratio ?? 0),
  });

  return (
    <svg {...frameProps(title, height)}>
      <title>{title}</title>
      <defs>
        <linearGradient id={solarId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={AMBER_300} />
          <stop offset="55%" stopColor={AMBER_400} />
          <stop offset="100%" stopColor={ORANGE_500} />
        </linearGradient>
      </defs>

      {rows.map((row, index) => {
        const top = index * rowHeight;
        const barY = top + 20;
        const middleY = barY + barHeight / 2 + 4;
        const solarWidth = (CHART_WIDTH - gap) * row.ratio;
        const otherWidth = CHART_WIDTH - gap - solarWidth;
        const otherX = solarWidth + gap;

        return (
          <g key={row.title}>
            <text
              x={0}
              y={top + 12}
              fontSize={LABEL_FONT}
              letterSpacing="0.16em"
              fill={VALUE_TEXT}
            >
              {row.title.toUpperCase()}
            </text>
            <text
              x={CHART_WIDTH}
              y={top + 12}
              textAnchor="end"
              fontSize={LABEL_FONT}
              fill={VALUE_TEXT}
            >
              {row.total}
            </text>

            <rect
              x={0}
              y={barY}
              width={solarWidth}
              height={barHeight}
              rx={barHeight / 2}
              fill={`url(#${solarId})`}
            >
              {/* A native hover answer, with no extra layout. */}
              <title>
                {t("chart.balance.part", {
                  label: row.solarLabel,
                  value: format.kwh(row.solarValue),
                  share: format.pct(row.ratio),
                  noun: row.noun,
                })}
              </title>
            </rect>
            <rect
              x={otherX}
              y={barY}
              width={Math.max(0, otherWidth)}
              height={barHeight}
              rx={barHeight / 2}
              fill={alpha(SKY_400, 0.22)}
              stroke={alpha(SKY_400, 0.45)}
              strokeWidth={1}
            >
              <title>
                {t("chart.balance.part", {
                  label: row.otherLabel,
                  value: format.kwh(row.otherValue),
                  share: format.pct(1 - row.ratio),
                  noun: row.noun,
                })}
              </title>
            </rect>

            {row.ratio >= 0.2 ? (
              <text
                x={solarWidth / 2}
                y={middleY}
                textAnchor="middle"
                fontSize={LABEL_FONT}
                fontWeight={600}
                fill={PANEL_BACKGROUND}
              >
                {format.pct(row.ratio)}
              </text>
            ) : null}
            {row.ratio <= 0.8 ? (
              <text
                x={otherX + otherWidth / 2}
                y={middleY}
                textAnchor="middle"
                fontSize={LABEL_FONT}
                fontWeight={600}
                fill={SKY_400}
              >
                {format.pct(1 - row.ratio)}
              </text>
            ) : null}

            <text x={0} y={barY + barHeight + 14} fontSize={LABEL_FONT} fill={VALUE_TEXT}>
              {`${row.solarLabel} · ${format.kwh(row.solarValue)}`}
            </text>
            <text
              x={CHART_WIDTH}
              y={barY + barHeight + 14}
              textAnchor="end"
              fontSize={LABEL_FONT}
              fill={VALUE_TEXT}
            >
              {`${row.otherLabel} · ${format.kwh(row.otherValue)}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/** One candidate sizing of the array: its power, its net present value, its yearly savings. */
type SizingPoint = {
  readonly kwc: number;
  readonly npv: number;
  readonly savings: number;
  readonly selected: boolean;
};

/** The net present value against the installed power, with the chosen sizing ringed. */
export const SizingCurve = (props: {
  readonly data: readonly SizingPoint[];
  readonly height?: number;
}): ReactElement => {
  const { t, format } = useI18n();
  const height = props.height ?? 260;
  const padding = { top: 18, right: 16, bottom: 30, left: 68 };
  const plotWidth = CHART_WIDTH - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const data = props.data;

  const chartId = useChartId("sizing");
  const lineId = `${chartId}-line`;
  const fillId = `${chartId}-fill`;

  const count = data.length;
  const kwcValues = data.map((point) => point.kwc);
  const npvValues = data.map((point) => point.npv);
  const kwcMin = Math.min(...kwcValues);
  const kwcMax = Math.max(...kwcValues);
  const kwcSpan = kwcMax - kwcMin;
  const npvLowest = Math.min(0, ...npvValues);
  const npvHighest = Math.max(0, ...npvValues);
  // A little headroom so a selected dot and its label never touch the frame.
  const npvMargin = Math.max(1, (npvHighest - npvLowest) * 0.08);
  const npvMin = npvLowest < 0 ? npvLowest - npvMargin : 0;
  const npvMax = npvHighest > 0 ? npvHighest + npvMargin : npvMargin;

  const xOf = (kwc: number): number =>
    kwcSpan <= 0
      ? padding.left + plotWidth / 2
      : padding.left + ((kwc - kwcMin) / kwcSpan) * plotWidth;
  const yOf = (npv: number): number =>
    npvMax - npvMin <= 0
      ? padding.top + plotHeight / 2
      : padding.top + plotHeight * (1 - (npv - npvMin) / (npvMax - npvMin));

  const points = data.map((point): Point => [xOf(point.kwc), yOf(point.npv)]);
  const baseline = padding.top + plotHeight;
  const ticks =
    npvMin < 0 ? buildSignedTicks(npvMin, npvMax, 4) : buildAxis(npvMax, 3).ticks;
  const zeroVisible = npvMin < 0 && npvMax > 0;
  // With a zero crossing, the area is filled against the zero line, not the frame bottom.
  const fillBase = zeroVisible ? yOf(0) : baseline;
  const title =
    count === 0
      ? t("chart.sizing.empty")
      : t("chart.sizing.title", { min: format.kw(kwcMin), max: format.kw(kwcMax) });
  // The slots are the simulated powers, not list indices, so an irregular grid still snaps right.
  const cursor = useChartCursor(
    count,
    "point",
    data.map((point) => (plotWidth <= 0 ? 0.5 : (xOf(point.kwc) - padding.left) / plotWidth)),
  );
  const activeIndex = cursor.active;
  const activePoint = activeIndex === null ? undefined : data[activeIndex];
  const activeX = activePoint === undefined ? 0 : xOf(activePoint.kwc);

  return (
    <div className="relative">
      <svg
        {...frameProps(title, height, true)}
        ref={cursor.svgRef}
        tabIndex={0}
        onKeyDown={cursor.onKeyDown}
      >
      <title>{title}</title>
      <defs>
        <linearGradient id={lineId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={AMBER_400} />
          <stop offset="100%" stopColor={ORANGE_500} />
        </linearGradient>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={AMBER_400} stopOpacity={0.28} />
          <stop offset="100%" stopColor={ORANGE_500} stopOpacity={0.02} />
        </linearGradient>
      </defs>

      {ticks.map((tick) => {
        const y = yOf(tick);

        return (
          <g key={tick}>
            {zeroVisible && tick === 0 ? null : (
              <line
                x1={padding.left}
                x2={padding.left + plotWidth}
                y1={y}
                y2={y}
                stroke={GRID_STROKE}
                strokeWidth={1}
              />
            )}
            <text
              x={padding.left - 10}
              y={y + 4}
              textAnchor="end"
              fontSize={AXIS_FONT}
              fill={AXIS_TEXT}
            >
              {format.eur(tick)}
            </text>
          </g>
        );
      })}

      {zeroVisible ? (
        <line
          x1={padding.left}
          x2={padding.left + plotWidth}
          y1={yOf(0)}
          y2={yOf(0)}
          stroke={alpha(SLATE_400, 0.6)}
          strokeWidth={1}
          strokeDasharray="4 4"
        />
      ) : null}

      {count > 1 ? (
        <>
          <path d={areaPath(points, fillBase)} fill={`url(#${fillId})`} />
          <path
            d={linePath(points)}
            fill="none"
            stroke={`url(#${lineId})`}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </>
      ) : null}

      {data.map((point, index) => {
        const [x, y] = points[index] ?? [padding.left, baseline];

        if (!point.selected) {
          return <circle key={index} cx={x} cy={y} r={3} fill={alpha(AMBER_400, 0.85)} />;
        }

        const anchor = x < padding.left + 110 ? "start" : x > CHART_WIDTH - 130 ? "end" : "middle";

        return (
          <g key={index}>
            <circle cx={x} cy={y} r={7.5} fill="none" stroke={AMBER_300} strokeWidth={1.5} />
            <circle
              cx={x}
              cy={y}
              r={4}
              fill={ORANGE_500}
              stroke={PANEL_BACKGROUND}
              strokeWidth={1}
            />
            <text
              x={x}
              y={y - 13}
              textAnchor={anchor}
              fontSize={LABEL_FONT}
              fontWeight={600}
              fill={AMBER_300}
            >
              {`${format.kw(point.kwc)} · ${format.eur(point.npv)}`}
            </text>
          </g>
        );
      })}

      {kwcValues.length > 0 ? (
        <>
          <text
            x={padding.left}
            y={height - 9}
            textAnchor="start"
            fontSize={LABEL_FONT}
            fill={AXIS_TEXT}
          >
            {format.kw(kwcMin)}
          </text>
          <text
            x={padding.left + plotWidth}
            y={height - 9}
            textAnchor="end"
            fontSize={LABEL_FONT}
            fill={AXIS_TEXT}
          >
            {format.kw(kwcMax)}
          </text>
        </>
      ) : null}

      {/* The group is always there, so hovering never remounts the elements around it. */}
      <g>
        {activePoint === undefined ? null : (
          <>
            <CursorLine x={activeX} top={padding.top} bottom={baseline} />
            <circle
              cx={activeX}
              cy={yOf(activePoint.npv)}
              r={6.5}
              fill="none"
              stroke={AMBER_300}
              strokeWidth={1.2}
              strokeOpacity={0.55}
            />
            <CursorDot x={activeX} y={yOf(activePoint.npv)} color={AMBER_300} />
          </>
        )}
      </g>

      <line
        x1={padding.left}
        x2={padding.left + plotWidth}
        y1={baseline}
        y2={baseline}
        stroke={alpha(SLATE_400, 0.35)}
        strokeWidth={1}
      />

      <rect
        {...cursor.hit}
        x={padding.left}
        y={padding.top}
        width={plotWidth}
        height={plotHeight}
        fill="transparent"
      />
      </svg>

      <ChartTooltip
        pointer={cursor.pointer}
        title={activePoint === undefined ? null : format.kw(activePoint.kwc)}
        rows={
          activePoint === undefined
            ? []
            : [
                {
                  swatch: SWATCH_SOLAR,
                  label: t("chart.netValue"),
                  value: format.eur(activePoint.npv),
                },
                {
                  swatch: SWATCH_MONEY,
                  label: t("chart.savings"),
                  value: format.eurSigned(activePoint.savings),
                },
              ]
        }
      />
    </div>
  );
};

/** The payback gauge: three zones up to the horizon, and a marker at the computed years. */
export const PaybackMeter = (props: {
  readonly years: number | null;
  readonly horizon: number;
  readonly height?: number;
}): ReactElement => {
  const { t, format } = useI18n();
  const height = props.height ?? 96;
  const trackHeight = 12;
  const trackTop = Math.round((height - trackHeight) / 2) + 6;
  const trackBottom = trackTop + trackHeight;
  const trackId = `${useChartId("payback")}-track`;
  const clipId = `${useChartId("payback")}-clip`;

  const horizon = Number.isFinite(props.horizon) && props.horizon > 0 ? props.horizon : 25;
  const xOf = (years: number): number =>
    Math.min(1, Math.max(0, years / horizon)) * CHART_WIDTH;

  const zones = [
    { from: 0, to: Math.min(10, horizon), color: EMERALD_400 },
    { from: Math.min(10, horizon), to: Math.min(20, horizon), color: AMBER_400 },
    { from: Math.min(20, horizon), to: horizon, color: ROSE_400 },
  ].filter((zone) => zone.to > zone.from);

  const years = props.years;
  const marked = years === null ? null : Math.min(horizon, Math.max(0, years));
  const markerX = marked === null ? null : xOf(marked);
  const valueTone =
    years === null
      ? "text-slate-400"
      : years <= 10
        ? "text-emerald-400"
        : years <= 20
          ? "text-amber-300"
          : "text-rose-400";
  const title =
    years === null
      ? t("chart.payback.unknown", { horizon: format.years(horizon) })
      : t("chart.payback.title", { years: format.years(years), horizon: format.years(horizon) });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[11px] font-medium tracking-[0.2em] text-slate-400 uppercase">
          {t("chart.payback.label")}
        </span>
        <span className={`text-[22px] leading-none font-semibold tabular-nums ${valueTone}`}>
          {format.years(years)}
        </span>
      </div>

      <svg {...frameProps(title, height)}>
        <title>{title}</title>
        <defs>
          <linearGradient id={trackId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={SLATE_700} stopOpacity={0.9} />
            <stop offset="100%" stopColor={SLATE_700} stopOpacity={0.4} />
          </linearGradient>
          <clipPath id={clipId}>
            <rect x={0} y={trackTop} width={CHART_WIDTH} height={trackHeight} rx={trackHeight / 2} />
          </clipPath>
        </defs>

        <rect
          x={0}
          y={trackTop}
          width={CHART_WIDTH}
          height={trackHeight}
          rx={trackHeight / 2}
          fill={`url(#${trackId})`}
        />

        <g clipPath={`url(#${clipId})`}>
          {zones.map((zone) => (
            <rect
              key={zone.color}
              x={xOf(zone.from)}
              y={trackTop}
              width={Math.max(0, xOf(zone.to) - xOf(zone.from))}
              height={trackHeight}
              fill={zone.color}
              fillOpacity={0.55}
            />
          ))}
        </g>

        {[10, 20].map((boundary) =>
          boundary < horizon ? (
            <g key={boundary}>
              <line
                x1={xOf(boundary)}
                x2={xOf(boundary)}
                y1={trackTop}
                y2={trackBottom}
                stroke={alpha(PANEL_BACKGROUND, 0.75)}
                strokeWidth={1}
              />
              <text
                x={xOf(boundary)}
                y={trackBottom + 16}
                textAnchor="middle"
                fontSize={LABEL_FONT}
                fill={AXIS_TEXT}
              >
                {format.years(boundary)}
              </text>
            </g>
          ) : null,
        )}

        <text x={0} y={trackBottom + 16} fontSize={LABEL_FONT} fill={AXIS_TEXT}>
          {format.years(0)}
        </text>
        <text
          x={CHART_WIDTH}
          y={trackBottom + 16}
          textAnchor="end"
          fontSize={LABEL_FONT}
          fill={AXIS_TEXT}
        >
          {format.years(horizon)}
        </text>

        {markerX === null ? null : (
          <g>
            {/* A native hover answer on the marker. */}
            <title>
              {t("chart.payback.point", {
                years: format.years(years),
                horizon: format.years(horizon),
              })}
            </title>
            <line
              x1={markerX}
              x2={markerX}
              y1={trackTop - 7}
              y2={trackBottom + 7}
              stroke={SLATE_400}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <circle
              cx={markerX}
              cy={trackTop + trackHeight / 2}
              r={5}
              fill={PANEL_BACKGROUND}
              stroke={SLATE_400}
              strokeWidth={2}
            />
          </g>
        )}
      </svg>
    </div>
  );
};
