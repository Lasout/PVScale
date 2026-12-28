import type { ReactElement, ReactNode } from "react";

import { formatNumber } from "@/components/format";

/**
 * The design primitives of the sizing screens: dark "solar control room" surfaces, a 11px tracked
 * uppercase label voice, tabular figures for anything numeric. Every interactive element carries a
 * visible label and the same amber focus ring, and no hover state moves a box, so nothing shifts
 * under the pointer.
 */

/**
 * The card surface every panel is built from. `pv-card` paints nothing: it is the handle the print
 * stylesheet (`index.css`) uses to give a card a white sheet, a hairline border and the promise
 * that it will not be cut across two pages.
 */
const SURFACE = "pv-card rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-sm";

/** The one focus treatment of the app. */
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60";

/** The tracked uppercase voice used for labels and eyebrows. */
const LABEL = "text-[11px] font-medium uppercase tracking-[0.2em] text-slate-400";

/** The frame of a text or number field; the ring lives on the frame so the input stays seamless. */
const FIELD_FRAME =
  "flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] px-3 transition-colors focus-within:ring-2 focus-within:ring-amber-300/60";

/** The input inside a field frame: no border of its own, no outline. */
const FIELD_INPUT =
  "w-full min-w-0 bg-transparent py-2.5 text-[14px] tabular-nums text-slate-100 outline-none placeholder:text-slate-500 disabled:cursor-not-allowed disabled:opacity-50";

/** The colour each tone paints a figure with; solar borrows the accent gradient. */
const TONE_TEXT = {
  solar: "bg-linear-to-r from-amber-300 via-amber-400 to-orange-500 bg-clip-text text-transparent",
  money: "text-emerald-400",
  grid: "text-sky-400",
  battery: "text-violet-400",
  neutral: "text-slate-100",
} as const;

const CHIP_TONE = {
  solar: "border-amber-300/30 bg-amber-300/10 text-amber-200",
  money: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  warn: "border-orange-400/30 bg-orange-400/10 text-orange-200",
  danger: "border-rose-400/30 bg-rose-400/10 text-rose-300",
  neutral: "border-white/10 bg-white/[0.06] text-slate-300",
  battery: "border-violet-400/30 bg-violet-400/10 text-violet-300",
} as const;

const CALLOUT_TONE = {
  info: { panel: "border-sky-400/25 bg-sky-400/[0.07]", title: "text-sky-300" },
  warn: { panel: "border-amber-300/25 bg-amber-300/[0.07]", title: "text-amber-200" },
  danger: { panel: "border-rose-400/25 bg-rose-400/[0.07]", title: "text-rose-300" },
  success: { panel: "border-emerald-400/25 bg-emerald-400/[0.07]", title: "text-emerald-300" },
} as const;

const BUTTON_VARIANT = {
  primary:
    "border border-transparent bg-linear-to-r from-amber-300 via-amber-400 to-orange-500 font-semibold text-slate-950 hover:brightness-105",
  ghost: "border border-white/10 bg-transparent text-slate-200 hover:bg-white/[0.06]",
  subtle: "border border-transparent bg-white/[0.06] text-slate-200 hover:bg-white/[0.1]",
} as const;

const PROGRESS_FILL = {
  solar: "bg-linear-to-r from-amber-300 via-amber-400 to-orange-500",
  money: "bg-emerald-400",
  grid: "bg-sky-400",
  battery: "bg-violet-400",
} as const;

/** An accessible, padded surface; `as` picks the semantic element for the block it holds. */
export const Card = (props: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly as?: "div" | "section";
}): ReactElement => {
  const Tag = props.as ?? "div";

  return (
    <Tag className={`${SURFACE} p-5 sm:p-6 ${props.className ?? ""}`}>{props.children}</Tag>
  );
};

/**
 * A card heading: an optional eyebrow, the title, an optional hint and an optional right slot.
 * `hideHintInPrint` drops the hint on paper, for the hints that teach a pointer gesture a sheet
 * cannot answer ("hover a month…").
 */
export const SectionTitle = (props: {
  readonly eyebrow?: string;
  readonly title: string;
  readonly hint?: string;
  readonly right?: ReactNode;
  readonly hideHintInPrint?: boolean;
}): ReactElement => (
  <div className="flex flex-wrap items-start justify-between gap-3">
    <div className="flex min-w-0 flex-col gap-1">
      {props.eyebrow === undefined ? null : (
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-amber-300/80">
          {props.eyebrow}
        </p>
      )}
      <h2 className="text-lg leading-tight font-semibold text-slate-100">{props.title}</h2>
      {props.hint === undefined ? null : (
        <p
          className={`text-[13px] leading-snug text-slate-400 ${
            props.hideHintInPrint === true ? "no-print" : ""
          }`}
        >
          {props.hint}
        </p>
      )}
    </div>
    {props.right === undefined ? null : <div className="shrink-0">{props.right}</div>}
  </div>
);

