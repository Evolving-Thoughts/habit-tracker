import { Body, Controller, Get, Logger, Put } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthUser } from '../auth/auth.dto';
import { CurrentUser } from '../auth/auth.guard';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import {
  type CalendarSettingsResponse,
  SaveCalendarSettingsDto,
} from './calendar-settings.dto';
import { syncsDraggedQuests } from './calendar-settings';
import { CalendarSettingsEntity } from './calendar.entities';
import { CalendarSyncService } from './calendar-sync.service';

/** The person's calendar settings (docs/timebox.md › Einstellung). */
@Controller('calendar/settings')
export class CalendarSettingsController {
  private readonly logger = new Logger('CalendarSync');

  constructor(
    private readonly db: DataSource,
    private readonly unitOfWork: UserUnitOfWork,
    private readonly sync: CalendarSyncService,
  ) {}

  @Get()
  async read(@CurrentUser() user: AuthUser): Promise<CalendarSettingsResponse> {
    return {
      syncDraggedQuests: await syncsDraggedQuests(this.db.manager, user.id),
    };
  }

  /**
   * Applies to every dragged-in quest, earlier ones too: the next exchange
   * with Google adds or removes their events, started right away.
   */
  @Put()
  async save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveCalendarSettingsDto,
  ): Promise<CalendarSettingsResponse> {
    const saved = await this.unitOfWork.run(user.id, async (manager) => {
      await manager
        .createQueryBuilder()
        .insert()
        .into(CalendarSettingsEntity)
        .values({ userId: user.id, syncDraggedQuests: dto.syncDraggedQuests })
        .orUpdate(['syncDraggedQuests'], ['userId'])
        .execute();
      return syncsDraggedQuests(manager, user.id);
    });
    void this.sync
      .syncUser(user.id)
      .catch(() =>
        this.logger.warn(
          'Kalender-Abgleich nach der Einstellung fehlgeschlagen.',
        ),
      );
    return { syncDraggedQuests: saved };
  }
}
