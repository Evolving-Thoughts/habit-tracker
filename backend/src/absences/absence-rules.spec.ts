import { absenceRefusal, deleteRefusal, newEndRefusal } from './absence-rules';

const TODAY = '2026-11-20';
const days = (startDate: string, endDate: string) => ({ startDate, endDate });

describe('absenceRefusal', () => {
  it.each<{
    name: string;
    days: ReturnType<typeof days>;
    hardcore?: string[];
    status: number | null;
  }>([
    {
      name: 'allows one ahead',
      days: days('2026-11-23', '2026-11-27'),
      status: null,
    },
    {
      name: 'allows one 7 days back',
      days: days('2026-11-13', '2026-11-20'),
      status: null,
    },
    {
      name: 'refuses one 8 days back',
      days: days('2026-11-12', '2026-11-20'),
      status: 409,
    },
    {
      name: 'refuses an end before the start',
      days: days('2026-11-22', '2026-11-21'),
      status: 400,
    },
    {
      name: 'refuses Hardcore Dailies from today',
      days: days(TODAY, '2026-11-22'),
      hardcore: ['Lesen'],
      status: 409,
    },
    {
      name: 'allows Hardcore Dailies from tomorrow',
      days: days('2026-11-21', '2026-11-22'),
      hardcore: ['Lesen'],
      status: null,
    },
  ])('$name', ({ days, hardcore = [], status }) => {
    expect(absenceRefusal(days, TODAY, hardcore)?.status ?? null).toBe(status);
  });
});

describe('newEndRefusal', () => {
  it.each<{
    name: string;
    absence: ReturnType<typeof days>;
    end: string;
    hardcore?: string[];
    status: number | null;
  }>([
    {
      name: 'ends a running one yesterday',
      absence: days('2026-11-15', '2026-11-25'),
      end: '2026-11-19',
      status: null,
    },
    {
      name: 'refuses an end before yesterday',
      absence: days('2026-11-15', '2026-11-25'),
      end: '2026-11-18',
      status: 409,
    },
    {
      name: 'refuses an end before its start',
      absence: days(TODAY, '2026-11-25'),
      end: '2026-11-19',
      status: 400,
    },
    {
      name: 'refuses one that is over',
      absence: days('2026-11-14', '2026-11-18'),
      end: '2026-11-25',
      status: 409,
    },
    {
      name: 'lengthens a running one',
      absence: days('2026-11-15', '2026-11-22'),
      end: '2026-11-25',
      status: null,
    },
    {
      name: 'refuses to lengthen into today for Hardcore Dailies',
      absence: days('2026-11-15', '2026-11-19'),
      end: '2026-11-22',
      hardcore: ['Lesen'],
      status: 409,
    },
  ])('$name', ({ absence, end, hardcore = [], status }) => {
    expect(newEndRefusal(absence, end, TODAY, hardcore)?.status ?? null).toBe(
      status,
    );
  });
});

describe('deleteRefusal', () => {
  it.each([
    { absence: days('2026-11-13', '2026-11-15'), status: null },
    { absence: days('2026-11-25', '2026-11-26'), status: null },
    { absence: days('2026-11-12', '2026-11-19'), status: 409 },
  ])('$absence.startDate–$absence.endDate: $status', ({ absence, status }) => {
    expect(deleteRefusal(absence, TODAY)?.status ?? null).toBe(status);
  });
});
