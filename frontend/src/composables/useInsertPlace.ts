import { readonly, type Ref } from "vue";
import { deviceChoice, oneOf } from "./device-choice";

/** Where a quest from a quick add joins its list: at the head or the end. */
export type InsertPlace = "top" | "bottom";

/* One choice per device, shared by every quick add on the page. */
const place = deviceChoice<InsertPlace>(
  "quickAdd:place",
  "bottom",
  oneOf(["top", "bottom"]),
  { otherTabs: true },
);

/**
 * The device's choice of where new quests from a quick add go (↑ / ↓ beside
 * the field on Heute and in the Questlog, once in the Plan's head;
 * `InsertPlaceToggle`). All fields on the page share it, and a choice made
 * in another tab holds here too.
 */
export function useInsertPlace(): {
  place: Readonly<Ref<InsertPlace>>;
  choose: (next: InsertPlace) => void;
} {
  function choose(next: InsertPlace): void {
    place.value = next;
  }
  return { place: readonly(place), choose };
}
