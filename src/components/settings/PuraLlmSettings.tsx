import { ConnectPuraLLM } from "@pura-ai/react";
import { PuraUsagePanel } from "./PuraUsagePanel";
import { useTranslation } from "react-i18next";
import puraLogo from "../../assets/pura_logo.svg";
import {
  getPuraConnectClientOptions,
  getPuraBrowserConnectionOptions,
  isPuraConnectConfigured,
} from "../../config/puraConnect";
import { usePuraLlm } from "../../hooks/usePuraLlm";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Loader2 } from "../icons";
import { SettingsPanel, SettingsPanelRow, SettingsRow, SectionHeader } from "../ui/SettingsSection";
import { useToast } from "../ui/useToast";

function DesktopConnectButton({
  busy,
  disabled,
  onConnect,
}: {
  busy: boolean;
  disabled?: boolean;
  onConnect: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      disabled={disabled || busy}
      aria-busy={busy}
      onClick={onConnect}
      className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium text-[#111] shadow-sm transition-opacity disabled:opacity-60 dark:bg-white"
    >
      {busy ? (
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
      ) : (
        <img src={puraLogo} width={24} height={24} alt="" aria-hidden="true" decoding="async" draggable={false} />
      )}
      {t("settingsPage.puraLlm.connectButton")}
    </button>
  );
}

type PuraLlmSettingsProps = {
  variant?: "default" | "compact";
};

export default function PuraLlmSettings({ variant = "default" }: PuraLlmSettingsProps) {
  const compact = variant === "compact";
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const locale = i18n.language?.startsWith("en") ? "en" : "it";
  const connectOptions = getPuraConnectClientOptions();
  const browserOptions = getPuraBrowserConnectionOptions(locale);
  const { connection, client, busy, error, connect, disconnect, usageRefreshKey } = usePuraLlm();
  const isDesktop = Boolean(window.electronAPI?.puraStartConnection);
  const puraConnectUiReady = isPuraConnectConfigured();

  if (!puraConnectUiReady) {
    return (
      <div className="space-y-5">
        {!compact ? (
          <SectionHeader
            title={t("settingsPage.puraLlm.title")}
            description={t("settingsPage.puraLlm.notConfiguredDescription")}
          />
        ) : null}
        <SettingsPanel>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.puraLlm.notConfiguredTitle")}
              description={compact ? undefined : t("settingsPage.puraLlm.notConfiguredHint")}
            >
              <Badge variant="warning">{t("settingsPage.puraLlm.notConfiguredBadge")}</Badge>
            </SettingsRow>
          </SettingsPanelRow>
        </SettingsPanel>
      </div>
    );
  }

  const connectionDescription = connection.connected
    ? t("settingsPage.puraLlm.connectedDescription", {
        id: connection.puraUserId ?? "—",
      })
    : compact
      ? undefined
      : t("settingsPage.puraLlm.disconnectedDescription");

  return (
    <div className={compact ? "space-y-3" : "space-y-5"}>
      {!compact ? (
        <SectionHeader
          title={t("settingsPage.puraLlm.title")}
          description={t("settingsPage.puraLlm.description")}
        />
      ) : null}
      <SettingsPanel>
        <SettingsPanelRow>
          <SettingsRow
            label={compact ? t("settingsPage.puraLlm.title") : t("settingsPage.puraLlm.connectionLabel")}
            description={connectionDescription}
          >
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Badge variant={connection.connected ? "success" : "outline"}>
                {connection.connected
                  ? t("settingsPage.puraLlm.connectedBadge")
                  : t("settingsPage.puraLlm.disconnectedBadge")}
              </Badge>
              {connection.connected ? (
                <Button variant="outline" size="sm" disabled={busy} onClick={() => void disconnect()}>
                  {busy ? <Loader2 className="size-3.5 animate-spin" /> : t("settingsPage.puraLlm.disconnect")}
                </Button>
              ) : isDesktop ? (
                <DesktopConnectButton busy={busy} onConnect={() => void connect()} />
              ) : (
                <div id="pura-connect-mount">
                  <ConnectPuraLLM
                    options={{
                      apiBase: connectOptions.apiBase,
                      clientId: connectOptions.clientId,
                      redirectUri: browserOptions.redirectUri,
                      locale,
                    }}
                    onError={(err) => {
                      const message = err instanceof Error ? err.message : String(err);
                      toast({ title: message, variant: "destructive" });
                    }}
                    disabled={busy}
                  />
                </div>
              )}
            </div>
          </SettingsRow>
          {error ? (
            <p className="mt-2 text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </SettingsPanelRow>

        {!connection.connected && !compact ? (
          <SettingsPanelRow>
            <div className="rounded-lg border border-border/80 bg-muted/20 p-4 space-y-3 dark:bg-muted/10">
              <div>
                <h4 className="text-xs font-semibold text-foreground">{t("settingsPage.puraLlm.puraConnectTitle")}</h4>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {t("settingsPage.puraLlm.puraConnectHint")}
                </p>
              </div>
              <div id="pura-connect-mount">
                {isDesktop ? (
                  <DesktopConnectButton busy={busy} onConnect={() => void connect()} />
                ) : (
                  <ConnectPuraLLM
                    options={{
                      apiBase: connectOptions.apiBase,
                      clientId: connectOptions.clientId,
                      redirectUri: browserOptions.redirectUri,
                      locale,
                    }}
                    onError={(err) => {
                      const message = err instanceof Error ? err.message : String(err);
                      toast({ title: message, variant: "destructive" });
                    }}
                    disabled={busy}
                  />
                )}
              </div>
            </div>
          </SettingsPanelRow>
        ) : null}

        {connection.connected && client ? (
          <SettingsPanelRow>
            <PuraUsagePanel client={client} refreshKey={usageRefreshKey} embedded compact={compact} />
          </SettingsPanelRow>
        ) : null}
      </SettingsPanel>
    </div>
  );
}
