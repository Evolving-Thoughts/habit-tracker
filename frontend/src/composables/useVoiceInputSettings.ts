import { readonly } from "vue";
import { asJson, deviceChoice } from "./device-choice";

/**
 * Spracheingabe on this device (docs/voice-input.md): on unless switched
 * off in Einstellungen. Off hides every microphone. One shared ref; no
 * server table, as a phone and a laptop may want it differently.
 */
export type VoiceInputSettings = {
  enabled: boolean;
};

export const VOICE_INPUT_STORAGE_KEY = "voice:input";

export const DEFAULT_VOICE_INPUT: Readonly<VoiceInputSettings> = {
  enabled: true,
};

/** What is stored, read as settings; undefined when it is none. */
export function parseVoiceInput(value: unknown): VoiceInputSettings | undefined {
  return value &&
    typeof value === "object" &&
    "enabled" in value &&
    typeof value.enabled === "boolean"
    ? { enabled: value.enabled }
    : undefined;
}

const settings = deviceChoice<VoiceInputSettings>(
  VOICE_INPUT_STORAGE_KEY,
  DEFAULT_VOICE_INPUT,
  asJson(parseVoiceInput),
);

/** Changes the settings and stores them on this device. */
export function updateVoiceInput(change: Partial<VoiceInputSettings>): void {
  settings.value = { enabled: change.enabled ?? settings.value.enabled };
}

export function useVoiceInputSettings() {
  return { settings: readonly(settings), update: updateVoiceInput };
}
