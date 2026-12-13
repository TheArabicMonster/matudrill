import type { Exercise, ResultValue, Subject } from '../../types';

export type Results = Record<string, ResultValue>;

export function keyOf(exerciseId: string, label: string | null): string {
  return `${exerciseId}::${label ?? ''}`;
}

export interface SessionView {
  exercise: Exercise;
  /** Matière de l'exercice : le PDF à ouvrir dans l'éditeur de recadrage. */
  subject: Subject;
  parts: string[];
  results: Results;
  revealed: Record<string, boolean>;
  editing: Record<string, boolean>;
  saving: boolean;
  attemptError: string | null;
  activePart: string | null;
  setActivePart: (label: string | null) => void;
  reveal: (label: string | null) => void;
  /** Re-cache la réponse d'une sous-question (ou la solution globale pour `null`). */
  hide: (label: string | null) => void;
  revealAll: () => void;
  hideAll: () => void;
  evaluate: (label: string | null, result: ResultValue) => void;
  setEditing: (label: string | null, editing: boolean) => void;
  retry: () => void;
}

export function isComplete(view: Pick<SessionView, 'exercise' | 'parts' | 'results'>): boolean {
  if (view.parts.length === 0) {
    return view.results[keyOf(view.exercise.id, null)] !== undefined;
  }
  return view.parts.every((label) => view.results[keyOf(view.exercise.id, label)] !== undefined);
}

/** Sous-parties choisies dont le corrigé donne une réponse. */
export function answeredLabels(exercise: Exercise, parts: string[]): string[] {
  return parts.filter((label) => exercise.parts.find((part) => part.label === label)?.answer);
}

/**
 * Réponses qu'un exercice permet de révéler : la solution globale (`null`) pour
 * un exercice sans sous-parties, sinon les sous-parties qui ont une réponse.
 * Quand aucune sous-partie n'a de réponse à elle mais que le corrigé existe
 * (réponses non séparées), c'est la solution globale qui se révèle.
 */
export function revealableLabels(exercise: Exercise, parts: string[]): (string | null)[] {
  const hasSolution = Boolean(exercise.solution && exercise.solution.crops.length > 0);
  if (parts.length === 0) return hasSolution ? [null] : [];
  const answered = answeredLabels(exercise, parts);
  if (answered.length > 0) return answered;
  return hasSolution ? [null] : [];
}

/**
 * Sous-parties à auto-évaluer en mode « tout afficher » : celles qui ont une
 * réponse dans le corrigé ; toutes, si le corrigé n'en sépare aucune.
 */
export function evaluableLabels(exercise: Exercise, parts: string[]): (string | null)[] {
  if (parts.length === 0) return [null];
  const answered = answeredLabels(exercise, parts);
  return answered.length > 0 ? answered : parts;
}

/** Vrai quand il y a quelque chose à révéler et que tout l'est. */
export function allRevealed(
  exercise: Exercise,
  parts: string[],
  revealed: Record<string, boolean>,
): boolean {
  const labels = revealableLabels(exercise, parts);
  return labels.length > 0 && labels.every((label) => revealed[keyOf(exercise.id, label)] === true);
}

/** Révèle (`true`) ou re-cache (`false`) une seule réponse, sans toucher aux autres. */
export function setOneRevealed(
  previous: Record<string, boolean>,
  exerciseId: string,
  label: string | null,
  value: boolean,
): Record<string, boolean> {
  return { ...previous, [keyOf(exerciseId, label)]: value };
}

/**
 * Révèle (`value = true`) ou re-cache (`false`) la question globale et toutes
 * les sous-parties d'un exercice. Les évaluations ne sont pas concernées.
 */
export function setAllRevealed(
  previous: Record<string, boolean>,
  exerciseId: string,
  parts: string[],
  value: boolean,
): Record<string, boolean> {
  const next = { ...previous, [keyOf(exerciseId, null)]: value };
  for (const label of parts) next[keyOf(exerciseId, label)] = value;
  return next;
}
