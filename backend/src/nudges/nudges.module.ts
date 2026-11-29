import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DayPlannerModule } from '../day-planner/day-planner.module';
import { NudgeDayOffEntity, NudgeSettingsEntity } from './nudge.entities';
import { NudgeSettingsController, NudgesController } from './nudges.controller';
import { NudgesService } from './nudges.service';

@Module({
  imports: [
    DayPlannerModule,
    TypeOrmModule.forFeature([NudgeSettingsEntity, NudgeDayOffEntity]),
  ],
  controllers: [NudgeSettingsController, NudgesController],
  providers: [NudgesService],
})
export class NudgesModule {}
