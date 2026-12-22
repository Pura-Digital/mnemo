import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PuraInferenceClient, Usage } from "@pura-ai/sdk";
import { Loader2 } from "../icons";
import { cn } from "../lib/utils";
import {
  formatUsageDate,
  formatUsagePercentLabel,
  parseUsagePercent,
} from "../../lib/puraUsageDisplay";

function barFillWidth(usedPercent: number): string {
  if (usedPercent <= 0) return "0%";
  return `${Math.max(usedPercent, 0.75)}%`;
}

function UsageMeter({
  label,
  usedPercent,
  remainingLabel,
  compact,
}: {
  label: string;
  usedPercent: number;
  remainingLabel: string;
  compact?: boolean;
}) {
  const tone =
    usedPercent >= 100
      ? "bg-destructive"
      : usedPercent >= 85
        ? "bg-warning"
        : "bg-emerald-600 dark:bg-emerald-500";

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2"}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium text-foreground">{label}</span>
        <span className="text-xs font-semibold tabular-nums text-foreground">
          {formatUsagePercentLabel(usedPercent)}
        </span>
      </div>
      <div
        className={cn(
          "overflow-hidden rounded-full bg-muted/90 ring-1 ring-inset ring-border/40 dark:bg-muted/50",
          compact ? "h-2" : "h-2.5"
        )}
        role="progressbar"
        aria-valuenow={usedPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500 ease-out", tone)}
          style={{ width: barFillWidth(usedPercent) }}
        />
      </div>
      {!compact ? (
        <p className="text-[11px] leading-snug text-muted-foreground">{remainingLabel}</p>
      ) : null}
    </div>
  );
}

export function PuraUsagePanel({
  client,
  refreshKey,
  embedded = true,
  compact = false,
}: {
  client: Pick<PuraInferenceClient, "usage">;
  refreshKey?: string | number;
  /** When true, omits the outer card chrome (for use inside SettingsPanel). */
  embedded?: boolean;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<{
    usage?: Usage;
    error?: string;
    loading: boolean;
  }>({ loading: true });

  useEffect(() => {
    let active = true;
    setState({ loading: true });
    client.usage().then(
      (usage) => {
        if (active) setState({ usage, loading: false });
      },
      (error) => {
        if (active) {
          setState({
            error: error instanceof Error ? error.message : "usage_failed",
            loading: false,
          });
        }
      }
    );
    return () => {
      active = false;
    };
  }, [client, refreshKey]);

  const locale = i18n.resolvedLanguage || i18n.language || "en";

  const blockKey = state.usage?.blocked_reason
    ? `settingsPage.puraLlm.usage.blocks.${state.usage.blocked_reason}`
    : null;
  const blockMessage =
    state.usage?.blocked_reason && blockKey && i18n.exists(blockKey)
      ? t(blockKey)
      : state.usage?.blocked_reason
        ? t("settingsPage.puraLlm.usage.blocks.subscription_inactive")
        : null;

  const rootClass = embedded
    ? cn("w-full", compact ? "space-y-3" : "space-y-4")
    : "w-full space-y-4 rounded-lg border border-border/80 p-4";

  return (
    <div className={rootClass} aria-label={t("settingsPage.puraLlm.usageTitle")}>
      {!compact ? (
        <div>
          <p className="text-xs font-semibold tracking-tight text-foreground">
            {embedded ? t("settingsPage.puraLlm.usageTitle") : t("settingsPage.puraLlm.usage.cardTitle")}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground/90">
            {t("settingsPage.puraLlm.usage.cardSubtitle")}
          </p>
        </div>
      ) : (
        <p className="text-xs font-medium text-foreground">{t("settingsPage.puraLlm.usageTitle")}</p>
      )}

      {state.loading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          {t("settingsPage.puraLlm.usage.loading")}
        </div>
      ) : null}

      {state.error ? (
        <p className="text-xs text-destructive" role="alert">
          {t("settingsPage.puraLlm.usage.unavailable", { error: state.error })}
        </p>
      ) : null}

      {state.usage && !state.loading ? (
        <>
          {blockMessage ? (
            <p
              role="alert"
              className={cn(
                "text-xs text-destructive",
                compact
                  ? ""
                  : "rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2"
              )}
            >
              {blockMessage}
            </p>
          ) : null}

          <div className={compact ? "space-y-3" : "space-y-4 rounded-lg bg-muted/30 p-3.5 ring-1 ring-inset ring-border/50 dark:bg-muted/15"}>
            <UsageMeter
              label={t("settingsPage.puraLlm.usage.monthly")}
              usedPercent={parseUsagePercent(state.usage.monthly_used_percent)}
              remainingLabel={t("settingsPage.puraLlm.usage.remaining", {
                percent: parseUsagePercent(state.usage.monthly_remaining_percent).toFixed(1),
              })}
              compact={compact}
            />
            {!compact ? <div className="border-t border-border/40" aria-hidden="true" /> : null}
            <UsageMeter
              label={t("settingsPage.puraLlm.usage.weekly")}
              usedPercent={parseUsagePercent(state.usage.weekly_used_percent)}
              remainingLabel={t("settingsPage.puraLlm.usage.remaining", {
                percent: parseUsagePercent(state.usage.weekly_remaining_percent).toFixed(1),
              })}
              compact={compact}
            />
          </div>

          {!compact ? (
            <dl className="grid gap-3 text-xs sm:grid-cols-2 sm:gap-4">
              <div className="rounded-md border border-border/40 bg-card/40 px-3 py-2 dark:bg-surface-2/30">
                <dt className="text-muted-foreground">{t("settingsPage.puraLlm.usage.weeklyReset")}</dt>
                <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                  {formatUsageDate(state.usage.weekly_reset_at, locale)}
                </dd>
              </div>
              <div className="rounded-md border border-border/40 bg-card/40 px-3 py-2 dark:bg-surface-2/30">
                <dt className="text-muted-foreground">{t("settingsPage.puraLlm.usage.periodEnd")}</dt>
                <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                  {formatUsageDate(state.usage.period_end, locale)}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {t("settingsPage.puraLlm.usage.weeklyReset")}: {formatUsageDate(state.usage.weekly_reset_at, locale)}
              {" · "}
              {t("settingsPage.puraLlm.usage.periodEnd")}: {formatUsageDate(state.usage.period_end, locale)}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}
