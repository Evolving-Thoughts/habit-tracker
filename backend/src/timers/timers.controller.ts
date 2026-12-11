import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../auth/auth.guard';
import type { AuthUser } from '../auth/auth.dto';
import { WakesNow } from '../live/wakes-now.decorator';
import {
  ChangeTimerDurationDto,
  MoveTimerStartDto,
  ResumeTimerDto,
  StartTimerDto,
} from './timer.dto';
import { TimersService, TimerResponse } from './timers.service';
@Controller('timers')
export class TimersController {
  constructor(private readonly service: TimersService) {}
  @Get('current') current(
    @CurrentUser() user: AuthUser,
  ): Promise<TimerResponse> {
    return this.service.current(user.id);
  }
  @WakesNow()
  @Post()
  start(
    @CurrentUser() user: AuthUser,
    @Body() dto: StartTimerDto,
  ): Promise<TimerResponse> {
    return this.service.start(user.id, dto);
  }
  @WakesNow()
  @Post(':id/pause')
  pause(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TimerResponse> {
    return this.service.action(user.id, id, 'pause');
  }
  @WakesNow()
  @Post(':id/resume')
  resume(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResumeTimerDto,
  ): Promise<TimerResponse> {
    return this.service.action(user.id, id, 'resume', dto.focusBlock);
  }
  @WakesNow()
  @Post(':id/stop')
  stop(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TimerResponse> {
    return this.service.action(user.id, id, 'stop');
  }
  @WakesNow()
  @Patch(':id/start')
  moveStart(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveTimerStartDto,
  ): Promise<TimerResponse> {
    return this.service.moveStart(user.id, id, new Date(dto.startedAt));
  }
  @Patch(':id/duration') duration(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeTimerDurationDto,
  ): Promise<TimerResponse> {
    return this.service.setTarget(user.id, id, dto.durationMinutes);
  }
}
