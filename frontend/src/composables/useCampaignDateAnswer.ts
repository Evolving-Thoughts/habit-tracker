import { computed, ref } from "vue";
import { updateTodo, updateTodoCompletion } from "../api/day-planner.api";
import type { CampaignQuestion } from "../types/day-planner";
import { dayAndMonth } from "../utils/field-format";
import { useParentSession } from "./useViewSession";

/** What the person chose: a new date for the campaign, or done as it is. */
export type CampaignDateAction = "move" | "complete";

/**
 * The card's one state (docs/campaign-target-date.md › Datum vorbei):
 * asking with both buttons, moving with the date field open, saving one
 * answer, failed with the reason under where it was given, and answered,
 * when the buttons stay shut until the reload takes the card away.
 */
export type CampaignDateState =
  | { step: "asking" }
  | { step: "moving"; date: string }
  | { step: "saving"; action: CampaignDateAction; date: string }
  | {
      step: "failed";
      action: CampaignDateAction;
      date: string;
      message: string;
    }
  | { step: "answered" };

/**
 * The answer to "„Triathlon“ hatte den 3. Juli als Zieldatum": written
 * through the view's session, so the view holds while it runs and reloads
 * once; `said` hears what it did before the reload drops the card.
 */
export function useCampaignDateAnswer() {
  const state = ref<CampaignDateState>({ step: "asking" });
  const error = ref<string | null>(null);
  const { write } = useParentSession().childWrites(error);
  const locked = computed(
    () => state.value.step === "saving" || state.value.step === "answered",
  );

  /** "Zieldatum verschieben": the date field opens in place. */
  function startMoving(): void {
    if (locked.value) return;
    state.value = { step: "moving", date: "" };
  }

  /** Back to the two buttons, the typed date dropped. */
  function stopMoving(): void {
    if (locked.value) return;
    state.value = { step: "asking" };
  }

  function setDate(date: string): void {
    const current = state.value;
    if (current.step === "moving") state.value = { step: "moving", date };
    else if (current.step === "failed" && current.action === "move")
      state.value = { ...current, date };
  }

  async function answer(
    question: CampaignQuestion,
    action: CampaignDateAction,
    said: (message: string) => void,
  ): Promise<boolean> {
    if (locked.value) return false;
    const current = state.value;
    const date =
      current.step === "moving" || current.step === "failed"
        ? current.date
        : "";
    if (action === "move" && !date) return false;
    state.value = { step: "saving", action, date };
    const done = await write(
      async () => {
        if (action === "move")
          await updateTodo(question.id, { targetDate: date });
        else await updateTodoCompletion(question.id, true);
        state.value = { step: "answered" };
        said(
          action === "move"
            ? `„${question.title}“ hat jetzt den ${dayAndMonth(date)} als Zieldatum.`
            : `„${question.title}“ ist abgeschlossen.`,
        );
      },
      {
        fallbackError:
          action === "move"
            ? "Das Zieldatum konnte nicht gespeichert werden."
            : "Die Kampagne konnte nicht abgeschlossen werden.",
      },
    );
    // Saved but not reloaded: still answered, one question gets one answer.
    if (!done && state.value.step === "saving")
      state.value = {
        step: "failed",
        action,
        date,
        message: error.value ?? "Die Antwort konnte nicht gespeichert werden.",
      };
    return done;
  }

  return { state, locked, startMoving, stopMoving, setDate, answer };
}
