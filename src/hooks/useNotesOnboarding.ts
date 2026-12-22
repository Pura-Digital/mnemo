import { useState, useCallback } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  selectIsCloudNoteFormattingMode,
  selectPolicyEffectiveSettings,
  selectResolvedNoteFormatting,
  useSettingsStore,
} from "../stores/settingsStore";
import { useUsage } from "./useUsage";
import { usePolicySnapshot } from "./usePolicy";
import { usePuraLlm } from "./usePuraLlm";
import { isMnemoStandaloneProduct } from "../config/mnemoProduct";

interface UseNotesOnboardingReturn {
  isComplete: boolean;
  isProUser: boolean;
  isProLoading: boolean;
  isLLMConfigured: boolean;
  complete: () => void;
}

export function useNotesOnboarding(): UseNotesOnboardingReturn {
  const usage = useUsage();
  const isProUser = usage?.hasPaidAccess === true;
  const isProLoading = usage !== null && usage.status !== "success";
  const policyState = usePolicySnapshot();
  const { connection: puraConnection } = usePuraLlm();
  const { formattingModel, formattingMode, isCloudFormatting } = useSettingsStore(
    useShallow((settings) => {
      const effective = selectPolicyEffectiveSettings(settings, policyState);
      const formatting = selectResolvedNoteFormatting(effective);
      return {
        formattingModel: formatting.model,
        formattingMode: formatting.mode,
        isCloudFormatting: selectIsCloudNoteFormattingMode(effective),
      };
    })
  );

  const [isComplete, setIsComplete] = useState(
    () => localStorage.getItem("notesOnboardingComplete") === "true"
  );

  const isHostedFormatting =
    isCloudFormatting || formattingMode === "pura" || formattingMode === "mnemo";
  const isLLMConfigured = isHostedFormatting
    ? !isMnemoStandaloneProduct() || (puraConnection.configured && puraConnection.connected)
    : !!formattingModel;

  const complete = useCallback(() => {
    localStorage.setItem("notesOnboardingComplete", "true");
    setIsComplete(true);
  }, []);

  return { isComplete, isProUser, isProLoading, isLLMConfigured, complete };
}
