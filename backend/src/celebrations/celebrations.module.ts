import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DayPlannerModule } from '../day-planner/day-planner.module';
import {
  CelebratedCampaignEntity,
  CelebratedDayEntity,
  CelebrationSettingsEntity,
  WorkGoalEntity,
} from './celebration.entities';
import {
  CelebrationsController,
  WorkPlanController,
} from './celebrations.controller';
import { CelebrationsService } from './celebrations.service';

@Module({
  imports: [
    DayPlannerModule,
    TypeOrmModule.forFeature([
      CelebrationSettingsEntity,
      WorkGoalEntity,
      CelebratedDayEntity,
      CelebratedCampaignEntity,
    ]),
  ],
  controllers: [CelebrationsController, WorkPlanController],
  providers: [CelebrationsService],
})
export class CelebrationsModule {}
