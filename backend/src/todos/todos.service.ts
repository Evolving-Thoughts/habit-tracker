import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { EntityManager, Repository } from 'typeorm';
import { assertOwnedCategory, normalizeWhy } from '../categories/assignment';
import { Clock } from '../common/clock';
import { assertDateOnly } from '../common/date/date-only.utils';
import { UserUnitOfWork } from '../common/user-unit-of-work';
import { timersOfTodos } from '../timers/stopwatch-store';
import { hasOpenStopwatch, todosDeleted } from '../timers/stopwatch-target';
import { TimerEntity } from '../timers/timer.entity';
import { CreateTodoDto } from './dto/create-todo.dto';
import { RescheduleTodoDto } from './dto/reschedule-todo.dto';
import {
  DeletionPreviewResponse,
  HierarchyTodoResponse,
} from './dto/todo-hierarchy-response.dto';
import { UpdateTodoDto } from './dto/update-todo.dto';
import { TodoEntity } from './entities/todo.entity';
import { TodoMapper } from './mappers/todo.mapper';
import { assertGoalAvailable, assertGoalShape, habitGoals } from './habit-goal';
import { assertCampaignFields, NO_CAMPAIGN_FIELDS } from './campaign-style';
import { backlogTodos } from './todo-agenda';
import { inProgressTodoIds } from './campaign-board';
import { cleanNotes, InvalidNotesError, NotesDocument } from './todo-notes';
import {
  bySiblingOrder,
  CorruptHierarchyError,
  InvalidPlacementError,
  TodoTree,
} from './todo-hierarchy';
import { ancestorChain, subtree } from './todo-hierarchy.queries';
import { loadTodoAncestry, TodoAncestry } from './todo-ancestry';
import { PostponeSettingsResponse } from './dto/postpone.dto';
import { PostponeSettingsEntity } from './postpone-settings.entity';
import { answered } from './postpone-count';
import {
  assertQuestPlan,
  firstBacklogPosition,
  nextBacklogPosition,
  saveQuest,
  setQuestAside,
  takeQuestIntoWork,
} from './quest-commands';

type DeletionSnapshot = {
  todos: TodoEntity[];
  timers: TimerEntity[];
  confirmationToken: string;
};

@Injectable()
export class TodosService {
  constructor(
    @InjectRepository(TodoEntity)
    private readonly todoRepository: Repository<TodoEntity>,
    private readonly clock: Clock,
    private readonly unitOfWork: UserUnitOfWork,
  ) {}

  /** The Berlin day the server counts as today. */
  today(): string {
    return this.clock.today();
  }

  /** What the user's todos inherit their reason from, as of now. */
  ancestry(
    userId: string,
    manager: EntityManager = this.todoRepository.manager,
  ): Promise<TodoAncestry> {
    return loadTodoAncestry(manager, userId, this.clock.today());
  }

  findAll(
    userId: string,
    manager: EntityManager = this.todoRepository.manager,
  ): Promise<TodoEntity[]> {
    return manager.getRepository(TodoEntity).find({
      where: { userId },
      order: { id: 'ASC' },
    });
  }

  /** Open todos without a day that one can work on: the Questlog, in its order. */
  backlog(userId: string): Promise<TodoEntity[]> {
    return backlogTodos(this.todoRepository.manager, userId);
  }

  /**
   * Stores the order the user sorted the Questlog into: the given quests
   * first, in that order, then every other quest of the Questlog in the
   * order it had. Nothing is written unless every id is one of the user's
   * quests in the Questlog.
   */
  async reorderBacklog(userId: string, ids: number[]): Promise<void> {
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('Every quest may appear only once');
    return this.unitOfWork.run(userId, async (manager) => {
      const backlog = await backlogTodos(manager, userId);
      const byId = new Map(backlog.map((todo) => [todo.id, todo]));
      if (ids.some((id) => !byId.has(id)))
        throw new NotFoundException('A quest to sort is not in the Questlog');
      const listed = new Set(ids);
      const order = [
        ...ids.map((id) => byId.get(id)!),
        ...backlog.filter((todo) => !listed.has(todo.id)),
      ];
      const repository = manager.getRepository(TodoEntity);
      for (const [backlogPosition, todo] of order.entries())
        if (todo.backlogPosition !== backlogPosition)
          await repository.update({ id: todo.id, userId }, { backlogPosition });
    });
  }

