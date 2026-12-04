import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.dto';
import { CurrentUser } from '../auth/auth.guard';
import { type HintsResponse, SaveHintSettingsDto } from './hint.dto';
import { HintsService } from './hints.service';

/** Hints from research (docs/hints.md). */
@Controller()
export class HintsController {
  constructor(private readonly hints: HintsService) {}

  @Get('hints')
  state(@CurrentUser() user: AuthUser): Promise<HintsResponse> {
    return this.hints.state(user.id);
  }

  @Put('hint-settings')
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveHintSettingsDto,
  ): Promise<HintsResponse> {
    return this.hints.setEnabled(user.id, dto.enabled);
  }

  @Put('hints/:id/acknowledgement')
  acknowledge(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<HintsResponse> {
    return this.hints.acknowledge(user.id, id);
  }

  @Delete('hints/:id/acknowledgement')
  allowAgain(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<HintsResponse> {
    return this.hints.allowAgain(user.id, id);
  }
}
