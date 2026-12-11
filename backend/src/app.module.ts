import { HistoryModule } from './history/history.module';
import { ReflectionsModule } from './reflections/reflections.module';
import { DayBestsModule } from './day-bests/day-bests.module';
import { MonthChallengesModule } from './month-challenges/month-challenges.module';
import { AbsencesModule } from './absences/absences.module';
import { FocusBlocksModule } from './focus-blocks/focus-blocks.module';
import { NudgesModule } from './nudges/nudges.module';
import { HintsModule } from './hints/hints.module';
import { RemindersModule } from './reminders/reminders.module';
import { CelebrationsModule } from './celebrations/celebrations.module';
import { WorkLogsModule } from './work-logs/work-logs.module';
import { QuestHoursModule } from './quest-hours/quest-hours.module';
import { WeekReviewModule } from './week-review/week-review.module';
import { SearchModule } from './search/search.module';
import { SoundsModule } from './sounds/sounds.module';
import { PushModule } from './push/push.module';
import { TimersModule } from './timers/timers.module';
import { AuthModule } from './auth/auth.module';
import { CalendarModule } from './calendar/calendar.module';
import { LiveModule } from './live/live.module';
import { CategoriesModule } from './categories/categories.module';
import { DataExportModule } from './data-export/data-export.module';
import { IdempotencyModule } from './idempotency/idempotency.module';
import { Module } from '@nestjs/common';
import { CommonModule } from './common/clock';
import { databaseOptions } from './database/database.options';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TodosModule } from './todos/todos.module';
import { HabitsModule } from './habits/habits.module';
import { DayPlannerModule } from './day-planner/day-planner.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...databaseOptions((key) => config.get<string>(key)),
        autoLoadEntities: true,
        migrationsRun: true,
      }),
    }),
    CommonModule,
    LiveModule,
    IdempotencyModule,
    AuthModule,
    CategoriesModule,
    TimersModule,
    PushModule,
    TodosModule,
    HabitsModule,
    DayPlannerModule,
    HistoryModule,
    ReflectionsModule,
    DayBestsModule,
    MonthChallengesModule,
    AbsencesModule,
    FocusBlocksModule,
    NudgesModule,
    HintsModule,
    RemindersModule,
    CelebrationsModule,
    WorkLogsModule,
    QuestHoursModule,
    WeekReviewModule,
    SearchModule,
    SoundsModule,
    CalendarModule,
    DataExportModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