  /**
   * Stores the order of the quests directly below `parentId`: the given
   * quests first, in that order, then every other one in the order it had.
   * Nothing is written unless every id is one of its quests.
   */
  async reorderChildren(
    userId: string,
    parentId: number,
    ids: number[],
  ): Promise<void> {
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('Every quest may appear only once');
    return this.unitOfWork.run(userId, async (manager) => {
      await this.ownedTodo(manager, userId, parentId);
      const repository = manager.getRepository(TodoEntity);
      const children = bySiblingOrder(
        await repository.find({ where: { userId, parentId } }),
      );
      const byId = new Map(children.map((todo) => [todo.id, todo]));
      if (ids.some((id) => !byId.has(id)))
        throw new NotFoundException('A quest to sort is not below this quest');
      const listed = new Set(ids);
      const order = [
        ...ids.map((id) => byId.get(id)!),
        ...children.filter((todo) => !listed.has(todo.id)),
      ];
      for (const [siblingPosition, todo] of order.entries())
        if (todo.siblingPosition !== siblingPosition)
          await repository.update({ id: todo.id, userId }, { siblingPosition });
    });
  }

  findOne(userId: string, id: number): Promise<TodoEntity> {
    return this.ownedTodo(this.todoRepository.manager, userId, id);
  }

  /** The notes of one owned todo; they are loaded only here. */
  async notes(userId: string, id: number): Promise<NotesDocument | null> {
    const todo = await this.todoRepository.findOne({
      select: { id: true, notes: true },
      where: { id, userId },
    });
    if (!todo) throw new NotFoundException(`Todo with ID ${id} was not found`);
    return todo.notes ?? null;
  }

  /** Stores the notes reduced to what the editor can show. */
  setNotes(
    userId: string,
    id: number,
    input: unknown,
  ): Promise<NotesDocument | null> {
    let notes: NotesDocument | null;
    try {
      notes = cleanNotes(input);
    } catch (error) {
      if (error instanceof InvalidNotesError)
        throw new BadRequestException(error.message);
      throw error;
    }
    return this.unitOfWork.run(userId, async (manager) => {
      const todo = await this.ownedTodo(manager, userId, id);
      todo.notes = notes;
      await manager.getRepository(TodoEntity).save(todo);
      return notes;
    });
  }

  /**
   * Every todo with its subtree progress, from one consistent read: the
   * todos, campaigns, habit goals and `inProgress` come from one snapshot.
   */
  hierarchy(userId: string): Promise<HierarchyTodoResponse[]> {
    return this.unitOfWork.read(async (manager) => {
      const todos = bySiblingOrder(await this.findAll(userId, manager));
      const progress = this.tree(todos).progress();
      // One transaction, one connection: the reads go in order, not in parallel.
      const goals = await habitGoals(manager, todos);
      const ancestry = await this.ancestry(userId, manager);
      const inProgress = await inProgressTodoIds(manager, userId, todos);
      const today = this.clock.today();
      return todos.map((todo) => ({
        ...TodoMapper.toResponseDto(todo, ancestry, today),
        progress: progress.get(todo.id)!,
        habitGoal: goals.get(todo.id) ?? null,
        inProgress: inProgress.has(todo.id),
      }));
    });
  }

  async create(userId: string, dto: CreateTodoDto): Promise<TodoEntity> {
    const scheduledDate = dto.scheduledDate ?? null;
    const timeOfDay = dto.timeOfDay ?? null;
    assertQuestPlan(scheduledDate, timeOfDay);
    const parentId = dto.parentId ?? null;
    const campaign = {
      weeklyTargetMinutes: dto.weeklyTargetMinutes ?? null,
      color: dto.color ?? null,
      icon: dto.icon ?? null,
      targetDate: dto.targetDate ?? null,
      targetKind: dto.targetKind ?? null,
    };
    assertCampaignFields({ parentId, ...campaign });
    return this.unitOfWork.run(userId, async (manager) => {
      await this.assertCanPlace(manager, userId, null, parentId);
      const repository = manager.getRepository(TodoEntity);
      const categoryId =
        dto.categoryId !== undefined
          ? dto.categoryId
          : await this.parentCategory(manager, userId, parentId);
      await assertOwnedCategory(manager, userId, categoryId);
      return repository.save(
        repository.create({
          userId,
          parentId,
          categoryId,
          why: normalizeWhy(dto.why),
          title: dto.title,
          completed: false,
          completedAt: null,
          scheduledDate,
          timeOfDay,
          backlogPosition:
            scheduledDate === null
              ? dto.backlogPlace === 'top'
                ? await firstBacklogPosition(manager, userId)
                : await nextBacklogPosition(manager, userId)
              : null,
          plannedDurationMinutes: dto.plannedDurationMinutes ?? null,
          focusBlock: dto.focusBlock ?? 'default',
          ...campaign,
        }),
      );
    });
  }

