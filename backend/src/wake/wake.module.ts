import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FcmTransport } from './fcm.transport';
import { WakeController } from './wake.controller';
import { WakeTokenEntity } from './wake.entity';
import { WakeService } from './wake.service';

/** Waking a person's phones when their data changed elsewhere (docs/phone-wake.md). */
@Module({
  imports: [TypeOrmModule.forFeature([WakeTokenEntity])],
  controllers: [WakeController],
  providers: [WakeService, FcmTransport],
  exports: [WakeService],
})
export class WakeModule {}
