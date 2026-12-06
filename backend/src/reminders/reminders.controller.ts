import { Controller, Get } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.dto';
import { CurrentUser } from '../auth/auth.guard';
import type { ReminderScheduleResponse } from './reminder.dto';
import { RemindersService } from './reminders.service';

/** What the Android app plans as notifications (docs/native-notifications.md). */
@Controller('reminders')
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Get('schedule')
  schedule(@CurrentUser() user: AuthUser): Promise<ReminderScheduleResponse> {
    return this.reminders.schedule(user.id);
  }
}