/** A label, a big tabular figure and an optional hint. `emphasis` is for the hero figure. */
export const Stat = (props: {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
  readonly tone?: "solar" | "money" | "grid" | "battery" | "neutral";
  readonly emphasis?: boolean;
}): ReactElement => (
  <div className="flex flex-col gap-1">
    <p className={LABEL}>{props.label}</p>
    <p
      className={`font-semibold tracking-tight tabular-nums ${
        props.emphasis === true
          ? "text-[32px] leading-none sm:text-[40px]"
          : "text-[26px] leading-none"
      } ${TONE_TEXT[props.tone ?? "neutral"]}`}
    >
      {props.value}
    </p>
    {props.hint === undefined ? null : (
      <p className="text-[13px] leading-snug text-slate-400">{props.hint}</p>
    )}
  </div>
);

/** A small status pill: a run state, a verdict, an equipment kind. */
export const Chip = (props: {
  readonly children: ReactNode;
  readonly tone?: "solar" | "money" | "warn" | "danger" | "neutral" | "battery";
}): ReactElement => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-[0.12em] uppercase ${
      CHIP_TONE[props.tone ?? "neutral"]
    }`}
  >
    {props.children}
  </span>
);

/** A toned note inside a card: an assumption, a caveat, a recommendation. */
export const Callout = (props: {
  readonly tone: "info" | "warn" | "danger" | "success";
  readonly title?: string;
  readonly children: ReactNode;
}): ReactElement => {
  const tone = CALLOUT_TONE[props.tone];

  return (
    <div className={`flex flex-col gap-1 rounded-2xl border p-4 ${tone.panel}`} role="note">
      {props.title === undefined ? null : (
        <p
          className={`text-[11px] font-medium tracking-[0.2em] uppercase ${tone.title}`}
        >
          {props.title}
        </p>
      )}
      <div className="text-[13px] leading-relaxed text-slate-300">{props.children}</div>
    </div>
  );
};

/** A labelled form row: the label, the caller's control, an optional suffix and hint. */
export const Field = (props: {
  readonly label: string;
  readonly hint?: string;
  readonly htmlFor?: string;
  readonly children: ReactNode;
  readonly suffix?: ReactNode;
}): ReactElement => (
  <div className="flex flex-col gap-2">
    <div className="flex items-baseline justify-between gap-3">
      <label htmlFor={props.htmlFor} className={LABEL}>
        {props.label}
      </label>
      {props.suffix === undefined ? null : (
        <span className="text-[11px] tabular-nums text-slate-400">{props.suffix}</span>
      )}
    </div>
    {props.children}
    {props.hint === undefined ? null : (
      <p className="text-[12px] leading-snug text-slate-400">{props.hint}</p>
    )}
  </div>
);

/** A numeric field with an optional unit inside the frame. */
export const NumberInput = (props: {
  readonly id: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly unit?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
}): ReactElement => (
  <div className={FIELD_FRAME}>
    <input
      id={props.id}
      type="number"
      inputMode="decimal"
      className={FIELD_INPUT}
      value={props.value}
      min={props.min}
      max={props.max}
      step={props.step}
      placeholder={props.placeholder}
      disabled={props.disabled}
      onChange={(event) => {
        const parsed = Number.parseFloat(event.target.value.replace(",", "."));

        // An empty field would send `NaN` up to the sizing maths; it falls back to the floor.
        props.onChange(Number.isFinite(parsed) ? parsed : (props.min ?? 0));
      }}
    />
    {props.unit === undefined ? null : (
      <span className="shrink-0 text-[12px] text-slate-400">{props.unit}</span>
    )}
  </div>
);

/** A single-line text field. */
export const TextInput = (props: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly type?: string;
  readonly autoComplete?: string;
}): ReactElement => (
  <div className={FIELD_FRAME}>
    <input
      id={props.id}
      type={props.type ?? "text"}
      autoComplete={props.autoComplete}
      className={FIELD_INPUT}
      value={props.value}
      placeholder={props.placeholder}
      onChange={(event) => {
        props.onChange(event.target.value);
      }}
    />
  </div>
);

/** A range with its value shown as a large number beside the track. */
export const Slider = (props: {
  readonly id: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
  readonly hint?: string;
}): ReactElement => {
  const hintId = `${props.id}-hint`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-4">
        <input
          id={props.id}
          type="range"
          className={`h-6 min-w-0 flex-1 cursor-pointer rounded-full accent-amber-300 ${FOCUS}`}
          value={props.value}
          min={props.min}
          max={props.max}
          step={props.step}
          aria-describedby={props.hint === undefined ? undefined : hintId}
          onChange={(event) => {
            const parsed = Number.parseFloat(event.target.value);

            if (Number.isFinite(parsed)) {
              props.onChange(parsed);
            }
          }}
        />
        <output
          htmlFor={props.id}
          className="shrink-0 text-right text-[26px] leading-none font-semibold tabular-nums text-slate-100"
        >
          {formatNumber(props.value, props.step >= 1 ? 0 : 1)}
          {props.unit === undefined ? null : (
            <span className="ml-1 text-[12px] font-normal text-slate-400">{props.unit}</span>
          )}
        </output>
      </div>
      {props.hint === undefined ? null : (
        <p id={hintId} className="text-[12px] leading-snug text-slate-400">
          {props.hint}
        </p>
      )}
    </div>
  );
};

/** A wrapping radiogroup of pill buttons, for a small closed set of choices. */
export const Segmented = <T extends string>(props: {
  readonly id: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string; readonly hint?: string }[];
  readonly onChange: (value: T) => void;
}): ReactElement => (
  <div id={props.id} role="radiogroup" className="flex flex-wrap gap-2">
    {props.options.map((option) => {
      const selected = option.value === props.value;

      return (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={selected}
          onClick={() => {
            props.onChange(option.value);
          }}
          className={`flex flex-col items-start rounded-2xl border px-3 py-2 text-left text-[13px] transition-colors ${FOCUS} ${
            selected
              ? "border-amber-300/50 bg-amber-300/15 text-amber-100"
              : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:text-slate-100"
          }`}
        >
          <span className="font-medium">{option.label}</span>
          {option.hint === undefined ? null : (
            <span className="text-[11px] leading-snug tracking-normal text-slate-400">
              {option.hint}
            </span>
          )}
        </button>
      );
    })}
  </div>
);

/** The action button: the amber primary one, a ghost one, or a quiet subtle one. */
export const Button = (props: {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly type?: "button" | "submit";
  readonly variant?: "primary" | "ghost" | "subtle";
  readonly disabled?: boolean;
  readonly full?: boolean;
}): ReactElement => (
  <button
    type={props.type ?? "button"}
    onClick={props.onClick}
    disabled={props.disabled}
    className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-[13px] transition-colors disabled:pointer-events-none disabled:opacity-50 ${FOCUS} ${
      BUTTON_VARIANT[props.variant ?? "primary"]
    } ${props.full === true ? "w-full" : ""}`}
  >
    {props.children}
  </button>
);

