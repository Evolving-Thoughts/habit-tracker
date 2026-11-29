import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AbsenceEntity, AbsenceHabitEntity } from './absence.entities';
import { AbsencesController } from './absences.controller';
import { AbsencesService } from './absences.service';

@Module({
  imports: [TypeOrmModule.forFeature([AbsenceEntity, AbsenceHabitEntity])],
  controllers: [AbsencesController],
  providers: [AbsencesService],
})
export class AbsencesModule {}
