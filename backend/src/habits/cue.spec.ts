import {
  cueLinks,
  cueOf,
  cueRefusal,
  keptCueText,
  nextWhen,
  NO_WHEN,
} from './cue';

describe('nextWhen', () => {
  const timed = { ...NO_WHEN, timeOfDay: '07:00' };

  it('takes a cue Daily and clears the time', () => {
    expect(nextWhen(timed, { cueHabitId: 4 })).toEqual({
      timeOfDay: null,
      cueHabitId: 4,
      cueText: null,
    });
  });

  it('takes own words and clears the cue Daily', () => {
    expect(
      nextWhen(
        { ...NO_WHEN, cueHabitId: 4 },
        { cueText: 'nach dem Frühstück' },
      ),
    ).toEqual({
      timeOfDay: null,
      cueHabitId: null,
      cueText: 'nach dem Frühstück',
    });
  });

  it('takes a time and clears the own words', () => {
    expect(
      nextWhen({ ...NO_WHEN, cueText: 'abends' }, { timeOfDay: '18:00' }),
    ).toEqual({ ...NO_WHEN, timeOfDay: '18:00' });
  });

  it('keeps what is left out and clears what is sent as null', () => {
    expect(nextWhen(timed, {})).toEqual(timed);
    expect(nextWhen(timed, { cueText: null })).toEqual(timed);
    expect(nextWhen(timed, { timeOfDay: null })).toEqual(NO_WHEN);
  });

  it('refuses two at once', () => {
    expect(
      nextWhen(NO_WHEN, { timeOfDay: '07:00', cueText: 'abends' }),
    ).toMatchObject({
      status: 400,
    });
  });
});

describe('cueRefusal', () => {
  // Zähneputzen (1) ← Dehnen (2) ← Tagesplan (3); Lesen (4) follows nothing.
  const habits = [
    { id: 1, title: 'Zähneputzen', cueHabitId: null },
    { id: 2, title: 'Dehnen', cueHabitId: 1 },
    { id: 3, title: 'Tagesplan', cueHabitId: 2 },
    { id: 4, title: 'Lesen', cueHabitId: null },
  ];

  it('allows chains and several followers of one Daily', () => {
    expect(cueRefusal({ id: 4, title: 'Lesen' }, 3, habits)).toBeNull();
    expect(cueRefusal({ id: 4, title: 'Lesen' }, 1, habits)).toBeNull();
    expect(cueRefusal(null, 2, habits)).toBeNull();
  });

  it('refuses the Daily itself', () => {
    expect(cueRefusal({ id: 4, title: 'Lesen' }, 4, habits)).toEqual({
      status: 400,
      message: 'Dieses Daily hängt schon hinter „Lesen“.',
    });
  });

  it('refuses a Daily that follows it, also through a chain', () => {
    expect(cueRefusal({ id: 1, title: 'Zähneputzen' }, 3, habits)).toEqual({
      status: 400,
      message: 'Dieses Daily hängt schon hinter „Zähneputzen“.',
    });
  });

  it('refuses a Daily that is not one of the user’s', () => {
    expect(cueRefusal({ id: 4, title: 'Lesen' }, 99, habits)).toMatchObject({
      status: 400,
    });
  });
});

describe('cueOf', () => {
  const titles = new Map([[1, 'Zähneputzen']]);

  it('names the Daily it follows, or the own words', () => {
    expect(cueOf({ cueHabitId: 1, cueText: null }, titles)).toEqual({
      kind: 'habit',
      habitId: 1,
      title: 'Zähneputzen',
    });
    expect(cueOf({ cueHabitId: null, cueText: 'abends' }, titles)).toEqual({
      kind: 'text',
      text: 'abends',
    });
    expect(cueOf({ cueHabitId: null, cueText: null }, titles)).toBeNull();
  });

  it('says nothing about a Daily that is gone', () => {
    expect(cueOf({ cueHabitId: 7, cueText: null }, titles)).toBeNull();
  });
});

describe('cueLinks', () => {
  it('names the Daily it follows and those that follow it', () => {
    const habits = [
      { id: 1, title: 'Zähneputzen', cueHabitId: null },
      { id: 2, title: 'Dehnen', cueHabitId: 1 },
      { id: 3, title: 'Tagesplan', cueHabitId: 1 },
    ];
    expect(cueLinks(habits[0], habits)).toEqual({
      cueHabit: null,
      followers: [
        { id: 2, title: 'Dehnen' },
        { id: 3, title: 'Tagesplan' },
      ],
    });
    expect(cueLinks(habits[1], habits)).toEqual({
      cueHabit: { id: 1, title: 'Zähneputzen' },
      followers: [],
    });
  });
});

describe('keptCueText', () => {
  it('keeps "nach <title>" within 80 characters', () => {
    expect(keptCueText('Zähneputzen')).toBe('nach Zähneputzen');
    const long = keptCueText('x'.repeat(200));
    expect(long).toHaveLength(80);
    expect(long.endsWith('…')).toBe(true);
  });
});
