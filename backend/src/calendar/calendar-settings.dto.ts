import { IsBoolean } from 'class-validator';

/** PUT /calendar/settings: "Ins Logbuch gezogene Quests". */
export class SaveCalendarSettingsDto {
  @IsBoolean()
  readonly syncDraggedQuests!: boolean;
}

export type CalendarSettingsResponse = {
  /** Dragged-in quests stand in Google Kalender too; on until switched off. */
  syncDraggedQuests: boolean;
};
