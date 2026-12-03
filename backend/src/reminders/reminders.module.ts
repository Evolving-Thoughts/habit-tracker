import { Module } from '@nestjs/common';
import { DayPlannerModule } from '../day-planner/day-planner.module';
import { RemindersController } from './reminders.controller';
import { RemindersService } from './reminders.service';

@Module({
  imports: [DayPlannerModule],
  controllers: [RemindersController],
  providers: [RemindersService],
})
export class RemindersModule {}
