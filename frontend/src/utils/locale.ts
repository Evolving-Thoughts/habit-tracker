/**
 * The language of the interface. Every date and time the app shows or reads
 * follows it, so another language later changes this one constant (and adds
 * its words to `utils/field-format.ts`), not the components.
 */
export const APP_LOCALE = "de-DE" as const;

export type AppLocale = typeof APP_LOCALE;
