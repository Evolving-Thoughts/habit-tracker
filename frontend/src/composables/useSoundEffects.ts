import { readonly } from "vue";
import { soundUrl } from "../api/sounds.api";
import { focusSoundNative } from "../native/focus-sound-plugin";
import { asJson, deviceChoice } from "./device-choice";
import { chimeEntry, loadSoundCatalog } from "./sound-catalog";
import { FOCUS_SOUND_STORAGE_KEY } from "./useFocusSoundSettings";

/**
 * The short sounds of the whole app (docs/focus-sounds.md, "Töne"): one
 * switch and one volume on this device, and one player that every caller
 * shares. The Fokus-Klänge (music while the stopwatch runs) are separate.
 */
export type SoundEffectId = "chime-reached" | "chime-done" | "chime-milestone";

export type SoundEffectSettings = {
  /** The switch "Töne". */
  enabled: boolean;
  /** 0 to 1. */
  volume: number;
};

export const SOUND_EFFECTS_STORAGE_KEY = "sounds:effects";

export const DEFAULT_SOUND_EFFECTS: Readonly<SoundEffectSettings> = {
  enabled: true,
  volume: 0.6,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Whatever is stored, read as valid settings; each bad field falls back alone. */
export function parseSoundEffects(value: unknown): SoundEffectSettings {
  const { enabled, volume }: Record<string, unknown> = isObject(value)
    ? value
    : {};
  return {
    enabled:
      typeof enabled === "boolean" ? enabled : DEFAULT_SOUND_EFFECTS.enabled,
    volume:
      typeof volume === "number" && Number.isFinite(volume)
        ? Math.min(1, Math.max(0, volume))
        : DEFAULT_SOUND_EFFECTS.volume,
  };
}

/**
 * The settings on a device that has none yet but has Fokus-Klänge: the
 * defaults, except that "Signaltöne" switched off there (`chimes: false`
 * under `focus:sound`, before "Töne" replaced it) starts the switch off.
 * Stored at once, as the Fokus-Klänge drop `chimes` on their next change.
 */
export function migrateSoundEffects(focusSound: string): SoundEffectSettings {
  let chimes: unknown;
  try {
    const parsed: unknown = JSON.parse(focusSound);
    if (isObject(parsed)) chimes = parsed.chimes;
  } catch {
    // Not JSON: the defaults.
  }
  return { ...DEFAULT_SOUND_EFFECTS, enabled: chimes !== false };
}

const settings = deviceChoice<SoundEffectSettings>(
  SOUND_EFFECTS_STORAGE_KEY,
  DEFAULT_SOUND_EFFECTS,
  asJson(parseSoundEffects),
  { migrate: { from: FOCUS_SOUND_STORAGE_KEY, read: migrateSoundEffects } },
);

/** Changes some of the settings and stores them on this device. */
export function updateSoundEffects(change: Partial<SoundEffectSettings>): void {
  settings.value = parseSoundEffects({ ...settings.value, ...change });
}

/** The switch "Töne" is on. */
export const soundEffectsEnabled = (): boolean => settings.value.enabled;

export function useSoundEffects() {
  return { settings: readonly(settings), update: updateSoundEffects };
}

/**
 * Plays a short sound once. Silent when "Töne" is off or the server lacks
 * the file. In the Android app it goes through `FocusSound.chime`, which
 * takes no audio focus and so never stops the Fokus-Klang; an `<audio>` in
 * the WebView might take it, so the native path never uses one. In a
 * browser each play is its own short `<audio>`; the file's address carries
 * its version, so the browser's cache serves the repeats.
 */
export async function playEffect(id: SoundEffectId): Promise<void> {
  if (!settings.value.enabled) return;
  await loadSoundCatalog();
  const entry = chimeEntry(id);
  if (!entry || !settings.value.enabled) return;
  const { volume } = settings.value;
  const plugin = focusSoundNative();
  if (plugin) {
    const url = new URL(soundUrl(entry), window.location.href).href;
    await plugin.chime({ id, url, volume }).catch(() => {});
    return;
  }
  try {
    const audio = new Audio(soundUrl(entry));
    audio.volume = volume;
    await audio.play()?.catch(() => {});
  } catch {
    // A sound that cannot play is skipped.
  }
}
