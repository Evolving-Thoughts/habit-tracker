import {
  heldDecision,
  progressEdit,
  type HeldDecision,
  type Progress,
  type SeriesStanding,
} from './progress-rules';

const TODAY = '2026-11-20';
const calm: SeriesStanding = { held: null, raiseFrom: null };
const heldBy = (
  keepDifficulty: 'adventure' | 'relaxed' | null,
): SeriesStanding => ({
  held: { keepDifficulty },
  raiseFrom: null,
});
const on = (
  difficulty: Progress['difficulty'],
  mode: Progress['mode'] = 'streak',
) => ({
  mode,
  difficulty,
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
      current: on('hardcore'),
      wanted: { difficulty: 'relaxed' },
      expected: { mode: 'streak', difficulty: 'relaxed', reason: 'chosen' },
    },
    {
      name: 'changes nothing when nothing changes',
      current: on('adventure'),
      wanted: { difficulty: 'adventure', mode: 'streak' },
      expected: null,
    },
    {
      name: 'refuses Entspannt → Abenteuer before 14 clean days',
      current: on('relaxed'),
      wanted: { difficulty: 'adventure' },
      standing: { held: null, raiseFrom: '2026-11-21' },
      expected: {
        status: 409,
        message:
          'Zurück auf Abenteuer geht es nach 14 Tagen ohne Ausfall, ab dem 21.11.2026.',
      },
    },
    {
      name: 'allows Entspannt → Abenteuer after 14 clean days',
      current: on('relaxed'),
      wanted: { difficulty: 'adventure' },
      standing: { held: null, raiseFrom: TODAY },
      expected: { mode: 'streak', difficulty: 'adventure', reason: 'chosen' },
    },
    {
      name: 'refuses Hardcore without a new series',
      current: on('adventure'),
      wanted: { difficulty: 'hardcore' },
      expected: {
        status: 409,
        message:
          'Hardcore beginnt immer mit einer neuen Serie, die bei 0 anfängt.',
      },
    },
    {
      name: 'enters Hardcore as a new series',
      current: on('relaxed'),
      wanted: { difficulty: 'hardcore', newSeries: true },
      expected: {
        mode: 'streak',
        difficulty: 'hardcore',
        reason: 'new_hardcore_series',
      },
    },
    {
      name: 'refuses a new series below Hardcore',
      current: on('adventure'),
      wanted: { newSeries: true },
      expected: {
        status: 400,
        message: 'Eine neue Serie gibt es nur für Hardcore.',
      },
    },
    {
      name: 'refuses a difficulty change while the series is held',
      current: on('adventure'),
      wanted: { difficulty: 'relaxed' },
      standing: heldBy('relaxed'),
      expected: {
        status: 409,
        message:
          'Deine Serie wartet noch auf eine Entscheidung. Die Frage kommt, wenn du Heute öffnest.',
      },
    },
    {
      name: 'changes the mode always',
      current: on('hardcore'),
      wanted: { mode: 'none' },
      expected: { mode: 'none', difficulty: 'hardcore', reason: 'chosen' },
    },
    {
      name: 'ends a held series when leaving the series mode',
      current: on('adventure'),
      wanted: { mode: 'level' },
      standing: heldBy(null),
      expected: { mode: 'level', difficulty: 'adventure', reason: 'ended' },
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
      name: 'keeps by the easier difficulty that holds it',
      decision: 'keep',
      standing: heldBy('relaxed'),
      expected: {
        mode: 'streak',
        difficulty: 'relaxed',
        reason: 'kept_by_easier',
      },
    },
    {
      name: 'refuses to keep when no easier difficulty holds it',
      decision: 'keep',
      standing: heldBy(null),
      expected: {
        status: 409,
        message: 'Keine leichtere Schwierigkeit hält diese Serie.',
      },
    },
    {
      name: 'lets it end on its difficulty',
      decision: 'end',
      standing: heldBy('adventure'),
      expected: { mode: 'streak', difficulty: 'hardcore', reason: 'ended' },
    },
    {
      name: 'switches to level when no easier difficulty holds it',
      decision: 'level',
      standing: heldBy(null),
      expected: { mode: 'level', difficulty: 'hardcore', reason: 'ended' },
    },
    {
      name: 'refuses level while an easier difficulty holds it',
      decision: 'level',
      standing: heldBy('adventure'),
      expected: {
        status: 409,
        message:
          'Zu Level geht es nur, wenn keine leichtere Schwierigkeit die Serie hält.',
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
    expect(heldDecision(on('hardcore'), decision, standing)).toEqual(expected);
  });
});
