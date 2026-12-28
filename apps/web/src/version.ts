/**
 * The version this bundle was built from.
 *
 * `vite.config.ts` defines it from the root `package.json`, so a release is one number to bump and
 * the footer, the changelog and the tag cannot drift apart. A build that skipped the define — a bare
 * test run, a shell that imported the module directly — reads `"0.0.0"`, which is visibly not a
 * release rather than a wrong one.
 */
export const APP_VERSION: string =
  typeof import.meta.env.APP_VERSION === "string" && import.meta.env.APP_VERSION !== ""
    ? import.meta.env.APP_VERSION
    : "0.0.0";

/** Where the project lives; the footer links it, so a fork has one place to point at its origin. */
export const PROJECT_URL = "https://github.com/Lasout/PVScale";
