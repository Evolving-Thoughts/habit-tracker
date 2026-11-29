import { IsBoolean } from 'class-validator';

/** PUT /postpone-settings: the switch in Einstellungen. */
export class SavePostponeSettingsDto {
  @IsBoolean()
  readonly askOnPostpone!: boolean;
}

export type PostponeSettingsResponse = {
  /** "Bei oft verschobenen Quests nachfragen" (default on). */
  askOnPostpone: boolean;
  /** The very first question was answered; only it offers "Nicht mehr nachfragen". */
  firstQuestionShown: boolean;
};
