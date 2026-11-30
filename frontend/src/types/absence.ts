/** An Auszeit as GET/POST/PATCH /absences answer it. */
export type Absence = {
  id: number;
  from: string;
  to: string;
  habitIds: number[];
};

/** POST /absences: without habitIds every active Daily. */
export type CreateAbsenceInput = {
  from: string;
  to: string;
  habitIds?: number[];
};

/** PATCH /absences/:id: a new last day, e.g. yesterday to end it early. */
export type UpdateAbsenceInput = { to: string };
