import { describe, expect, it } from 'vitest';

import type { Crop, Exercise } from '../../types';
import {
  allRevealed,
  answeredLabels,
  evaluableLabels,
  keyOf,
  revealableLabels,
  setAllRevealed,
  setOneRevealed,
} from './view';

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

describe('sous-parties sans réponse dans le corrigé', () => {
  const noAnswers = (solution: Exercise['solution']) =>
    exercise({
      parts: [
        { label: 'a', question: crop, answer: null },
        { label: 'b', question: crop, answer: null },
      ],
      solution,
    });

  it('n’évalue que les sous-parties qui ont une réponse (balançoire : seule c)', () => {
    const ex = exercise({
      parts: [
        { label: 'a', question: crop, answer: null },
        { label: 'b', question: crop, answer: null },
        { label: 'c', question: crop, answer: crop },
      ],
    });
    expect(answeredLabels(ex, ['a', 'b', 'c'])).toEqual(['c']);
    expect(evaluableLabels(ex, ['a', 'b', 'c'])).toEqual(['c']);
    expect(revealableLabels(ex, ['a', 'b', 'c'])).toEqual(['c']);
  });

  it('corrigé non séparé par sous-partie : la solution globale se révèle, toutes s’évaluent', () => {
    const ex = noAnswers({ crops: [crop], pages: [2], finalOnly: false });
    expect(revealableLabels(ex, ['a', 'b'])).toEqual([null]);
    expect(evaluableLabels(ex, ['a', 'b'])).toEqual(['a', 'b']);
    expect(allRevealed(ex, ['a', 'b'], setAllRevealed({}, ex.id, ['a', 'b'], true))).toBe(true);
  });

  it('aucun corrigé : rien à révéler, toutes s’évaluent', () => {
    const ex = noAnswers(null);
    expect(revealableLabels(ex, ['a', 'b'])).toEqual([]);
    expect(evaluableLabels(ex, ['a', 'b'])).toEqual(['a', 'b']);
  });

  it('exercice sans sous-parties : évaluation globale', () => {
    expect(evaluableLabels(exercise({ parts: [] }), [])).toEqual([null]);
  });
});

describe('révéler et cacher une seule réponse', () => {
  const ex = exercise();
  const parts = ['a', 'b', 'c'];

  it('révèle puis re-cache une seule clé sans toucher aux autres', () => {
    let revealed = setAllRevealed({}, ex.id, parts, true);
    revealed = setOneRevealed(revealed, ex.id, 'b', false);
    expect(revealed[keyOf(ex.id, 'a')]).toBe(true);
    expect(revealed[keyOf(ex.id, 'b')]).toBe(false);
    expect(revealed[keyOf(ex.id, 'c')]).toBe(true);

    revealed = setOneRevealed(revealed, ex.id, 'b', true);
    expect(allRevealed(ex, parts, revealed)).toBe(true);
  });

  it('un seul « cacher » suffit à repasser en « pas tout révélé »', () => {
    const all = setAllRevealed({}, ex.id, parts, true);
    expect(allRevealed(ex, parts, all)).toBe(true);
    expect(allRevealed(ex, parts, setOneRevealed(all, ex.id, 'a', false))).toBe(false);
  });

  it('ne modifie pas l’objet d’origine ni les autres exercices', () => {
    const other = { [keyOf('algebre-1.2', 'a')]: true };
    const next = setOneRevealed(other, ex.id, 'a', true);
    expect(other[keyOf(ex.id, 'a')]).toBeUndefined();
    expect(next[keyOf('algebre-1.2', 'a')]).toBe(true);
  });

  it('gère la solution globale d’un exercice sans sous-parties', () => {
    const single = exercise({ parts: [], solution: { crops: [crop], pages: [2], finalOnly: false } });
    let revealed = setOneRevealed({}, single.id, null, true);
    expect(allRevealed(single, [], revealed)).toBe(true);
    revealed = setOneRevealed(revealed, single.id, null, false);
    expect(allRevealed(single, [], revealed)).toBe(false);
  });
});
