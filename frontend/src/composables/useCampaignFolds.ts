import { asJson, deviceChoice, stringList } from "./device-choice";

/** Where the folded groups of the Questlog are kept on this device. */
export const CAMPAIGN_FOLDS_KEY = "questlog:folded-groups";

/**
 * Which campaign groups of the Questlog are folded (`questlog-groups.ts`),
 * remembered on this device and shared by the Questlog view and the Plan's
 * Questlog column. Keyed by the group's key (a campaign's id, `"none"` for
 * „Ohne Kampagne“); every group starts open.
 */
export function useCampaignFolds() {
  const folded = deviceChoice<string[]>(
    CAMPAIGN_FOLDS_KEY,
    [],
    asJson(stringList),
    { otherTabs: true },
  );
  return {
    isOpen: (key: string): boolean => !folded.value.includes(key),
    toggle(key: string): void {
      folded.value = folded.value.includes(key)
        ? folded.value.filter((entry) => entry !== key)
        : [...folded.value, key];
    },
  };
}
