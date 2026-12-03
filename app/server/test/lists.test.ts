import { beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createApp } from '../src/app.js';
import { Store } from '../src/db.js';
import type { Catalog, ExerciseListDetail } from '../src/types.js';
import { exercise, makeCatalog, part } from './helpers.js';

let store: Store;
let catalog: Catalog;
let app: ReturnType<typeof createApp>;

function json(body: unknown, method = 'POST'): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

async function createList(body: Record<string, unknown> = { name: 'Test 3 algèbre' }): Promise<ExerciseListDetail> {
  const response = await app.request('/api/lists', json(body));
  expect(response.status).toBe(201);
  return (await response.json()) as ExerciseListDetail;
}

async function addItem(listId: string, exerciseId: string, parts: string[]): Promise<ExerciseListDetail> {
  const response = await app.request(`/api/lists/${listId}/items`, json({ exerciseId, parts }));
  expect(response.status).toBe(201);
  return (await response.json()) as ExerciseListDetail;
}

beforeEach(() => {
  catalog = makeCatalog([
    exercise('1.1', { parts: [part('a'), part('b'), part('c')] }),
    exercise('1.2', { parts: [part('a'), part('b')] }),
    exercise('1.3', { parts: [part('a')] }),
    exercise('2.4', { parts: [] }),
  ]);
  store = new Store(':memory:');
  app = createApp({
    getCatalog: () => catalog,
    store,
    dataDir: '/tmp/matudrill-test',
    appDataDir: '/tmp/matudrill-test/app-data',
  });
});

describe('listes : création et lecture', () => {
  it('crée une liste vide, nommée, avec une description', async () => {
    const list = await createList({ name: '  Révision examen  ', description: 'Chapitres 1 et 2' });
    expect(list.id).toMatch(/^lst_/);
    expect(list.name).toBe('Révision examen');
    expect(list.description).toBe('Chapitres 1 et 2');
    expect(list.exerciseCount).toBe(0);
    expect(list.items).toEqual([]);
  });

  it('refuse un nom vide ou trop long', async () => {
    expect((await app.request('/api/lists', json({ name: '   ' }))).status).toBe(400);
    expect((await app.request('/api/lists', json({ name: 'x'.repeat(121) }))).status).toBe(400);
    expect((await app.request('/api/lists', json({}))).status).toBe(400);
  });

  it('crée une liste avec ses exercices d’un coup, sans doublon', async () => {
    const list = await createList({
      name: 'Depuis le panier',
      items: [
        { exerciseId: 'algebre-1.1', parts: ['c', 'a'] },
        { exerciseId: 'algebre-2.4', parts: [] },
        { exerciseId: 'algebre-1.1', parts: ['b'] },
      ],
    });
    expect(list.items.map((item) => [item.exerciseId, item.parts])).toEqual([
      ['algebre-1.1', ['a', 'c']],
      ['algebre-2.4', []],
    ]);
  });

  it('refuse un exercice inconnu à la création', async () => {
    const response = await app.request(
      '/api/lists',
      json({ name: 'x', items: [{ exerciseId: 'algebre-9.99', parts: [] }] }),
    );
    expect(response.status).toBe(404);
  });

  it('liste les listes avec le nombre d’exercices et de parties', async () => {
    const list = await createList();
    await addItem(list.id, 'algebre-1.1', ['a', 'b']);
    await addItem(list.id, 'algebre-2.4', []);
    await createList({ name: 'Vide' });

    const response = await app.request('/api/lists');
    const body = (await response.json()) as { lists: { name: string; exerciseCount: number; partCount: number }[] };
    expect(body.lists).toHaveLength(2);
    const filled = body.lists.find((item) => item.name === 'Test 3 algèbre')!;
    expect(filled.exerciseCount).toBe(2);
    expect(filled.partCount).toBe(3);
  });

  it('renvoie 404 pour une liste inconnue', async () => {
    expect((await app.request('/api/lists/lst_nope')).status).toBe(404);
    expect((await app.request('/api/lists/lst_nope', { method: 'DELETE' })).status).toBe(404);
  });
});

