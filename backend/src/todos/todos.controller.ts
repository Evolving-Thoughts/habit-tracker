import { CurrentUser } from '../auth/auth.guard';
import type { AuthUser } from '../auth/auth.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { DeleteTodoDto } from './dto/delete-todo.dto';
import {
  PostponeSettingsResponse,
  SavePostponeSettingsDto,
} from './dto/postpone.dto';
import {
  DeletionPreviewResponse,
  HierarchyTodoResponse,
} from './dto/todo-hierarchy-response.dto';
import { CreateTodoDto } from './dto/create-todo.dto';
import { ReorderBacklogDto } from './dto/reorder-backlog.dto';
import { RescheduleTodoDto } from './dto/reschedule-todo.dto';
import { SetAsideTodoDto } from './dto/set-aside-todo.dto';
import { NotesResponse, SetNotesDto } from './dto/todo-notes.dto';
import { TodoResponseDto } from './dto/todo-response.dto';
import { UpdateTodoDto } from './dto/update-todo.dto';
import { TodoEntity } from './entities/todo.entity';
import { BurnupPoint, GoalSnapshotsService } from './goal-snapshots.service';
import { TodoMapper } from './mappers/todo.mapper';
import { TodosService } from './todos.service';

@Controller('todos')
export class TodosController {
  constructor(
    private readonly todosService: TodosService,
    private readonly goalSnapshots: GoalSnapshotsService,
  ) {}

  /** Responses carry what each todo inherits, read once per request. */
  private async respond(
    userId: string,
    todos: TodoEntity[],
  ): Promise<TodoResponseDto[]> {
    const ancestry = await this.todosService.ancestry(userId);
    const today = this.todosService.today();
    return todos.map((todo) => TodoMapper.toResponseDto(todo, ancestry, today));
  }

  @Get()
  async findAll(@CurrentUser() user: AuthUser): Promise<TodoResponseDto[]> {
    const todos = await this.todosService.findAll(user.id);

    return this.respond(user.id, todos);
  }

  @Get('backlog')
  async backlog(@CurrentUser() user: AuthUser): Promise<TodoResponseDto[]> {
    const todos = await this.todosService.backlog(user.id);

    return this.respond(user.id, todos);
  }

  /** Declared before the `:id` routes, so "backlog" is never read as an id. */
  @Put('backlog/order')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorderBacklog(
    @CurrentUser() user: AuthUser,
    @Body() dto: ReorderBacklogDto,
  ): Promise<void> {
    return this.todosService.reorderBacklog(user.id, dto.ids);
  }

  @Get('hierarchy')
  hierarchy(@CurrentUser() user: AuthUser): Promise<HierarchyTodoResponse[]> {
    return this.todosService.hierarchy(user.id);
  }

  /** The quests directly below a quest, first to last (its "Unter-Quests"). */
  @Put(':id/children/order')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorderChildren(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReorderBacklogDto,
  ): Promise<void> {
    return this.todosService.reorderChildren(user.id, id, dto.ids);
  }

  @Get(':id/burnup')
  burnup(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<BurnupPoint[]> {
    return this.goalSnapshots.burnup(user.id, id);
  }

  @Get(':id/deletion-preview')
  deletionPreview(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<DeletionPreviewResponse> {
    return this.todosService.deletionPreview(user.id, id);
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TodoResponseDto> {
    const todo = await this.todosService.findOne(user.id, id);

    return (await this.respond(user.id, [todo]))[0];
  }

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() createTodoDto: CreateTodoDto,
  ): Promise<TodoResponseDto> {
    const todo = await this.todosService.create(user.id, createTodoDto);

    return (await this.respond(user.id, [todo]))[0];
  }

  @Get(':id/notes')
  async notes(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<NotesResponse> {
    return { notes: await this.todosService.notes(user.id, id) };
  }

  @Put(':id/notes')
  async setNotes(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetNotesDto,
  ): Promise<NotesResponse> {
    return {
      notes: await this.todosService.setNotes(user.id, id, dto.notes ?? null),
    };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() updateTodoDto: UpdateTodoDto,
  ): Promise<TodoResponseDto> {
    const todo = await this.todosService.update(user.id, id, updateTodoDto);

    return (await this.respond(user.id, [todo]))[0];
  }

  @Post(':id/reschedule')
  @HttpCode(HttpStatus.OK)
  async reschedule(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RescheduleTodoDto,
  ): Promise<TodoResponseDto> {
    const todo = await this.todosService.reschedule(user.id, id, dto);

    return (await this.respond(user.id, [todo]))[0];
  }

  @Post(':id/set-aside')
  @HttpCode(HttpStatus.OK)
  async setAside(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetAsideTodoDto,
  ): Promise<TodoResponseDto> {
    const todo = await this.todosService.setAside(user.id, id, dto.blocked);

    return (await this.respond(user.id, [todo]))[0];
  }

  @Post(':id/start-work')
  @HttpCode(HttpStatus.OK)
  async startWork(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TodoResponseDto> {
    const todo = await this.todosService.startWork(user.id, id);

    return (await this.respond(user.id, [todo]))[0];
  }

  /** The question before a move of an often postponed quest was answered. */
  @Post(':id/postpone-answer')
  @HttpCode(HttpStatus.NO_CONTENT)
  answerPostpone(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.todosService.answerPostpone(user.id, id);
  }

  /** "Rückgängig" after a delete: the quest and what went with it come back. */
  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  async restore(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TodoResponseDto> {
    const todo = await this.todosService.restore(user.id, id);

    return (await this.respond(user.id, [todo]))[0];
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DeleteTodoDto,
  ): Promise<void> {
    await this.todosService.remove(user.id, id, dto.confirmationToken);
  }
}

/** "Bei oft verschobenen Quests nachfragen" (docs/postponed-quests.md). */
@Controller('postpone-settings')
export class PostponeSettingsController {
  constructor(private readonly todosService: TodosService) {}

  @Get()
  find(@CurrentUser() user: AuthUser): Promise<PostponeSettingsResponse> {
    return this.todosService.postponeSettings(user.id);
  }

  @Put()
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SavePostponeSettingsDto,
  ): Promise<PostponeSettingsResponse> {
    return this.todosService.savePostponeSettings(user.id, dto.askOnPostpone);
  }
}
