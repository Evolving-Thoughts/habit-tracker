import { Body, Controller, HttpCode, Put, Req } from '@nestjs/common';
import { CurrentUser, readSession } from '../auth/auth.guard';
import type { AuthRequest } from '../auth/auth.guard';
import { tokenHash } from '../auth/auth.crypto';
import type { AuthUser } from '../auth/auth.dto';
import { WakeTokenDto } from './wake.dto';
import { WakeService } from './wake.service';

/**
 * The phone's FCM token (docs/phone-wake.md), behind the session. Signing
 * out ends the session and the token with it, so there is no route to forget.
 */
@Controller('wake')
export class WakeController {
  constructor(private readonly wake: WakeService) {}

  @Put('token') @HttpCode(204) register(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthRequest,
    @Body() dto: WakeTokenDto,
  ): Promise<void> {
    return this.wake.register(
      user.id,
      tokenHash(readSession(req)!),
      dto.token,
      dto.clientId ?? null,
    );
  }
}