describe('listes : contenu', () => {
  it('ajoute un exercice avec une seule sous-partie', async () => {
    const list = await createList();
    const updated = await addItem(list.id, 'algebre-1.1', ['b']);
    expect(updated.items).toHaveLength(1);
    expect(updated.items[0]).toMatchObject({ exerciseId: 'algebre-1.1', parts: ['b'], position: 0 });
  });

  it('complète les sous-questions d’un exercice déjà présent au lieu de le doubler', async () => {
    const list = await createList();
    await addItem(list.id, 'algebre-1.1', ['c']);
    const updated = await addItem(list.id, 'algebre-1.1', ['a']);
    expect(updated.items).toHaveLength(1);
    expect(updated.items[0]?.parts).toEqual(['a', 'c']);
  });

  it('refuse un exercice inconnu ou sans sous-question valide', async () => {
    const list = await createList();
    expect((await app.request(`/api/lists/${list.id}/items`, json({ exerciseId: 'algebre-9.99' }))).status).toBe(404);
    expect(
      (await app.request(`/api/lists/${list.id}/items`, json({ exerciseId: 'algebre-1.1', parts: ['z'] }))).status,
    ).toBe(400);
  });

  it('retire un seul exercice sans toucher aux autres', async () => {
    const list = await createList();
    await addItem(list.id, 'algebre-1.1', ['a']);
    const withTwo = await addItem(list.id, 'algebre-1.2', ['a', 'b']);
    const [first, second] = withTwo.items;

    const response = await app.request(`/api/lists/${list.id}/items/${first!.id}`, { method: 'DELETE' });
    expect(response.status).toBe(200);
    const after = (await response.json()) as ExerciseListDetail;
    expect(after.items.map((item) => item.id)).toEqual([second!.id]);
    expect(after.items[0]?.parts).toEqual(['a', 'b']);
  });

  it('retire une seule partie d’un exercice, mais pas la dernière', async () => {
    const list = await createList();
    const withItem = await addItem(list.id, 'algebre-1.1', ['a', 'b', 'c']);
    const itemId = withItem.items[0]!.id;

    const shorter = await app.request(`/api/lists/${list.id}/items/${itemId}`, json({ parts: ['a', 'c'] }, 'PUT'));
    expect(shorter.status).toBe(200);
    expect(((await shorter.json()) as ExerciseListDetail).items[0]?.parts).toEqual(['a', 'c']);

    const empty = await app.request(`/api/lists/${list.id}/items/${itemId}`, json({ parts: [] }, 'PUT'));
    expect(empty.status).toBe(400);
  });

  it('réordonne les éléments, et refuse un ordre qui ne reprend pas tout', async () => {
    const list = await createList();
    await addItem(list.id, 'algebre-1.1', ['a']);
    await addItem(list.id, 'algebre-1.2', ['a']);
    const full = await addItem(list.id, 'algebre-2.4', []);
    const [one, two, three] = full.items.map((item) => item.id) as [number, number, number];

    const reordered = await app.request(`/api/lists/${list.id}`, json({ itemIds: [three, one, two] }, 'PUT'));
    expect(reordered.status).toBe(200);
    expect(((await reordered.json()) as ExerciseListDetail).items.map((item) => item.id)).toEqual([three, one, two]);

    expect((await app.request(`/api/lists/${list.id}`, json({ itemIds: [one, two] }, 'PUT'))).status).toBe(400);
    expect((await app.request(`/api/lists/${list.id}`, json({ itemIds: [one, one, two] }, 'PUT'))).status).toBe(400);
    expect((await app.request(`/api/lists/${list.id}`, json({ itemIds: [one, two, 999] }, 'PUT'))).status).toBe(400);
  });

  it('renomme une liste', async () => {
    const list = await createList();
    const response = await app.request(
      `/api/lists/${list.id}`,
      json({ name: 'Nouveau nom', description: null }, 'PUT'),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as ExerciseListDetail;
    expect(body.name).toBe('Nouveau nom');
    expect(body.description).toBeNull();
  });
});

describe('listes : lancer une session', () => {
  it('retrouve les mêmes exercices dans le même ordre, rattachés à la liste', async () => {
    const list = await createList();
    await addItem(list.id, 'algebre-1.2', ['b']);
    await addItem(list.id, 'algebre-2.4', []);
    await addItem(list.id, 'algebre-1.1', ['a', 'c']);

    const response = await app.request(`/api/lists/${list.id}/sessions`, json({ mode: 'all' }));
    expect(response.status).toBe(201);
    const created = (await response.json()) as { id: string; mode: string; listId: string };
    expect(created.listId).toBe(list.id);
    expect(created.mode).toBe('all');

    const read = await app.request(`/api/sessions/${created.id}`);
    const session = (await read.json()) as {
      listId: string;
      items: { exerciseId: string; parts: string[] }[];
    };
    expect(session.listId).toBe(list.id);
    expect(session.items.map((item) => [item.exerciseId, item.parts])).toEqual([
      ['algebre-1.2', ['b']],
      ['algebre-2.4', []],
      ['algebre-1.1', ['a', 'c']],
    ]);
  });

  it('ignore un exercice disparu du catalogue et refuse une liste devenue inutilisable', async () => {
    const list = await createList();
    await addItem(list.id, 'algebre-1.2', ['a']);
    await addItem(list.id, 'algebre-1.3', ['a']);

    catalog = makeCatalog([exercise('1.3', { parts: [part('a')] })]);
    const partial = await app.request(`/api/lists/${list.id}/sessions`, json({}));
    expect(partial.status).toBe(201);
    const created = (await partial.json()) as { id: string };
    const session = (await (await app.request(`/api/sessions/${created.id}`)).json()) as {
      items: { exerciseId: string }[];
    };
    expect(session.items.map((item) => item.exerciseId)).toEqual(['algebre-1.3']);

    catalog = makeCatalog([]);
    expect((await app.request(`/api/lists/${list.id}/sessions`, json({}))).status).toBe(400);
  });

  it('refuse une liste vide', async () => {
    const list = await createList();
    expect((await app.request(`/api/lists/${list.id}/sessions`, json({ mode: 'step' }))).status).toBe(400);
  });

  it('supprimer une liste garde les sessions déjà lancées', async () => {
    const list = await createList();
    await addItem(list.id, 'algebre-1.1', ['a']);
    const created = (await (await app.request(`/api/lists/${list.id}/sessions`, json({}))).json()) as { id: string };

    expect((await app.request(`/api/lists/${list.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await app.request(`/api/lists/${list.id}`)).status).toBe(404);

    const session = await app.request(`/api/sessions/${created.id}`);
    expect(session.status).toBe(200);
    expect(((await session.json()) as { items: unknown[] }).items).toHaveLength(1);
    const orphans = store.getLists();
    expect(orphans).toHaveLength(0);
  });
});

describe('listes : persistance', () => {
  it('survit à la fermeture de la base', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'matudrill-lists-'));
    try {
      const file = join(dir, 'test.db');
      const first = new Store(file);
      const created = first.createList('Gardée', null, [{ exerciseId: 'algebre-1.1', parts: ['a'] }]);
      first.close();

      const second = new Store(file);
      const read = second.getList(created.id);
      expect(read?.name).toBe('Gardée');
      expect(read?.items[0]?.parts).toEqual(['a']);
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
