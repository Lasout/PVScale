// The interactive charts, driven the way a reader drives them: a pointer, a finger and the arrow
// keys, read back through the floating legend and the crosshair they draw.
//
// jsdom lays nothing out, so every box is zero-sized: `getBoundingClientRect` is stubbed to a
// 720×240 frame, which is the width the charts are drawn in. The hit area is therefore located by
// its `fill="transparent"`, the only rect on a chart that answers events.
import { afterEach, describe, expect, test } from "bun:test";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { DayProfile, MonthlyBars, SizingCurve, YearOverview } from "./components/charts";

const BOX = { x: 0, y: 0, top: 0, left: 0, right: 720, bottom: 240, width: 720, height: 240 };

const originalBox = Element.prototype.getBoundingClientRect;

const stubBox = (): void => {
  Element.prototype.getBoundingClientRect = () => ({ ...BOX, toJSON: () => BOX }) as DOMRect;
};

afterEach(() => {
  Element.prototype.getBoundingClientRect = originalBox;
  cleanup();
});

const months = Array.from({ length: 12 }, (_, index) => ({
  production: 100 + index * 10,
  consumption: 300 - index * 5,
  injected: index * 4,
}));

const day = Array.from({ length: 24 }, (_, hour) => ({
  production: hour === 13 ? 3120 : 0,
  consumption: 250,
  discharged: 0,
  imported: 250,
}));

const year = Array.from({ length: 365 }, (_, index) => ({
  production: 200 + (index % 12),
  selfConsumed: 120,
  injected: 80 + (index % 12),
  consumption: 400,
}));

const sizing = [
  { kwc: 1, npv: -3000, savings: 300, selected: false },
  { kwc: 3, npv: -1000, savings: 900, selected: false },
  { kwc: 6, npv: 2000, savings: 1600, selected: true },
  { kwc: 9, npv: 3000, savings: 1900, selected: false },
];

/** The hit area: the transparent rect the charts stretch over their plot. */
const hitArea = (): Element => {
  const rects = [...document.querySelectorAll("svg rect")].filter(
    (node) => node.getAttribute("fill") === "transparent",
  );

  if (rects.length === 0) {
    throw new Error("no hit area");
  }

  return rects[0] as Element;
};

const crosshairs = (): readonly Element[] =>
  [...document.querySelectorAll("svg line")].filter((node) => node.getAttribute("stroke-dasharray") === "3 3");

describe("the chart cursor", () => {
  test("a hover puts the legend beside the pointer and draws the crosshair", () => {
    stubBox();
    render(<MonthlyBars data={months} />);

    const live = document.querySelector('[aria-live="polite"]');

    expect(live?.textContent).toBe("");

    // The stub box is the whole 720-unit frame, so 360 is the middle: the 7th month.
    fireEvent.pointerMove(hitArea(), { clientX: 360, clientY: 120 });

    expect(live?.textContent).toContain("juil.");

    const lines = crosshairs();

    expect(lines.length).toBe(1);

    const x = Number(lines[0]?.getAttribute("x1"));

    expect(Number.isFinite(x)).toBe(true);
    expect(x).toBeGreaterThan(300);
    expect(x).toBeLessThan(420);
  });

  test("the last month answers the right edge, the first the left", () => {
    stubBox();
    render(<MonthlyBars data={months} />);

    const live = document.querySelector('[aria-live="polite"]');

    fireEvent.pointerMove(hitArea(), { clientX: 10, clientY: 80 });

    expect(live?.textContent).toContain("janv.");

    fireEvent.pointerMove(hitArea(), { clientX: 715, clientY: 80 });

    expect(live?.textContent).toContain("d\u00e9c.");
  });

  test("leaving hides the legend and removes the crosshair", () => {
    stubBox();
    render(<MonthlyBars data={months} />);

    fireEvent.pointerMove(hitArea(), { clientX: 200, clientY: 80 });

    expect(crosshairs().length).toBe(1);

    fireEvent.pointerLeave(hitArea());

    expect(crosshairs().length).toBe(0);
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe("");
  });

  test("the arrow keys walk the slots and Escape clears them", () => {
    stubBox();
    render(<DayProfile data={day} />);

    const svg = document.querySelector('svg[tabindex="0"]');

    if (svg === null) {
      throw new Error("no focusable chart");
    }

    fireEvent.keyDown(svg, { key: "ArrowRight" });

    const live = document.querySelector('[aria-live="polite"]');

    expect(live?.textContent).toContain("0\u00a0h");

    fireEvent.keyDown(svg, { key: "End" });

    expect(live?.textContent).toContain("23\u00a0h");

    fireEvent.keyDown(svg, { key: "ArrowLeft" });

    expect(live?.textContent).toContain("22\u00a0h");

    fireEvent.keyDown(svg, { key: "Escape" });

    expect(live?.textContent).toBe("");
  });

  test("an uneven curve picks the point nearest the pointer", () => {
    stubBox();
    render(<SizingCurve data={sizing} />);

    const live = document.querySelector('[aria-live="polite"]');

    // 6 kWc sits at 5/8 of the plot: a third across is the 3 kWc point.
    fireEvent.pointerMove(hitArea(), { clientX: 250, clientY: 100 });

    expect(live?.textContent).toContain("3");

    fireEvent.pointerMove(hitArea(), { clientX: 470, clientY: 100 });

    expect(live?.textContent).toContain("6");
  });

  test("an empty chart answers nothing rather than throwing", () => {
    stubBox();
    render(<MonthlyBars data={[]} />);

    fireEvent.pointerMove(hitArea(), { clientX: 100, clientY: 100 });
    fireEvent.keyDown(document.querySelector('svg[tabindex="0"]') as Element, { key: "End" });

    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe("");
    expect(crosshairs().length).toBe(0);
  });

  test("the year overview stays finite and readable under the pointer", () => {
    stubBox();
    render(<YearOverview data={year} />);

    fireEvent.pointerMove(hitArea(), { clientX: 500, clientY: 90 });

    const text = document.querySelector('[aria-live="polite"]')?.textContent ?? "";

    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toContain("NaN");
    expect(text).not.toContain("undefined");
    expect(screen.getByRole("img").getAttribute("aria-label")).toBeTruthy();
  });
});
