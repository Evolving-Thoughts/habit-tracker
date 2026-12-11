/**
 * Holds the backend DTOs against the frontend's hand-written types, so drift
 * fails `npm run check:contract` instead of the app. Types only; nothing runs.
 */
import type {
  AbsenceResponse,
  CreateAbsenceDto,
  UpdateAbsenceDto,
} from '../src/absences/absence.dto';
import type { CategoryResponse as CategoryResponseDto } from '../src/categories/category.dto';
import type {
  DayBestMonthsResponse,
  DayBestRangeResponse,
  DayBestResponse,
  DayBestSettingsResponse,
  SaveDayBestDto,
  SaveDayBestSettingsDto,
} from '../src/day-bests/day-best.dto';
import type {
  ImportPreviewResponse,
  ImportResultResponse,
} from '../src/data-export/data-export.dto';
import type { CsvTable as BackendCsvTable } from '../src/data-export/export-csv';
import type { READABLE_FORMAT_VERSIONS as BACKEND_READABLE_FORMAT_VERSIONS } from '../src/data-export/export-format';
import type { SoundsResponse } from '../src/sounds/sound.dto';
import type { DayPlannerResponseDto } from '../src/day-planner/dto/day-planner-response.dto';
import type {
  AddFocusEntryDto,
  FocusBlockRequestDto,
  FocusBlockStateResponse,
  SaveFocusSettingsDto,
} from '../src/focus-blocks/focus-block.dto';
import type { WeekPlanResponseDto } from '../src/day-planner/dto/week-plan.dto';
import type { HabitOccurrenceResponseDto } from '../src/habit-occurrences/dto/habit-occurrence-response.dto';
import type { CreateHabitDto } from '../src/habits/dto/create-habit.dto';
import type { HabitResponseDto } from '../src/habits/dto/habit-response.dto';
import type {
  ChallengeAdoptionDto,
  CreateMonthChallengeDto,
  MonthChallengeResponse,
  MonthChallengesResponse,
  UpdateMonthChallengeDto,
} from '../src/month-challenges/month-challenge.dto';
import type { UpdateHabitDto } from '../src/habits/dto/update-habit.dto';
import type { HistoryResponse as HistoryResponseDto } from '../src/history/history.dto';
import type {
  QuestHoursResponse as QuestHoursResponseDto,
  QuestTargetDto,
  QuestTargetResponse,
} from '../src/quest-hours/quest-hours.dto';
import type {
  CAMPAIGN_COLORS as BACKEND_COLORS,
  CAMPAIGN_ICONS as BACKEND_ICONS,
  CampaignTargetKind as BackendTargetKind,
} from '../src/todos/campaign-style';
import type { SearchResponse as SearchResponseDto } from '../src/search/search.dto';
import type { TimerResponse as TimerResponseDto } from '../src/timers/timers.service';
import type { CreateTodoDto } from '../src/todos/dto/create-todo.dto';
import type {
  PostponeSettingsResponse,
  SavePostponeSettingsDto,
} from '../src/todos/dto/postpone.dto';
import type {
  NudgeSettingsResponse,
  NudgeStateResponse,
  SaveNudgeSettingsDto,
} from '../src/nudges/nudge.dto';
import type {
  HintsResponse as HintsResponseDto,
  SaveHintSettingsDto,
} from '../src/hints/hint.dto';
import type { HINT_IDS as BACKEND_HINT_IDS } from '../src/hints/hint-ids';
import type { TodoResponseDto } from '../src/todos/dto/todo-response.dto';
import type { UpdateTodoDto } from '../src/todos/dto/update-todo.dto';
import type {
  SaveWeekReviewDto,
  WeekReviewAnswers as WeekReviewAnswersDto,
  WeekReviewResponse as WeekReviewResponseDto,
} from '../src/week-review/week-review.dto';
import type { WorkLogResponse } from '../src/work-logs/work-log.dto';
import type {
  CampaignMomentResponse,
  CampaignReviewResponse,
  CelebrationSettingsResponse,
  CelebrationsTodayResponse,
  ClaimMomentsDto,
  ClaimMomentsResponse,
  SaveCelebrationSettingsDto,
  SaveWorkPlanDto,
  WorkPlanResponse,
} from '../src/celebrations/celebration.dto';
import type {
  Absence,
  CreateAbsenceInput,
  UpdateAbsenceInput,
} from '../../frontend/src/types/absence';
import type { DayPlannerResponse } from '../../frontend/src/types/day-planner';
import type { WeekPlanResponse } from '../../frontend/src/types/week-plan';
import type {
  CreateHabitInput,
  HabitOccurrenceResponse,
  HabitResponse,
  UpdateHabitInput,
} from '../../frontend/src/types/habit';
import type {
  CAMPAIGN_COLORS,
  CAMPAIGN_ICONS,
} from '../../frontend/src/types/campaign';
import type { CategoryResponse } from '../../frontend/src/types/category';
import type { SoundListResponse } from '../../frontend/src/types/sound';
import type {
  CsvTable,
  ImportPreview,
  ImportResult,
  READABLE_FORMAT_VERSIONS,
} from '../../frontend/src/types/data-export';
import type {
  DayBest,
  DayBestMonths,
  DayBestRange,
  DayBestSettings,
} from '../../frontend/src/types/day-best';
import type {
  AddFocusEntryInput,
  FocusBlockRequest,
  FocusBlockState,
  FocusSettings,
} from '../../frontend/src/types/focus-block';
import type { HistoryResponse } from '../../frontend/src/types/history';
import type {
  ChallengeAdoptionInput,
  CreateMonthChallengeInput,
  MonthChallenge,
  MonthChallenges,
  UpdateMonthChallengeInput,
} from '../../frontend/src/types/month-challenge';
import type {
  QuestHoursResponse,
  QuestTarget,
} from '../../frontend/src/types/quest-hours';
import type { SearchResponse } from '../../frontend/src/types/search';
import type { TimerResponse } from '../../frontend/src/types/timer';
import type {
  CampaignTargetKind,
  CreateTodoInput,
  TodoResponse,
  UpdateTodoInput,
} from '../../frontend/src/types/todo';
import type {
  WeekReviewAnswers,
  WeekReviewInput,
  WeekReviewResponse,
} from '../../frontend/src/types/week-review';
import type { WorkLog } from '../../frontend/src/types/work-log';
import type {
  CampaignMoment,
  CampaignReview,
  CelebrationSettings,
  CelebrationSettingsInput,
  CelebrationsToday,
  WorkPlan,
  WorkPlanInput,
  ClaimMoments,
  DayOccasion,
} from '../../frontend/src/types/celebrations';
import type { PostponeSettings } from '../../frontend/src/types/postpone';
import type {
  NudgeSettings,
  NudgeState,
} from '../../frontend/src/types/nudges';
import type { HINT_IDS, HintsResponse } from '../../frontend/src/types/hints';
import type { CalendarSettings } from '../../frontend/src/types/calendar-settings';
import type {
  CalendarSettingsResponse,
  SaveCalendarSettingsDto,
} from '../src/calendar/calendar-settings.dto';

