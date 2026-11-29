/**
 * Often postponed quests (docs/postponed-quests.md): what a quest says about
 * how often it was put off, and the person's setting.
 */
export type Postponed = {
  /** Planned days put off, as of today (from 3 the card says so). */
  count: number;
  /** Its first planned day of the stretch. */
  since: string;
  /**
   * The count a move to a later day would bring, when that move asks
   * first; null when it does not.
   */
  question: number | null;
};

/** GET and PUT /postpone-settings */
export type PostponeSettings = {
  /** "Bei oft verschobenen Quests nachfragen" (default on). */
  askOnPostpone: boolean;
  /** The very first question was answered; only it offers "Nicht mehr nachfragen". */
  firstQuestionShown: boolean;
};
