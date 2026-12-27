import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { locationReverse, locationSearch } from "@/api/generated/sdk.gen";
import type { LocationHit } from "@/api/generated/types.gen";
import { unwrap } from "@/api/unwrap";
import { formatNumber } from "@/components/format";
import { Button, Callout, Field, Spinner, TextInput } from "@/components/ui";

export interface Site {
  readonly latitude: number;
  readonly longitude: number;
  readonly label: string;
}

const DEBOUNCE_MS = 350;

const searchQuery = (query: string) =>
  queryOptions({
    queryKey: ["location", query],
    queryFn: async () =>
      unwrap(locationSearch({ query: { q: query, limit: 5 }, throwOnError: true })),
    enabled: query.trim().length >= 3,
    staleTime: 60_000,
  });

/**
 * The site of the study: a typed address, a search hit, or the browser's own position. The
 * coordinates are what the study uses; the label is only ever shown back to the reader.
 */
export const LocationPicker = ({
  site,
  onChange,
}: {
  readonly site: Site;
  readonly onChange: (site: Site) => void;
}) => {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(query.trim());
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [query]);

  const { data, isFetching } = useQuery(searchQuery(debounced));

  const reverse = useMutation({
    mutationFn: async (point: { latitude: number; longitude: number }) => {
      const hit = await unwrap(
        locationReverse({
          query: { lat: point.latitude, lon: point.longitude },
          throwOnError: true,
        })
      );

      return hit;
    },
    onSuccess: (hit: LocationHit) => {
      onChange({ latitude: hit.latitude, longitude: hit.longitude, label: hit.label });
      setLocating(false);
    },
    onError: () => {
      setLocating(false);
      setGeoError("Aucune adresse connue pour cette position : utilisez la latitude et la longitude.");
    },
  });

  const locate = () => {
    setGeoError(null);

    if (typeof navigator === "undefined" || navigator.geolocation === undefined) {
      setGeoError("Ce navigateur ne partage pas de position.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = {
          latitude: Number(position.coords.latitude.toFixed(5)),
          longitude: Number(position.coords.longitude.toFixed(5)),
        };
        onChange({ ...point, label: "Position actuelle" });
        reverse.mutate(point);
      },
      () => {
        setLocating(false);
        setGeoError("Position refusée ou indisponible : cherchez votre adresse, ou saisissez les coordonnées.");
      },
      { timeout: 10_000, maximumAge: 60_000 }
    );
  };

  const results = data?.results ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Field
        label="Adresse, ville ou code postal"
        htmlFor="site-query"
        hint="La recherche se fait sur la base d'adresses française, puis OpenStreetMap hors de France."
      >
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <TextInput
              id="site-query"
              value={query}
              onChange={setQuery}
              placeholder="12 rue de la République, Lyon"
              autoComplete="postal-code"
            />
          </div>
          <Button variant="ghost" onClick={locate} disabled={locating}>
            {locating ? <Spinner label="Localisation…" /> : "Ma position"}
          </Button>
        </div>
      </Field>

      {isFetching && debounced.length >= 3 ? <Spinner label="Recherche d'adresses…" /> : null}

      {results.length === 0 ? null : (
        <ul className="flex flex-col gap-1.5">
          {results.map((hit) => (
            <li key={`${hit.label}-${hit.latitude}`}>
              <button
                type="button"
                onClick={() => {
                  onChange({ latitude: hit.latitude, longitude: hit.longitude, label: hit.label });
                  setQuery("");
                }}
                className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-[13px] text-slate-200 transition-colors hover:border-amber-300/40 hover:bg-amber-300/[0.08] focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none"
              >
                <span className="block truncate">{hit.label}</span>
                <span className="block text-[11px] tabular-nums text-slate-500">
                  {formatNumber(hit.latitude, 4)} · {formatNumber(hit.longitude, 4)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
        <p className="text-[13px] font-medium text-slate-100">{site.label}</p>
        <p className="text-[12px] tabular-nums text-slate-400">
          {formatNumber(site.latitude, 4)}° N · {formatNumber(site.longitude, 4)}° E
        </p>
      </div>

      {geoError === null ? null : (
        <Callout tone="warn" title="Localisation">
          {geoError}
        </Callout>
      )}
    </div>
  );
};