/** What a value looks like after JSON: enums are strings, dates too. */
type Json<T> = T extends Date
  ? string
  : T extends string
    ? `${T}`
    : T extends (infer Item)[]
      ? Json<Item>[]
      : T extends object
        ? { [Key in keyof T]: Json<T[Key]> }
        : T;

type Assert<Holds extends true> = Holds;

/** The members of the frontend's union that `Sent` fits. */
type Matching<Sent, Read> = Read extends unknown
  ? [Sent] extends [Read]
    ? Read
    : never
  : never;

/**
 * The keys the backend sends that the frontend type does not name, at any
 * depth: a union of key names, never when it names them all.
 */
type Unnamed<Sent, Read> = Sent extends readonly (infer Item)[]
  ? Read extends readonly (infer ReadItem)[]
    ? Unnamed<Item, ReadItem>
    : never
  : Sent extends object
    ? Matching<Sent, Read> extends infer Fit
      ? Fit extends object
        ? | Exclude<keyof Sent, keyof Fit>
          | {
              [Key in keyof Sent & keyof Fit]: Unnamed<Sent[Key], Fit[Key]>;
            }[keyof Sent & keyof Fit]
        : never
      : never
    : never;

/**
 * The response the backend sends fits what the frontend reads, and the
 * frontend names every field it gets, so neither side drifts unseen.
 */
type Reads<Dto, Frontend> = [Json<Dto>] extends [Frontend]
  ? [Unnamed<Json<Dto>, Frontend>] extends [never]
    ? true
    : false
  : false;

/** The frontend sends no field the backend would refuse as unknown. */
type Sends<Frontend, Dto> = [keyof Frontend] extends [keyof Dto] ? true : false;

