import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.dto';
import { CurrentUser } from '../auth/auth.guard';
import {
  type CampaignMomentResponse,
  type CampaignReviewResponse,
  type CelebrationSettingsResponse,
  type CelebrationsTodayResponse,
  ClaimMomentsDto,
  type ClaimMomentsResponse,
  SaveCelebrationSettingsDto,
  SaveWorkPlanDto,
  type WorkPlanResponse,
} from './celebration.dto';
import { CelebrationsService } from './celebrations.service';

/** Celebrations and the work goal per day (docs/celebrations.md). */
@Controller('celebrations')
export class CelebrationsController {
  constructor(private readonly celebrations: CelebrationsService) {}

  @Get('settings')
  settings(
    @CurrentUser() user: AuthUser,
  ): Promise<CelebrationSettingsResponse> {
    return this.celebrations.settings(user.id);
  }

  @Put('settings')
  saveSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveCelebrationSettingsDto,
  ): Promise<CelebrationSettingsResponse> {
    return this.celebrations.saveSettings(user.id, dto);
  }

  @Get('today')
  today(@CurrentUser() user: AuthUser): Promise<CelebrationsTodayResponse> {
    return this.celebrations.today(user.id);
  }

  @Post('claim')
  @HttpCode(200)
  claim(
    @CurrentUser() user: AuthUser,
    @Body() dto: ClaimMomentsDto,
  ): Promise<ClaimMomentsResponse> {
    return this.celebrations.claim(user.id, dto.occasions);
  }

  @Get('campaigns/:id/review')
  campaignReview(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<CampaignReviewResponse> {
    return this.celebrations.campaignReview(user.id, id);
  }

  @Post('campaigns/:id')
  @HttpCode(200)
  claimCampaign(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<CampaignMomentResponse> {
    return this.celebrations.claimCampaign(user.id, id);
  }
}

/**
 * Einstellungen › Planen und Ziele: the Arbeitszeit and the work goal per
 * weekday, read and saved as one (docs/celebrations.md).
 */
@Controller('work-plan')
export class WorkPlanController {
  constructor(private readonly celebrations: CelebrationsService) {}

  @Get()
  find(@CurrentUser() user: AuthUser): Promise<WorkPlanResponse> {
    return this.celebrations.workPlan(user.id);
  }

  @Put()
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveWorkPlanDto,
  ): Promise<WorkPlanResponse> {
    return this.celebrations.saveWorkPlan(user.id, dto);
  }
}