  async update(
    userId: string,
    id: number,
    dto: UpdateTodoDto,
  ): Promise<TodoEntity> {
    if (!Object.values(dto).some((value) => value !== undefined))
      throw new BadRequestException('At least one property must be provided');
    return this.unitOfWork.run(userId, async (manager) => {
      const todo = await this.ownedTodo(manager, userId, id);
      if (dto.parentId !== undefined && dto.parentId !== todo.parentId) {
        await this.assertCanPlace(manager, userId, id, dto.parentId);
        todo.parentId = dto.parentId;
        // A quest that arrives below another one comes last there.
        todo.siblingPosition = null;
        // Below another todo it is no campaign any more.
        if (dto.parentId !== null) Object.assign(todo, NO_CAMPAIGN_FIELDS);
      }
      if (dto.weeklyTargetMinutes !== undefined)
        todo.weeklyTargetMinutes = dto.weeklyTargetMinutes;
      if (dto.color !== undefined) todo.color = dto.color;
      if (dto.icon !== undefined) todo.icon = dto.icon;
      if (dto.targetDate !== undefined) todo.targetDate = dto.targetDate;
      if (dto.targetKind !== undefined) todo.targetKind = dto.targetKind;
      assertCampaignFields(todo);
      if (dto.categoryId !== undefined) {
        await assertOwnedCategory(manager, userId, dto.categoryId);
        todo.categoryId = dto.categoryId;
      }
      if (dto.why !== undefined) todo.why = normalizeWhy(dto.why);
      if (dto.periodStart !== undefined) todo.periodStart = dto.periodStart;
      if (dto.periodEnd !== undefined) todo.periodEnd = dto.periodEnd;
      if (dto.goalHabitId !== undefined) todo.goalHabitId = dto.goalHabitId;
      if (dto.goalTarget !== undefined) todo.goalTarget = dto.goalTarget;
      assertGoalShape({
        periodStart: todo.periodStart ?? null,
        periodEnd: todo.periodEnd ?? null,
        goalHabitId: todo.goalHabitId ?? null,
        goalTarget: todo.goalTarget ?? null,
      });
      await assertGoalAvailable(manager, userId, todo);
      if (dto.title !== undefined) todo.title = dto.title;
      if (dto.plannedDurationMinutes !== undefined)
        todo.plannedDurationMinutes = dto.plannedDurationMinutes;
      if (dto.focusBlock !== undefined) todo.focusBlock = dto.focusBlock;
      return saveQuest(
        manager,
        todo,
        {
          scheduledDate: dto.scheduledDate,
          timeOfDay: dto.timeOfDay,
          completed: dto.completed,
          blocked: dto.blocked,
          timeboxed: dto.timeboxed,
        },
        this.clock.now(),
      );
    });
  }

  /** Moves an open todo to another day; an appointment keeps its time. */
  async reschedule(
    userId: string,
    id: number,
    dto: RescheduleTodoDto,
  ): Promise<TodoEntity> {
    assertDateOnly(dto.date);
    return this.unitOfWork.run(userId, async (manager) => {
      const todo = await this.ownedTodo(manager, userId, id);
      if (todo.completed)
        throw new ConflictException(
          'Erledigte Quests können nicht verschoben werden.',
        );
      if (!todo.scheduledDate)
        throw new BadRequestException('Die Quest hat noch keinen Termin.');
      if (dto.date < this.clock.today())
        throw new BadRequestException(
          'Quests können nicht in die Vergangenheit verschoben werden.',
        );
      if (todo.timeOfDay && !dto.confirmFixed)
        throw new ConflictException(
          'Feste Termine müssen ausdrücklich bestätigt werden.',
        );
      if (await hasOpenStopwatch(manager, userId, { kind: 'todo', id }))
        throw new ConflictException(
          'Beende zuerst die Stoppuhr, bevor du die Quest verschiebst.',
        );
      return saveQuest(
        manager,
        todo,
        { scheduledDate: dto.date },
        this.clock.now(),
      );
    });
  }

