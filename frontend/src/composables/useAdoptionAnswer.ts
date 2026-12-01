import { ref } from "vue";
import { answerAdoption } from "../api/month-challenges.api";
import type { ChallengeAdoption } from "../types/month-challenge";
import { adoptionMessage } from "../utils/month-challenge";
import { useParentSession } from "./useViewSession";

/**
 * The one answer to "in den Alltag übernehmen?" (docs/challenges.md), for
 * the question's card and for "Doch als Daily behalten": written through
 * the view's session, so the view holds while it runs and reloads once.
 * `said` hears what it did before the reload, which may take the asking
 * card away.
 */
export function useAdoptionAnswer() {
  const error = ref<string | null>(null);
  const { write, busy } = useParentSession().childWrites(error);

  function answer(
    challenge: { id: number; title: string },
    adoption: ChallengeAdoption,
    said: (message: string) => void,
  ): Promise<boolean> {
    return write(
      async () => {
        await answerAdoption(challenge.id, adoption);
        said(adoptionMessage(adoption, challenge.title));
      },
      { fallbackError: "Die Antwort konnte nicht gespeichert werden." },
    );
  }

  return { answer, busy, error };
}
