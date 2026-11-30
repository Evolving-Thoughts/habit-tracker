import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.dto';
import { CurrentUser } from '../auth/auth.guard';
import {
  type NudgeSettingsResponse,
  type NudgeStateResponse,
  SaveNudgeSettingsDto,
} from './nudge.dto';
import { NudgesService } from './nudges.service';

/** Einstellungen › Erinnerungen bei Ablenkung (docs/nudges.md). */
@Controller('nudge-settings')
export class NudgeSettingsController {
  constructor(private readonly nudges: NudgesService) {}

  @Get()
  find(@CurrentUser() user: AuthUser): Promise<NudgeSettingsResponse> {
    return this.nudges.settings(user.id);
  }

  @Put()
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveNudgeSettingsDto,
  ): Promise<NudgeSettingsResponse> {
    return this.nudges.saveSettings(user.id, dto);
  }
}

/**
 * What the phone polls and its answers to a nudge. Every answer is the
 * whole state, so the phone can decide on it straight away.
 */
@Controller('nudges')
export class NudgesController {
  constructor(private readonly nudges: NudgesService) {}

  @Get('state')
  state(@CurrentUser() user: AuthUser): Promise<NudgeStateResponse> {
    return this.nudges.state(user.id);
  }

  @Post('day-off')
  @HttpCode(200)
  takeDayOff(@CurrentUser() user: AuthUser): Promise<NudgeStateResponse> {
    return this.nudges.takeDayOff(user.id);
  }

  @Post('first-shown')
  @HttpCode(200)
  markFirstShown(@CurrentUser() user: AuthUser): Promise<NudgeStateResponse> {
    return this.nudges.markFirstShown(user.id);
  }

  @Post('off')
  @HttpCode(200)
  switchOff(@CurrentUser() user: AuthUser): Promise<NudgeStateResponse> {
    return this.nudges.switchOff(user.id);
  }
}