  /** Puts an open quest back out of "In Arbeit" (`setQuestAside`). */
  setAside(userId: string, id: number, blocked: boolean): Promise<TodoEntity> {
    return this.unitOfWork.run(userId, async (manager) =>
      setQuestAside(
        manager,
        await this.ownedTodo(manager, userId, id),
        blocked,
        this.clock.now(),
      ),
    );
  }

  /** Takes an open quest into "In Arbeit" by hand (`takeQuestIntoWork`). */
  startWork(userId: string, id: number): Promise<TodoEntity> {
    return this.unitOfWork.run(userId, async (manager) =>
      takeQuestIntoWork(
        manager,
        await this.ownedTodo(manager, userId, id),
        this.clock.now(),
      ),
    );
  }

  /** What deleting would remove, from one lock-free snapshot. */
  async deletionPreview(
    userId: string,
    id: number,
  ): Promise<DeletionPreviewResponse> {
    return this.unitOfWork.read(async (manager) => {
      const snapshot = await this.deletionSnapshot(manager, userId, id);
      return {
        confirmationToken: snapshot.confirmationToken,
        todos: snapshot.todos.map((t) => ({
          id: t.id,
          title: t.title,
          parentId: t.parentId ?? null,
          completed: t.completed,
        })),
        timers: snapshot.timers.map((t) => ({
          id: t.id,
          todoId: t.todoId!,
          title: t.title,
          state: t.state,
        })),
      };
    });
  }

  /**
   * Deletes the todo with its whole subtree and their timers, but only if
   * nothing changed since the preview that issued `confirmationToken`.
   * Soft delete keeps completion history; it all happens in one transaction.
   */
  async remove(
    userId: string,
    id: number,
    confirmationToken: string,
  ): Promise<void> {
    await this.unitOfWork.run(userId, async (manager) => {
      const snapshot = await this.deletionSnapshot(manager, userId, id);
      if (confirmationToken !== snapshot.confirmationToken)
        throw new ConflictException(
          'Deletion preview changed. Review the preview again.',
        );
      const ids = snapshot.todos.map((t) => t.id);
      await todosDeleted(manager, userId, ids, this.clock.now());
      await manager
        .getRepository(TodoEntity)
        .createQueryBuilder()
        .softDelete()
        .where('"userId" = :userId', { userId })
        .andWhere('"id" = ANY(:ids)', { ids })
        .execute();
    });
  }

  /**
   * "Rückgängig" after a delete: brings back the quest and every quest
   * deleted with it (the same soft delete, so the same `deletedAt`). Their
   * stopwatches stay gone. A quest that is not deleted comes back as it
   * is; one below a deleted quest cannot come back alone (409).
   */
  async restore(userId: string, id: number): Promise<TodoEntity> {
    return this.unitOfWork.run(userId, async (manager) => {
      const repository = manager.getRepository(TodoEntity);
      const todo = await repository.findOne({
        where: { id, userId },
        withDeleted: true,
      });
      if (!todo)
        throw new NotFoundException(`Todo with ID ${id} was not found`);
      if (todo.deletedAt === null) return todo;
      if (
        todo.parentId !== null &&
        !(await repository.existsBy({ id: todo.parentId, userId }))
      )
        throw new ConflictException(
          'Die Quest darüber ist gelöscht; diese Quest kann nicht allein zurückkommen.',
        );
      // Compared in the database: the stamp has more digits than a Date.
      await repository
        .createQueryBuilder()
        .restore()
        .where('"userId" = :userId', { userId })
        .andWhere(
          '"deletedAt" = (SELECT "deletedAt" FROM "todos" WHERE "id" = :id)',
          { id },
        )
        .execute();
      return this.ownedTodo(manager, userId, id);
    });
  }

