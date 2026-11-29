import { Module } from '@nestjs/common';
import {
  PostponeSettingsController,
  TodosController,
} from './todos.controller';
import { TodosService } from './todos.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TodoEntity } from './entities/todo.entity';
import { GoalSnapshotEntity } from './goal-snapshot.entity';
import { GoalSnapshotsService } from './goal-snapshots.service';
import { PostponeSettingsEntity } from './postpone-settings.entity';

@Module({
  controllers: [TodosController, PostponeSettingsController],
  providers: [TodosService, GoalSnapshotsService],
  imports: [
    TypeOrmModule.forFeature([
      TodoEntity,
      GoalSnapshotEntity,
      PostponeSettingsEntity,
    ]),
  ],
})
export class TodosModule {}
