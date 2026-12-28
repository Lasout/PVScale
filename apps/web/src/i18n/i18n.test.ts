// The translation band, checked where a reader would notice a difference: the words a message
// fills, the way each language writes a figure, and the locale a request names.
//
// The French assertions spell their spaces out (`\u202f` narrow no-break, `\u00a0` no-break) so that
// a change of typography fails here instead of on a page.
import { describe, expect, test } from "bun:test";

import {
  formatEur,
  formatEurSigned,
  formatKwh,
  formatKwhAxis,
  formatKw,
  formatNumber,
  formatPct,
  formatYears,
  hourLabel,
  monthShort,
} from "@/components/format";
import { t } from "@/i18n";
import { en } from "@/i18n/en";
import { fr } from "@/i18n/fr";
import { cookieValue, localeCookie, resolveLocale } from "@/i18n/locale";

describe("the locale of a request", () => {
  test("a cookie's own value names a language", () => {
    expect(resolveLocale("fr")).toBe("fr");
    expect(resolveLocale("en")).toBe("en");
    expect(resolveLocale("en-GB")).toBe("en");
    expect(resolveLocale("fr-CA")).toBe("fr");
  });

  test("an Accept-Language header ranks its entries by quality", () => {
    expect(resolveLocale("en;q=0.9")).toBe("en");
    expect(resolveLocale("de-DE,en;q=0.7")).toBe("en");
    expect(resolveLocale("fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(resolveLocale("en-GB,en;q=0.9,fr;q=0.4")).toBe("en");
  });

  test("nothing said, or nothing the app speaks, is French", () => {
    expect(resolveLocale(undefined)).toBe("fr");
    expect(resolveLocale("")).toBe("fr");
    expect(resolveLocale("de")).toBe("fr");
    // `q=0` refuses a language; it does not rank it last.
    expect(resolveLocale("en;q=0")).toBe("fr");
  });

  test("the cookie the switch writes is the one resolution reads", () => {
    expect(localeCookie("en")).toBe("PVSCALE_LOCALE=en; path=/; max-age=31536000; samesite=lax");
    expect(cookieValue(localeCookie("en"))).toBe("en");
    expect(cookieValue("other=1; PVSCALE_LOCALE=fr; tail=2")).toBe("fr");
    expect(cookieValue(undefined)).toBeUndefined();
  });
});

describe("the dictionaries", () => {
  test("French and English have exactly the same keys", () => {
    expect(Object.keys(en).toSorted()).toEqual(Object.keys(fr).toSorted());
  });

  test("a message fills the values its sentence varies in, in each language", () => {
    expect(t("fr", "form.location.plane", { index: "2", share: "50" })).toBe("Pan 2 · 50 %");
    expect(t("en", "form.location.plane", { index: "2", share: "50" })).toBe("Plane 2 · 50%");
    expect(t("en", "results.verdict.pertinente")).toBe("Worth it");
    expect(t("fr", "results.verdict.pertinente")).toBe("Pertinente");
  });
});

describe("the French formatters", () => {
  test("group thousands with a narrow no-break space and decimal with a comma", () => {
    expect(formatNumber(12345.678, 1)).toBe("12\u202f345,7");
    expect(formatPct(0.62)).toBe("62\u00a0%");
    expect(formatKwh(12345)).toBe("12\u202f345\u00a0kWh");
    expect(formatKwhAxis(12000)).toBe("12,0\u00a0MWh");
  });

  test("write an amount with a typographic minus and the euro after the figure", () => {
    expect(formatEur(-512)).toBe("\u2212512\u00a0€");
    expect(formatEurSigned(1234)).toBe("+1\u202f234\u00a0€");
    expect(formatEurSigned(-512)).toBe("\u2212512\u00a0€");
  });

  test("count years, name months and read a clock the French way", () => {
    expect(formatYears(1.5)).toBe("1,5\u00a0ans");
    expect(formatYears(0.4)).toBe("0\u00a0an");
    expect(formatYears(42)).toBe(">\u00a040\u00a0ans");
    expect(formatKw(6)).toBe("6\u00a0kWc");
    expect(monthShort(1)).toBe("janv.");
    expect(hourLabel(13)).toBe("13\u00a0h");
  });
});

describe("the English formatters", () => {
  test("group thousands with a comma and decimal with a dot", () => {
    expect(formatNumber(12345.678, 1, "en")).toBe("12,345.7");
    expect(formatPct(0.62, 0, "en")).toBe("62%");
    expect(formatKwh(12345, undefined, "en")).toBe("12,345\u00a0kWh");
    expect(formatKwhAxis(12000, "en")).toBe("12.0\u00a0MWh");
  });

  test("put the euro ahead of the figure, the minus ahead of the euro", () => {
    expect(formatEur(1234, 0, "en")).toBe("€1,234");
    expect(formatEur(-512, 0, "en")).toBe("\u2212€512");
    expect(formatEurSigned(1234, "en")).toBe("+€1,234");
  });

  test("name a peak kilowatt kWp, months in three letters and a twelve-hour clock", () => {
    expect(formatYears(1.5, "en")).toBe("1.5\u00a0years");
    expect(formatYears(0.4, "en")).toBe("0\u00a0years");
    expect(formatYears(42, "en")).toBe(">\u00a040\u00a0years");
    expect(formatKw(6, "en")).toBe("6\u00a0kWp");
    expect(monthShort(1, "en")).toBe("Jan");
    expect(hourLabel(13, "en")).toBe("1\u00a0pm");
    expect(hourLabel(0, "en")).toBe("12\u00a0am");
    expect(hourLabel(12, "en")).toBe("12\u00a0pm");
  });
});