  /**
   * The question before a move of an often postponed quest was answered:
   * it waits for three more postponements, and the very first question
   * is behind the person (only it offers "Nicht mehr nachfragen").
   */
  async answerPostpone(userId: string, id: number): Promise<void> {
    await this.unitOfWork.run(userId, async (manager) => {
      const todo = await this.ownedTodo(manager, userId, id);
      const { postponeAskedAt } = answered(todo, this.clock.today());
      await manager.update(TodoEntity, { id, userId }, { postponeAskedAt });
      const settings = await this.postponeSettingsOf(manager, userId);
      await manager
        .getRepository(PostponeSettingsEntity)
        .upsert({ userId, ...settings, firstQuestionShown: true }, ['userId']);
    });
  }

  postponeSettings(userId: string): Promise<PostponeSettingsResponse> {
    return this.postponeSettingsOf(this.todoRepository.manager, userId);
  }

  /** The switch in Einstellungen, under the user lock like every write. */
  savePostponeSettings(
    userId: string,
    askOnPostpone: boolean,
  ): Promise<PostponeSettingsResponse> {
    return this.unitOfWork.run(userId, async (manager) => {
      const current = await this.postponeSettingsOf(manager, userId);
      const next = { ...current, askOnPostpone };
      await manager
        .getRepository(PostponeSettingsEntity)
        .upsert({ userId, ...next }, ['userId']);
      return next;
    });
  }

  private async postponeSettingsOf(
    manager: EntityManager,
    userId: string,
  ): Promise<PostponeSettingsResponse> {
    const row = await manager
      .getRepository(PostponeSettingsEntity)
      .findOneBy({ userId });
    return {
      askOnPostpone: row?.askOnPostpone ?? true,
      firstQuestionShown: row?.firstQuestionShown ?? false,
    };
  }

  private async deletionSnapshot(
    manager: EntityManager,
    userId: string,
    id: number,
  ): Promise<DeletionSnapshot> {
    const todos = await subtree(manager, userId, id);
    if (!todos.length)
      throw new NotFoundException(`Todo with ID ${id} was not found`);
    const timers = await timersOfTodos(
      manager,
      userId,
      todos.map((t) => t.id),
    );
    // updatedAt changes with every edit, so it fingerprints each row.
    const confirmationToken = createHash('sha256')
      .update(
        JSON.stringify({
          userId,
          id,
          todos: todos.map((t) => [t.id, t.parentId, t.updatedAt]),
          timers: timers.map((t) => [t.id, t.state, t.updatedAt]),
        }),
      )
      .digest('hex');
    return { todos, timers, confirmationToken };
  }

  /** One of the user's todos, or a 404. */
  private async ownedTodo(
    manager: EntityManager,
    userId: string,
    id: number,
  ): Promise<TodoEntity> {
    const todo = await manager
      .getRepository(TodoEntity)
      .findOneBy({ id, userId });
    if (!todo) throw new NotFoundException(`Todo with ID ${id} was not found`);
    return todo;
  }

  /** A new child starts in its parent's category; there is no live inheritance. */
  private async parentCategory(
    manager: EntityManager,
    userId: string,
    parentId: number | null,
  ): Promise<number | null> {
    if (parentId === null) return null;
    const parent = await manager
      .getRepository(TodoEntity)
      .findOneBy({ id: parentId, userId });
    return parent?.categoryId ?? null;
  }

  /** Validates a placement against the parent's live ancestor chain. */
  private async assertCanPlace(
    manager: EntityManager,
    userId: string,
    id: number | null,
    parentId: number | null,
  ): Promise<void> {
    if (parentId === null) return;
    const chain = await ancestorChain(manager, userId, parentId);
    try {
      this.tree(chain).assertCanPlace(id, parentId);
    } catch (error) {
      if (error instanceof InvalidPlacementError)
        throw new BadRequestException(error.message);
      throw error;
    }
  }

  private tree(todos: TodoEntity[]): TodoTree<TodoEntity> {
    try {
      return TodoTree.of(todos);
    } catch (error) {
      // A cycle in stored data is our fault, not the client's.
      if (error instanceof CorruptHierarchyError)
        throw new InternalServerErrorException(error.message);
      throw error;
    }
  }
}
