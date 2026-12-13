import type { Crop, Exercise, Rect } from './types.js';

/** Même résolution que les découpes du pipeline (150 dpi). */
export const SHEET_DPI = 150;

function px(value: number): number {
  return Math.round((value * SHEET_DPI) / 72);
}

function key(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1);
}

/**
 * Exercice d'un seul tenant : pour chaque page, le cadre qui englobe l'énoncé
 * (texte et figure) et toutes les sous-questions. Le polycopié découpe l'énoncé
 * et les questions séparément, et l'énoncé déborde souvent sur les questions :
 * une seule image par page évite les morceaux coupés et les doublons.
 *
 * Renvoie `[]` quand un morceau n'a pas de cadre en points (l'interface garde
 * alors les découpes séparées).
 */
export function computeSheet(exercise: Exercise): Crop[] {
  const pieces = [...exercise.statement, ...exercise.parts.map((part) => part.question)];
  if (pieces.length === 0) return [];

  const byPage = new Map<number, Rect>();
  for (const piece of pieces) {
    if (piece.page === undefined || !piece.rect) return [];
    const [x0, y0, x1, y1] = piece.rect;
    const current = byPage.get(piece.page);
    byPage.set(
      piece.page,
      current
        ? [Math.min(current[0], x0), Math.min(current[1], y0), Math.max(current[2], x1), Math.max(current[3], y1)]
        : [x0, y0, x1, y1],
    );
  }

  return [...byPage.keys()]
    .sort((a, b) => a - b)
    .map((page) => {
      const rect = byPage.get(page)!;
      const [x0, y0, x1, y1] = rect;
      return {
        src: `sheets/${exercise.id}/${page}/${[x0, y0, x1, y1].map(key).join('_')}.png`,
        w: Math.max(px(x1) - px(x0), 1),
        h: Math.max(px(y1) - px(y0), 1),
        page,
        rect,
      };
    });
}
