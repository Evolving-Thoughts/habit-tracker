import {
  heldDecision,
  progressEdit,
  type HeldDecision,
  type Progress,
  type SeriesStanding,
} from './progress-rules';

const TODAY = '2026-11-20';
const calm: SeriesStanding = { held: null, raiseFrom: null };
const heldBy = (keepLevel: 'normal' | 'easy' | null): SeriesStanding => ({
  held: { keepLevel },
  raiseFrom: null,
});
const on = (level: Progress['level'], mode: Progress['mode'] = 'streak') => ({
  mode,
  level,
});

describe('progressEdit', () => {
  it.each<{
    name: string;
    current: Progress;
    wanted: Parameters<typeof progressEdit>[1];
    standing?: SeriesStanding;
    expected: ReturnType<typeof progressEdit>;
  }>([
    {
      name: 'goes down always',
      current: on('strict'),
      wanted: { level: 'easy' },
      expected: { mode: 'streak', level: 'easy', reason: 'chosen' },
    },
    {
      name: 'changes nothing when nothing changes',
      current: on('normal'),
      wanted: { level: 'normal', mode: 'streak' },
      expected: null,
    },
    {
      name: 'refuses Locker → Normal before 14 clean days',
      current: on('easy'),
      wanted: { level: 'normal' },
      standing: { held: null, raiseFrom: '2026-11-21' },
      expected: {
        status: 409,
        message:
          'Zurück auf Normal geht es nach 14 Tagen ohne Ausfall, ab dem 21.11.2026.',
      },
    },
    {
      name: 'allows Locker → Normal after 14 clean days',
      current: on('easy'),
      wanted: { level: 'normal' },
      standing: { held: null, raiseFrom: TODAY },
      expected: { mode: 'streak', level: 'normal', reason: 'chosen' },
    },
    {
      name: 'refuses Streng without a new series',
      current: on('normal'),
      wanted: { level: 'strict' },
      expected: {
        status: 409,
        message:
          'Streng beginnt immer mit einer neuen Serie, die bei 0 anfängt.',
      },
    },
    {
      name: 'enters Streng as a new series',
      current: on('easy'),
      wanted: { level: 'strict', newSeries: true },
      expected: {
        mode: 'streak',
        level: 'strict',
        reason: 'new_strict_series',
      },
    },
    {
      name: 'refuses a new series below Streng',
      current: on('normal'),
      wanted: { newSeries: true },
      expected: {
        status: 400,
        message: 'Eine neue Serie gibt es nur für Streng.',
      },
    },
    {
      name: 'refuses a level change while the series is held',
      current: on('normal'),
      wanted: { level: 'easy' },
      standing: heldBy('easy'),
      expected: {
        status: 409,
        message:
          'Deine Serie wartet noch auf eine Entscheidung. Die Frage kommt, wenn du Heute öffnest.',
      },
    },
    {
      name: 'changes the mode always',
      current: on('strict'),
      wanted: { mode: 'none' },
      expected: { mode: 'none', level: 'strict', reason: 'chosen' },
    },
    {
      name: 'ends a held series when leaving the series mode',
      current: on('normal'),
      wanted: { mode: 'strength' },
      standing: heldBy(null),
      expected: { mode: 'strength', level: 'normal', reason: 'ended' },
    },
  ])('$name', ({ current, wanted, standing = calm, expected }) => {
    expect(progressEdit(current, wanted, standing, TODAY)).toEqual(expected);
  });
});

describe('heldDecision', () => {
  it.each<{
    name: string;
    decision: HeldDecision;
    standing: SeriesStanding;
    expected: ReturnType<typeof heldDecision>;
  }>([
    {
      name: 'keeps by the easier level that holds it',
      decision: 'keep',
      standing: heldBy('easy'),
      expected: { mode: 'streak', level: 'easy', reason: 'kept_by_easier' },
    },
    {
      name: 'refuses to keep when no easier level holds it',
      decision: 'keep',
      standing: heldBy(null),
      expected: {
        status: 409,
        message: 'Keine leichtere Stufe hält diese Serie.',
      },
    },
    {
      name: 'lets it end on its level',
      decision: 'end',
      standing: heldBy('normal'),
      expected: { mode: 'streak', level: 'strict', reason: 'ended' },
    },
    {
      name: 'switches to strength when no easier level holds it',
      decision: 'strength',
      standing: heldBy(null),
      expected: { mode: 'strength', level: 'strict', reason: 'ended' },
    },
    {
      name: 'refuses strength while an easier level holds it',
      decision: 'strength',
      standing: heldBy('normal'),
      expected: {
        status: 409,
        message:
          'Zu Level geht es nur, wenn keine leichtere Stufe die Serie hält.',
      },
    },
    {
      name: 'refuses without a held series',
      decision: 'end',
      standing: calm,
      expected: {
        status: 409,
        message: 'Diese Serie wartet auf keine Entscheidung.',
      },
    },
  ])('$name', ({ decision, standing, expected }) => {
    expect(heldDecision(on('strict'), decision, standing)).toEqual(expected);
  });
});
