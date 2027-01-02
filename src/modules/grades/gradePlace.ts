import type { GradePlace } from './GradeCenter';

const typed = (draft: GradePlace['draft']) => Boolean(draft && ['label', 'date', 'grade', 'weight'].some(name => draft[name]?.trim()));

/**
 * Opens the form for a new grade with what Provas knows. What is half typed for another subject waits there. Only what stands in the
 * way is asked about: false when the student wants to keep it.
 */
export function startGrade(place: GradePlace, next: Required<Pick<GradePlace, 'subjectId' | 'periodId' | 'draft'>>, discard: () => boolean): boolean {
  const from = `${place.subjectId}/${place.periodId}`, to = `${next.subjectId}/${next.periodId}`;
  const parked = { ...place.parked, [from]: place.draft };
  const there = parked[to];
  const same = there?.label === next.draft.label && there?.date === next.draft.date; // the same exam again: the grade typed for it stays
  if ((!same && typed(there) || typed(place.edit)) && !discard()) return false;
  Object.assign(place, next, { draft: same ? there : next.draft, parked: { ...parked, [to]: undefined }, editing: undefined, edit: undefined, profile: undefined, show: true });
  return true;
}