/** Both sides list the same keys in the same order. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export type Contract = [
  Assert<Reads<TodoResponseDto, TodoResponse>>,
  Assert<Reads<CategoryResponseDto, CategoryResponse>>,
  Assert<Reads<SoundsResponse, SoundListResponse>>,
  Assert<Reads<HabitResponseDto, HabitResponse>>,
  Assert<Reads<HabitOccurrenceResponseDto, HabitOccurrenceResponse>>,
  Assert<Reads<DayPlannerResponseDto, DayPlannerResponse>>,
  Assert<Reads<WeekPlanResponseDto, WeekPlanResponse>>,
  Assert<Reads<HistoryResponseDto, HistoryResponse>>,
  Assert<Reads<TimerResponseDto, TimerResponse>>,
  Assert<Reads<SearchResponseDto, SearchResponse>>,
  Assert<Reads<WorkLogResponse, WorkLog>>,
  Assert<Reads<QuestHoursResponseDto, QuestHoursResponse>>,
  Assert<Reads<QuestTargetResponse, QuestTarget>>,
  Assert<Sends<QuestTarget, QuestTargetDto>>,
  Assert<Reads<WeekReviewResponseDto, WeekReviewResponse>>,
  Assert<Reads<WeekReviewAnswersDto, WeekReviewAnswers>>,
  Assert<Sends<WeekReviewInput, SaveWeekReviewDto>>,
  Assert<Reads<DayBestResponse, DayBest>>,
  Assert<Reads<DayBestRangeResponse, DayBestRange>>,
  Assert<Reads<DayBestMonthsResponse, DayBestMonths>>,
  Assert<Reads<DayBestSettingsResponse, DayBestSettings>>,
  Assert<Sends<Pick<DayBest, 'text'>, SaveDayBestDto>>,
  Assert<Sends<Partial<DayBestSettings>, SaveDayBestSettingsDto>>,
  Assert<Reads<MonthChallengeResponse, MonthChallenge>>,
  Assert<Reads<MonthChallengesResponse, MonthChallenges>>,
  Assert<Sends<CreateMonthChallengeInput, CreateMonthChallengeDto>>,
  Assert<Sends<UpdateMonthChallengeInput, UpdateMonthChallengeDto>>,
  Assert<Sends<ChallengeAdoptionInput, ChallengeAdoptionDto>>,
  Assert<Reads<FocusBlockStateResponse, FocusBlockState>>,
  Assert<Sends<Partial<FocusSettings>, SaveFocusSettingsDto>>,
  Assert<Sends<AddFocusEntryInput, AddFocusEntryDto>>,
  Assert<Sends<FocusBlockRequest, FocusBlockRequestDto>>,
  Assert<Same<typeof BACKEND_COLORS, typeof CAMPAIGN_COLORS>>,
  Assert<Same<typeof BACKEND_ICONS, typeof CAMPAIGN_ICONS>>,
  Assert<Same<BackendTargetKind, CampaignTargetKind>>,
  Assert<Sends<CreateTodoInput, CreateTodoDto>>,
  Assert<Sends<UpdateTodoInput, UpdateTodoDto>>,
  Assert<Sends<CreateHabitInput, CreateHabitDto>>,
  Assert<Sends<UpdateHabitInput, UpdateHabitDto>>,
  Assert<Reads<AbsenceResponse, Absence>>,
  Assert<Sends<CreateAbsenceInput, CreateAbsenceDto>>,
  Assert<Sends<UpdateAbsenceInput, UpdateAbsenceDto>>,
  Assert<Reads<PostponeSettingsResponse, PostponeSettings>>,
  Assert<
    Sends<Pick<PostponeSettings, 'askOnPostpone'>, SavePostponeSettingsDto>
  >,
  Assert<Reads<NudgeSettingsResponse, NudgeSettings>>,
  Assert<
    Sends<
      Pick<
        NudgeSettings,
        'workHours' | 'nudgeHours' | 'enabled' | 'workStartReminder'
      >,
      SaveNudgeSettingsDto
    >
  >,
  Assert<Reads<NudgeStateResponse, NudgeState>>,
  Assert<Reads<ImportPreviewResponse, ImportPreview>>,
  Assert<Reads<ImportResultResponse, ImportResult>>,
  Assert<Same<BackendCsvTable, CsvTable>>,
  Assert<
    Same<
      typeof BACKEND_READABLE_FORMAT_VERSIONS,
      typeof READABLE_FORMAT_VERSIONS
    >
  >,
  Assert<Reads<CelebrationSettingsResponse, CelebrationSettings>>,
  Assert<Sends<CelebrationSettingsInput, SaveCelebrationSettingsDto>>,
  Assert<Reads<WorkPlanResponse, WorkPlan>>,
  Assert<Sends<WorkPlanInput, SaveWorkPlanDto>>,
  Assert<Reads<CelebrationsTodayResponse, CelebrationsToday>>,
  Assert<Sends<{ occasions: DayOccasion[] }, ClaimMomentsDto>>,
  Assert<Reads<ClaimMomentsResponse, ClaimMoments>>,
  Assert<Reads<CampaignReviewResponse, CampaignReview>>,
  Assert<Reads<CampaignMomentResponse, CampaignMoment>>,
  Assert<Reads<HintsResponseDto, HintsResponse>>,
  Assert<Sends<Pick<HintsResponse, 'enabled'>, SaveHintSettingsDto>>,
  Assert<Same<typeof BACKEND_HINT_IDS, typeof HINT_IDS>>,
  Assert<Reads<CalendarSettingsResponse, CalendarSettings>>,
  Assert<Sends<CalendarSettings, SaveCalendarSettingsDto>>,
];