/** A spinner with a readable label, for a computation that takes a moment. */
export const Spinner = (props: { readonly label?: string }): ReactElement => (
  <span className="inline-flex items-center gap-2 text-[13px] text-slate-400" role="status">
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 animate-spin text-amber-300"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
    <span>{props.label ?? "Calcul en cours…"}</span>
  </span>
);

/** A bar for a 0-1 progress, toned by what it measures. */
export const Progress = (props: {
  readonly value: number;
  readonly tone?: "solar" | "money" | "grid" | "battery";
}): ReactElement => {
  const ratio = Number.isFinite(props.value) ? Math.min(1, Math.max(0, props.value)) : 0;

  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-white/10"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${PROGRESS_FILL[props.tone ?? "solar"]}`}
        style={{ width: `${ratio * 100}%` }}
      />
    </div>
  );
};

/** A pulsing placeholder that holds the space of the figure it stands in for. */
export const Skeleton = (props: { readonly className?: string }): ReactElement => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-2xl bg-white/[0.06] ${props.className ?? "h-4 w-full"}`}
  />
);

/** An on/off switch with its label and hint, announced as a switch. */
export const Toggle = (props: {
  readonly id: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly hint?: string;
}): ReactElement => {
  const labelId = `${props.id}-label`;
  const hintId = `${props.id}-hint`;

  return (
    <div className="flex items-start justify-between gap-4">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span id={labelId} className="text-[13px] font-medium text-slate-200">
          {props.label}
        </span>
        {props.hint === undefined ? null : (
          <span id={hintId} className="text-[12px] leading-snug text-slate-400">
            {props.hint}
          </span>
        )}
      </span>
      <button
        id={props.id}
        type="button"
        role="switch"
        aria-checked={props.checked}
        aria-labelledby={labelId}
        aria-describedby={props.hint === undefined ? undefined : hintId}
        onClick={() => {
          props.onChange(!props.checked);
        }}
        className={`flex h-6 w-11 shrink-0 items-center rounded-full border border-white/10 px-0.5 transition-colors ${FOCUS} ${
          props.checked ? "bg-linear-to-r from-amber-300 to-orange-500" : "bg-white/10"
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-5 w-5 rounded-full bg-slate-950 shadow transition-transform ${
            props.checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
};
