import { describe, expect, it } from 'vitest';

import type { Crop, Exercise } from '../../types';
import { allRevealed, keyOf, revealableLabels, setAllRevealed } from './view';

const crop: Crop = { src: 'x.png', w: 10, h: 10 };

function exercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: 'algebre-1.1',
    subject: 'algebre',
    section: '1.1',
    number: '1.1',
    title: '',
    pages: [1],
    statement: [crop],
    parts: [
      { label: 'a', question: crop, answer: crop },
      { label: 'b', question: crop, answer: crop },
      { label: 'c', question: crop, answer: null },
    ],
    solution: null,
    ...overrides,
  } as Exercise;
}

describe('révéler puis re-cacher', () => {
  const ex = exercise();
  const parts = ['a', 'b', 'c'];

  it('ne compte que les sous-parties qui ont une réponse', () => {
    expect(revealableLabels(ex, parts)).toEqual(['a', 'b']);
  });

  it('revealAll puis hideAll sur un exercice à plusieurs parties', () => {
    let revealed: Record<string, boolean> = {};
    expect(allRevealed(ex, parts, revealed)).toBe(false);

    revealed = setAllRevealed(revealed, ex.id, parts, true);
    expect(allRevealed(ex, parts, revealed)).toBe(true);
    for (const label of parts) expect(revealed[keyOf(ex.id, label)]).toBe(true);

    revealed = setAllRevealed(revealed, ex.id, parts, false);
    expect(allRevealed(ex, parts, revealed)).toBe(false);
    for (const label of [null, ...parts]) expect(revealed[keyOf(ex.id, label)]).toBe(false);
  });

  it('redevient « pas tout révélé » dès qu’une seule réponse est cachée', () => {
    const revealed = { ...setAllRevealed({}, ex.id, parts, true), [keyOf(ex.id, 'b')]: false };
    expect(allRevealed(ex, parts, revealed)).toBe(false);
  });

  it('ne touche pas aux autres exercices', () => {
    const other = { [keyOf('algebre-1.2', 'a')]: true };
    const next = setAllRevealed(other, ex.id, parts, false);
    expect(next[keyOf('algebre-1.2', 'a')]).toBe(true);
  });

  it('exercice sans sous-parties : la solution globale est révélable', () => {
    const single = exercise({ parts: [], solution: { crops: [crop], pages: [2], finalOnly: false } });
    expect(revealableLabels(single, [])).toEqual([null]);
    expect(allRevealed(single, [], {})).toBe(false);
    const revealed = setAllRevealed({}, single.id, [], true);
    expect(allRevealed(single, [], revealed)).toBe(true);
    expect(allRevealed(single, [], setAllRevealed(revealed, single.id, [], false))).toBe(false);
  });

  it('exercice sans sous-parties ni solution : rien à révéler', () => {
    const single = exercise({ parts: [], solution: null });
    expect(revealableLabels(single, [])).toEqual([]);
    expect(allRevealed(single, [], {})).toBe(false);
  });
});
