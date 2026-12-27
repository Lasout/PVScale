import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";

import { tariffs } from "@/api/generated/sdk.gen";
import { unwrap } from "@/api/unwrap";

/**
 * The tariff grid, validated at the client boundary: `/api/tariffs` serves it untyped on purpose,
 * because its shape follows each CRE revision. Parsing it once here gives the form and the method
 * page the same typed view, and fails loudly instead of rendering an empty picker.
 */
export const catalogSchema = z.object({
  effective_date: z.string(),
  next_revision: z.string().optional(),
  is_current: z.boolean().optional(),
  options: z.array(
    z.object({
      id: z.enum(["base", "hphc", "tempo"]),
      label: z.string(),
      description: z.string(),
      kva: z.array(z.number()),
      subscription: z.record(z.string(), z.number()),
    })
  ),
  hc_presets: z.array(z.object({ id: z.string(), label: z.string() })),
  market: z.object({
    capex_per_kwc_default: z.number(),
    battery_per_kwh_default: z.number(),
  }),
  sources: z.array(z.object({ label: z.string(), url: z.string() })),
  injection: z.object({
    eur_per_kwh: z.number(),
    surcharge_eur_per_year: z.number(),
    indexation_pct: z.number(),
    note: z.string(),
  }),
  prime_autoconsommation_eur_per_kwc: z.number(),
});

export type Catalog = z.infer<typeof catalogSchema>;
export type TariffOption = Catalog["options"][number]["id"];

export const tariffsQuery = queryOptions({
  queryKey: ["tariffs"],
  queryFn: async () => catalogSchema.parse(await unwrap(tariffs({ throwOnError: true }))),
  staleTime: 60 * 60 * 1000,
});
