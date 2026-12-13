import { describe, expect, it } from 'vitest';

import { computeSheet } from '../src/sheet.js';
import type { Crop } from '../src/types.js';
import { exercise, part } from './helpers.js';

function at(page: number, rect: [number, number, number, number]): Crop {
  return { src: 'crops/x.png', w: 10, h: 10, page, rect };
}

describe('computeSheet', () => {
  it('englobe énoncé, figure et toutes les questions dans une seule image (balançoire 2.18)', () => {
    const ex = exercise('2.18', {
      subject: 'physique',
      parts: [
        { ...part('a', false), question: at(72, [71.4, 348.2, 314.9, 382.7]) },
        { ...part('b', false), question: at(72, [71, 381.4, 314.9, 415.9]) },
        { ...part('c'), question: at(72, [71.9, 414.5, 314.9, 463.5]) },
      ],
    });
    ex.statement = [at(72, [62, 230.2, 555.9, 421.3])];

    const sheet = computeSheet(ex);
    expect(sheet).toHaveLength(1);
    expect(sheet[0]!.page).toBe(72);
    expect(sheet[0]!.rect).toEqual([62, 230.2, 555.9, 463.5]);
    expect(sheet[0]!.src).toBe('sheets/physique-2.18/72/62.0_230.2_555.9_463.5.png');
    expect(sheet[0]!.w).toBe(1029);
    expect(sheet[0]!.h).toBe(486);
  });

  it('une image par page quand l’exercice continue sur la page suivante', () => {
    const ex = exercise('1.1', {
      parts: [
        { ...part('a'), question: at(13, [50, 700, 300, 760]) },
        { ...part('b'), question: at(14, [50, 60, 300, 120]) },
      ],
    });
    ex.statement = [at(13, [40, 500, 550, 700])];
    expect(computeSheet(ex).map((crop) => [crop.page, crop.rect])).toEqual([
      [13, [40, 500, 550, 760]],
      [14, [50, 60, 300, 120]],
    ]);
  });

  it('sans cadre en points : pas d’image unique (repli sur les découpes)', () => {
    expect(computeSheet(exercise('1.1'))).toEqual([]);
  });
});
