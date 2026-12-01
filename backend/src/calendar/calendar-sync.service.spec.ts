import type { DataSource } from 'typeorm';
import type { LiveService } from '../live/live.service';
import { CalendarSyncService } from './calendar-sync.service';

describe('CalendarSyncService.syncAll', () => {
  it('syncs every person even when the sync of one fails', async () => {
    const db = {
      getRepository: () => ({
        findBy: () => Promise.resolve([{ userId: 'a' }, { userId: 'b' }]),
      }),
    } as unknown as DataSource;
    const live = { notify: jest.fn() };
    const service = new CalendarSyncService(
      db,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      live as unknown as LiveService,
    );
    const syncUser = jest
      .spyOn(service, 'syncUser')
      .mockImplementation((userId) =>
        userId === 'a' ? Promise.reject(new Error('a')) : Promise.resolve(),
      );
    await service.syncAll();
    expect(syncUser).toHaveBeenCalledTimes(2);
    expect(live.notify).toHaveBeenCalledWith('b');
  });
});
