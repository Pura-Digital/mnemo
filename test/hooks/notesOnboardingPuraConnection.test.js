const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { createRoot } = require("react-dom/client");
const {
  createRendererServer,
  installBrowserGlobals,
  installHookDom,
} = require("../lib/rendererTestHarness");

test("Pura action setup follows connection and disconnection events", async (t) => {
  let root;
  t.after(async () => {
    if (root) await React.act(async () => root.unmount());
  });
  let connection = { configured: true, connected: false, puraUserId: null };
  let onConnectionChanged;
  installBrowserGlobals(t, {
    window: {
      electronAPI: {
        puraGetConnectionState: async () => connection,
        onPuraConnectionChanged: (listener) => {
          onConnectionChanged = listener;
          return () => {
            onConnectionChanged = null;
          };
        },
      },
    },
  });
  const container = installHookDom(t);
  const vite = await createRendererServer(t, {
    noExternal: ["react-i18next"],
    mockModules: {
      "react-i18next": `export const useTranslation = () => ({ i18n: { language: "it" } });`,
      "/config/puraConnect": `export const isPuraConnectConfigured = () => true;`,
      "/config/mnemoProduct": `export const isMnemoStandaloneProduct = () => true;`,
      "./useUsage": `export const useUsage = () => null;`,
      "./usePolicy": `export const usePolicySnapshot = () => null;`,
      "/stores/settingsStore": `
        export const selectPolicyEffectiveSettings = s => s;
        export const selectResolvedNoteFormatting = s => s;
        export const selectIsCloudNoteFormattingMode = () => true;
        export const useSettingsStore = selector => selector({ mode: "pura", model: "" });
      `,
      "/services/pura/puraInferenceClient": `
        export const readPuraConnectionFromStore = () => window.electronAPI.puraGetConnectionState();
        export const getPuraInferenceClient = () => null;
        export const resetPuraInferenceClient = () => {};
        export const persistPuraTokens = async () => {};
      `,
    },
  });
  const { useNotesOnboarding } = await vite.ssrLoadModule("/hooks/useNotesOnboarding.ts");
  let state;
  function Harness() {
    state = useNotesOnboarding();
    return null;
  }
  root = createRoot(container);
  await React.act(async () => root.render(React.createElement(Harness)));
  assert.equal(state.isLLMConfigured, false);

  connection = { configured: true, connected: true, puraUserId: 123 };
  await React.act(async () => onConnectionChanged());
  assert.equal(state.isLLMConfigured, true);

  connection = { configured: true, connected: false, puraUserId: null };
  await React.act(async () => onConnectionChanged());
  assert.equal(state.isLLMConfigured, false);
});
