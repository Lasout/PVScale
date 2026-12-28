import type { ReactElement } from "react";

import { useAppName } from "@/app-name";
import { useI18n } from "@/i18n/provider";
import { APP_VERSION } from "@/version";

/**
 * The top of the printed study: the app, the site, the day the study was run, the release it ran
 * on, and the line the app signs every page with.
 *
 * It is `print-only`, so it paints nothing on screen: the page already says all of this in its
 * header, its aside and its footer, and a sheet read away from the app has none of those. A credit
 * line at the end comes from the shell's own footer, which a printed page already carries.
 */
export const PrintHeader = (props: {
  readonly site: string;
  readonly at: Date;
}): ReactElement => {
  const { t, format } = useI18n();
  const appName = useAppName();

  return (
    <div className="print-only">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-2">
        <p className="text-[18px] leading-none font-semibold tracking-tight text-slate-100">
          {appName}
        </p>
        <p className="text-[11px] tabular-nums text-slate-400">
          {t("print.release", { version: APP_VERSION })}
        </p>
      </div>
      <p className="mt-2 text-[12px] text-slate-300">
        {t("print.site", { site: props.site })}
        {" · "}
        {t("print.studyDate", { date: format.date(props.at) })}
      </p>
      <p className="mt-1 text-[11px] text-slate-400">{t("print.credit")}</p>
    </div>
  );
};
