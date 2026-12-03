import { describe, expect, it } from 'vitest';

import type { Exercise } from '../types';
import { applySeed, decodeSeed, droppedMessage } from './seed';

function encode(value: unknown): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function exercise(id: string, labels: string[]): Exercise {
  return {
    id,
    subject: 'algebre',
    number: id.split('-')[1] ?? '',
    title: null,
    section: '1.1',
    pages: [1],
    statement: [],
    parts: labels.map((label) => ({ label, question: { src: 'q.png', w: 1, h: 1 }, answer: null })),
    solution: null,
    flags: [],
    verified: false,
    status: 'todo',
    lastAttemptAt: null,
    lastElapsedMs: null,
    manualSlots: [],
  };
}

const catalog = new Map([
  ['algebre-7.49', exercise('algebre-7.49', ['a', 'b', 'c', 'd'])],
  ['algebre-2.4', exercise('algebre-2.4', [])],
]);

describe('decodeSeed', () => {
  it('lit la sélection d’un lien', () => {
    const seed = decodeSeed(encode({ v: 1, mode: 'all', exp: 1, items: [{ exerciseId: 'algebre-7.49', parts: ['c', 'd'] }] }));
    expect(seed).toEqual({ mode: 'all', items: [{ exerciseId: 'algebre-7.49', parts: ['c', 'd'] }] });
  });

  it('gère les accents dans le JSON', () => {
    const seed = decodeSeed(encode({ mode: 'step', items: [{ exerciseId: 'physique-é', parts: [] }] }));
    expect(seed?.items[0]?.exerciseId).toBe('physique-é');
  });

  it('renvoie null pour tout ce qui est absent ou abîmé', () => {
    expect(decodeSeed(null)).toBeNull();
    expect(decodeSeed('')).toBeNull();
    expect(decodeSeed('pas-du-base64!!')).toBeNull();
    expect(decodeSeed(encode({ mode: 'nope', items: [] }))).toBeNull();
    expect(decodeSeed(encode({ mode: 'step', items: 'x' }))).toBeNull();
    expect(decodeSeed(encode({ mode: 'step', items: [{ exerciseId: 1, parts: [] }] }))).toBeNull();
    expect(decodeSeed(encode({ mode: 'step', items: [{ exerciseId: 'a', parts: [1] }] }))).toBeNull();
  });
});

describe('applySeed', () => {
  it('garde les parties citées, dans l’ordre du catalogue', () => {
    const result = applySeed(
      { mode: 'step', items: [{ exerciseId: 'algebre-7.49', parts: ['d', 'c'] }] },
      catalog,
    );
    expect(result.items).toEqual([{ exerciseId: 'algebre-7.49', parts: ['c', 'd'] }]);
    expect(result.dropped).toBe(0);
  });

  it('écarte un identifiant inconnu sans casser le reste', () => {
    const result = applySeed(
      {
        mode: 'step',
        items: [
          { exerciseId: 'algebre-9.99', parts: [] },
          { exerciseId: 'algebre-2.4', parts: [] },
        ],
      },
      catalog,
    );
    expect(result.items).toEqual([{ exerciseId: 'algebre-2.4', parts: [] }]);
    expect(result.dropped).toBe(1);
  });

  it('ignore une partie inexistante, mais écarte l’exercice si plus aucune ne survit', () => {
    const some = applySeed({ mode: 'step', items: [{ exerciseId: 'algebre-7.49', parts: ['a', 'z'] }] }, catalog);
    expect(some.items[0]?.parts).toEqual(['a']);
    expect(some.dropped).toBe(0);

    const none = applySeed({ mode: 'step', items: [{ exerciseId: 'algebre-7.49', parts: ['z'] }] }, catalog);
    expect(none.items).toEqual([]);
    expect(none.dropped).toBe(1);
  });

  it('formule le message au singulier et au pluriel', () => {
    expect(droppedMessage(1)).toBe('1 exercice du lien n’existe plus dans le catalogue.');
    expect(droppedMessage(3)).toBe('3 exercices du lien n’existent plus dans le catalogue.');
  });
});
