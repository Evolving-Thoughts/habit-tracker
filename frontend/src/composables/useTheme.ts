import { computed, ref, watch } from "vue";
import { deviceChoice, oneOf } from "./device-choice";

/**
 * Light or dark, chosen per device in the settings. "system" follows the
 * device live. The resolved theme sits on <html data-theme>, which is all
 * style.css looks at; index.html sets it before the first paint with the
 * same rules, so a reload never flashes the other theme.
 */
export type ThemeChoice = "system" | "light" | "dark";
export type Theme = "light" | "dark";

export const THEME_CHOICES: readonly { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "Wie das Gerät" },
  { value: "light", label: "Hell" },
  { value: "dark", label: "Dunkel" },
];

/* Kept in step with the boot script in index.html; a spec checks both. */
export const THEME_STORAGE_KEY = "theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";
/** The browser bar takes the ground colour (--color-ground of each theme). */
export const THEME_COLORS: Record<Theme, string> = {
  light: "#fde4d0",
  dark: "#1e1611",
};

/** The choice on this device, also one made in another tab; "system" is no entry. */
export const themeChoice = deviceChoice<ThemeChoice>(
  THEME_STORAGE_KEY,
  "system",
  oneOf(["system", "light", "dark"], "system"),
  { otherTabs: true },
);
const systemDark = ref(false);

/** The theme on screen now. */
export const theme = computed<Theme>(() =>
  themeChoice.value === "system"
    ? systemDark.value
      ? "dark"
      : "light"
    : themeChoice.value,
);

export function setThemeChoice(choice: ThemeChoice): void {
  themeChoice.value = choice;
}

const media = (query: string): MediaQueryList | null =>
  typeof window.matchMedia === "function" ? window.matchMedia(query) : null;

let fadeTimer: ReturnType<typeof setTimeout> | undefined;

function apply(next: Theme, fade: boolean): void {
  const root = document.documentElement;
  if (root.dataset.theme === next) return;
  // A short cross-fade on a real switch, never on start or with less motion.
  if (fade && !media("(prefers-reduced-motion: reduce)")?.matches) {
    root.classList.add("theme-fade");
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => root.classList.remove("theme-fade"), 260);
  }
  root.dataset.theme = next;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLORS[next]);
}

let started = false;

/**
 * Starts following the choice and the device, once per page. Applies the
 * theme right away, so tests and the app agree with the boot script.
 */
export function startTheme(): void {
  if (started) {
    apply(theme.value, false);
    return;
  }
  started = true;
  const dark = media(DARK_QUERY);
  systemDark.value = dark?.matches ?? false;
  dark?.addEventListener?.("change", (event) => {
    systemDark.value = event.matches;
  });
  apply(theme.value, false);
  watch(theme, (next) => apply(next, true));
}
