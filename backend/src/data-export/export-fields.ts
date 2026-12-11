import {
  DAY_PATTERN,
  TIME_OF_DAY_PATTERN,
} from '../common/validation/field-rules';
import { cleanNotes, type NotesDocument } from '../todos/todo-notes';

/**
 * One field of an exported row: what it holds (`T`, types only) and the
 * German words for a value that does not fit, or null when it fits.
 */
export type Field<T> = {
  readonly problem: (value: unknown) => string | null;
  /** May be missing from the row (a flag added after the format). */
  readonly optional?: boolean;
  /** Never set; carries the value's type for `RowOf`. */
  readonly type?: T;
};

export type Shape = Record<string, Field<unknown>>;

type OptionalKeys<S extends Shape> = {
  [K in keyof S]: S[K] extends { optional: true } ? K : never;
}[keyof S];

/** The row a shape describes, as it stands in the file. */
export type RowOf<S extends Shape> = {
  -readonly [K in Exclude<keyof S, OptionalKeys<S>>]: S[K] extends Field<
    infer T
  >
    ? T
    : never;
} & {
  -readonly [K in OptionalKeys<S>]?: S[K] extends Field<infer T> ? T : never;
};

const field = <T>(problem: (value: unknown) => string | null): Field<T> => ({
  problem,
});

const INT_MAX = 2_147_483_647;

export const integer = (min = -INT_MAX, max = INT_MAX): Field<number> =>
  field((value) =>
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
      ? null
      : `ganze Zahl von ${min} bis ${max} erwartet`,
  );

export const id = (): Field<number> => integer(1);

export const text = (max: number, { empty = true } = {}): Field<string> =>
  field((value) =>
    typeof value === 'string' &&
    value.length <= max &&
    (empty || value.trim() !== '')
      ? null
      : `Text mit ${empty ? '' : '1 bis '}höchstens ${max} Zeichen erwartet`,
  );

export const bool = (): Field<boolean> =>
  field((value) =>
    typeof value === 'boolean' ? null : 'true oder false erwartet',
  );

function isCalendarDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** A day as YYYY-MM-DD. */
export const day = (): Field<string> =>
  field((value) =>
    typeof value === 'string' && isCalendarDay(value)
      ? null
      : 'Datum als JJJJ-MM-TT erwartet',
  );

/** A wall-clock time as HH:mm. */
export const time = (): Field<string> =>
  field((value) =>
    typeof value === 'string' && TIME_OF_DAY_PATTERN.test(value)
      ? null
      : 'Uhrzeit als HH:MM erwartet',
  );

const INSTANT_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

/** A moment as an ISO 8601 text with its offset, as JSON writes dates. */
export const instant = (): Field<string> =>
  field((value) =>
    typeof value === 'string' &&
    INSTANT_PATTERN.test(value) &&
    !Number.isNaN(Date.parse(value))
      ? null
      : 'Zeitpunkt im ISO-Format erwartet',
  );

export const oneOf = <const V extends string>(values: readonly V[]): Field<V> =>
  field((value) =>
    typeof value === 'string' && (values as readonly string[]).includes(value)
      ? null
      : `einer der Werte ${values.join(', ')} erwartet`,
  );

/** A field a row may leave out; when present it must fit `inner`. */
export const optional = <T>(
  inner: Field<T>,
): Field<T | undefined> & { readonly optional: true } => ({
  problem: inner.problem,
  optional: true,
});

export const nullable = <T>(inner: Field<T>): Field<T | null> =>
  field((value) => (value === null ? null : inner.problem(value)));

export const list = <T>(inner: Field<T>, max = 1000): Field<T[]> =>
  field((value) => {
    if (!Array.isArray(value) || value.length > max)
      return `Liste mit höchstens ${max} Einträgen erwartet`;
    for (const item of value) {
      const problem = inner.problem(item);
      if (problem) return `in der Liste: ${problem}`;
    }
    return null;
  });

/** A rich-text notes document as the editor stores it, or null. */
export const notes = (): Field<NotesDocument | null> =>
  field((value) => {
    try {
      cleanNotes(value);
      return null;
    } catch {
      return 'Notizen als Dokument des Editors erwartet';
    }
  });

/** An object of the given shape (nested settings such as work hours). */
export const object = <S extends Shape>(shape: S): Field<RowOf<S>> =>
  field((value) => {
    const problems = rowProblems(value, shape);
    return problems.length ? problems[0] : null;
  });

/** Every field of `value` that does not fit `shape`, as German words. */
export function rowProblems(value: unknown, shape: Shape): string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return ['Objekt erwartet'];
  const row = value as Record<string, unknown>;
  const problems: string[] = [];
  for (const [key, check] of Object.entries(shape)) {
    const problem =
      row[key] === undefined
        ? check.optional
          ? null
          : 'fehlt'
        : check.problem(row[key]);
    if (problem) problems.push(`Feld „${key}“: ${problem}`);
  }
  return problems;
}
