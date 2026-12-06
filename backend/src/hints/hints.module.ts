import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HintAcknowledgementEntity, HintSettingsEntity } from './hint.entities';
import { HintsController } from './hints.controller';
import { HintsService } from './hints.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([HintSettingsEntity, HintAcknowledgementEntity]),
  ],
  controllers: [HintsController],
  providers: [HintsService],
})
export class HintsModule {}
