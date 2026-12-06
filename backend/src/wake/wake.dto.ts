import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** An FCM registration token: printable, no spaces, a few hundred chars. */
const TOKEN = /^[A-Za-z0-9_:\-.]+$/;

export class WakeTokenDto {
  @IsString() @MaxLength(4096) @Matches(TOKEN) token!: string;
  /** The page's `X-Client-Id`, so its own writes do not wake the phone. */
  @IsOptional() @IsString() @MaxLength(64) clientId?: string;
}
