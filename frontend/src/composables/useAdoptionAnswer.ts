import { computed, ref } from "vue";
import { answerAdoption } from "../api/month-challenges.api";
import type { ChallengeAdoption } from "../types/month-challenge";
import { adoptionMessage } from "../utils/month-challenge";
import { useParentSession } from "./useViewSession";

/**
 * The one answer to "in den Alltag übernehmen?" (docs/challenges.md), for
 * the question's card and for "Doch als Daily behalten": written through
 * the view's session, so the view holds while it runs and reloads once.
 * `said` hears what it did before the reload, which may take the asking
 * card away. Once answered the buttons stay shut (`locked`) until the view
 * drops the card, even if its reload fails: one question, one answer.
 */
export function useAdoptionAnswer() {
  const error = ref<string | null>(null);
  const answered = ref(false);
  const { write, busy } = useParentSession().childWrites(error);
  const locked = computed(() => busy.value || answered.value);

  function answer(
    challenge: { id: number; title: string },
    adoption: ChallengeAdoption,
    said: (message: string) => void,
  ): Promise<boolean> {
    if (locked.value) return Promise.resolve(false);
    return write(
      async () => {
        await answerAdoption(challenge.id, adoption);
        answered.value = true;
        said(adoptionMessage(adoption, challenge.title));
      },
      { fallbackError: "Die Antwort konnte nicht gespeichert werden." },
    );
  }

  return { answer, busy, locked, error };
}
