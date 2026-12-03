import { beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { Store } from '../src/db.js';
import {
  LINK_COOKIE,
  isLinkScopeAllowed,
  readCookie,
  signLink,
  verifyLink,
} from '../src/links.js';
import type { LinkPayload } from '../src/links.js';
import type { Catalog } from '../src/types.js';
import { exercise, makeCatalog, part } from './helpers.js';

const SECRET = 'un-secret-de-test-assez-long';
const NOW = 1_800_000_000;

function payload(overrides: Partial<LinkPayload> = {}): LinkPayload {
  return {
    v: 1,
    mode: 'step',
    items: [{ exerciseId: 'algebre-1.1', parts: ['a', 'b'] }],
    exp: NOW + 3600,
    ...overrides,
  };
}

describe('signature des liens', () => {
  it('accepte un jeton valide et rend son contenu', () => {
    const token = signLink(payload(), SECRET);
    const result = verifyLink(token, SECRET, NOW);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.items).toEqual([{ exerciseId: 'algebre-1.1', parts: ['a', 'b'] }]);
      expect(result.payload.mode).toBe('step');
    }
  });

  it('rejette un jeton modifié d’un seul caractère', () => {
    const token = signLink(payload(), SECRET);
    const flipped = token.slice(0, 5) + (token[5] === 'A' ? 'B' : 'A') + token.slice(6);
    const result = verifyLink(flipped, SECRET, NOW);
    expect(result.ok).toBe(false);
  });

  it('rejette une signature faite avec un autre secret', () => {
    const token = signLink(payload(), 'un-autre-secret-tout-aussi-long');
    expect(verifyLink(token, SECRET, NOW)).toEqual({ ok: false, reason: 'signature' });
  });

  it('rejette un jeton expiré', () => {
    const token = signLink(payload({ exp: NOW - 1 }), SECRET);
    expect(verifyLink(token, SECRET, NOW)).toEqual({ ok: false, reason: 'expired' });
  });

  it('rejette un jeton mal formé', () => {
    for (const token of ['', 'abc', 'a.b.c', '.abc', 'abc.', 'é.é']) {
      expect(verifyLink(token, SECRET, NOW)).toEqual({ ok: false, reason: 'malformed' });
    }
  });

  it('rejette un contenu bien signé mais qui n’a pas la bonne forme', () => {
    const forged = signLink({ v: 2 } as unknown as LinkPayload, SECRET);
    expect(verifyLink(forged, SECRET, NOW)).toEqual({ ok: false, reason: 'malformed' });
  });
});

describe('cookie et portée', () => {
  it('lit un cookie parmi d’autres', () => {
    expect(readCookie(`a=1; ${LINK_COOKIE}=xyz; b=2`, LINK_COOKIE)).toBe('xyz');
    expect(readCookie('a=1', LINK_COOKIE)).toBeNull();
    expect(readCookie(undefined, LINK_COOKIE)).toBeNull();
  });

  it('ouvre l’étude et ferme le reste', () => {
    expect(isLinkScopeAllowed('GET', '/api/catalog')).toBe(true);
    expect(isLinkScopeAllowed('POST', '/api/sessions')).toBe(true);
    expect(isLinkScopeAllowed('POST', '/api/attempts')).toBe(true);
    expect(isLinkScopeAllowed('PUT', '/api/sessions/ses_1/items/algebre-1.1/time')).toBe(true);
    expect(isLinkScopeAllowed('GET', '/assets/index.js')).toBe(true);
    expect(isLinkScopeAllowed('GET', '/session/ses_1')).toBe(true);

    expect(isLinkScopeAllowed('POST', '/api/links')).toBe(false);
    expect(isLinkScopeAllowed('GET', '/api/lists')).toBe(false);
    expect(isLinkScopeAllowed('POST', '/api/exercises/algebre-1.1/verify')).toBe(false);
    expect(isLinkScopeAllowed('PUT', '/api/exercises/algebre-1.1/crops/statement:0')).toBe(false);
    expect(isLinkScopeAllowed('DELETE', '/api/exercises/algebre-1.1/crops/statement:0')).toBe(false);
    expect(isLinkScopeAllowed('GET', '/api/pdf/algebre/pages/3')).toBe(false);
    expect(isLinkScopeAllowed('GET', '/pdf-pages/algebre-3.png')).toBe(false);
    expect(isLinkScopeAllowed('POST', '/anything')).toBe(false);
  });
});

let catalog: Catalog;
let app: ReturnType<typeof createApp>;

function json(body: unknown, method = 'POST', headers: Record<string, string> = {}): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  };
}

beforeEach(() => {
  catalog = makeCatalog([
    exercise('1.1', { parts: [part('a'), part('b'), part('c')] }),
    exercise('2.4', { parts: [] }),
  ]);
  app = createApp({
    getCatalog: () => catalog,
    store: new Store(':memory:'),
    dataDir: '/tmp/matudrill-test',
    appDataDir: '/tmp/matudrill-test/app-data',
    linkSecret: SECRET,
    publicUrl: 'https://exemple.test',
  });
});

async function makeToken(body: unknown): Promise<string> {
  const response = await app.request('/api/links', json(body));
  expect(response.status).toBe(201);
  const { url } = (await response.json()) as { url: string };
  expect(url.startsWith('https://exemple.test/s/')).toBe(true);
  return url.slice('https://exemple.test/s/'.length);
}

describe('POST /api/links', () => {
  it('renvoie une URL et une date d’expiration', async () => {
    const response = await app.request(
      '/api/links',
      json({ items: [{ exerciseId: 'algebre-1.1', parts: ['c', 'a'] }], mode: 'step', ttlDays: 7 }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { url: string; expiresAt: string };
    const days = (Date.parse(body.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);

    const token = body.url.slice(body.url.lastIndexOf('/') + 1);
    const verified = verifyLink(token, SECRET);
    expect(verified.ok && verified.payload.items).toEqual([{ exerciseId: 'algebre-1.1', parts: ['a', 'c'] }]);
  });

  it('ne garde que les parties citées et ignore celles qui n’existent pas', async () => {
    const token = await makeToken({ items: [{ exerciseId: 'algebre-1.1', parts: ['b', 'z'] }] });
    const verified = verifyLink(token, SECRET);
    expect(verified.ok && verified.payload.items).toEqual([{ exerciseId: 'algebre-1.1', parts: ['b'] }]);
    expect(verified.ok && verified.payload.mode).toBe('step');
  });

  it('refuse un identifiant inconnu', async () => {
    const response = await app.request('/api/links', json({ items: [{ exerciseId: 'algebre-9.99', parts: [] }] }));
    expect(response.status).toBe(404);
  });

  it('refuse un exercice à sous-questions sans aucune partie valide', async () => {
    const response = await app.request('/api/links', json({ items: [{ exerciseId: 'algebre-1.1', parts: ['z'] }] }));
    expect(response.status).toBe(400);
  });

  it('refuse une liste vide, un mode et une durée invalides', async () => {
    expect((await app.request('/api/links', json({ items: [] }))).status).toBe(400);
    const items = [{ exerciseId: 'algebre-2.4', parts: [] }];
    expect((await app.request('/api/links', json({ items, mode: 'nope' }))).status).toBe(400);
    expect((await app.request('/api/links', json({ items, ttlDays: 0 }))).status).toBe(400);
    expect((await app.request('/api/links', json({ items, ttlDays: 9999 }))).status).toBe(400);
  });

  it('est désactivé sans secret', async () => {
    const bare = createApp({
      getCatalog: () => catalog,
      store: new Store(':memory:'),
      dataDir: '/tmp/matudrill-test',
      appDataDir: '/tmp/matudrill-test/app-data',
    });
    const response = await bare.request('/api/links', json({ items: [{ exerciseId: 'algebre-2.4', parts: [] }] }));
    expect(response.status).toBe(503);
  });
});

describe('GET /s/:token', () => {
  it('pose le cookie et redirige vers la bibliothèque avec la sélection', async () => {
    const token = await makeToken({ items: [{ exerciseId: 'algebre-1.1', parts: ['a'] }], mode: 'all' });
    const response = await app.request(`/s/${token}`);
    expect(response.status).toBe(302);

    const location = response.headers.get('location') ?? '';
    expect(location.startsWith('/?session=')).toBe(true);
    const seed = JSON.parse(Buffer.from(location.slice('/?session='.length), 'base64url').toString('utf8')) as {
      items: unknown[];
      mode: string;
    };
    expect(seed.mode).toBe('all');
    expect(seed.items).toEqual([{ exerciseId: 'algebre-1.1', parts: ['a'] }]);

    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`${LINK_COOKIE}=${token}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('rejette un jeton modifié sans rien exposer', async () => {
    const token = await makeToken({ items: [{ exerciseId: 'algebre-1.1', parts: ['a'] }] });
    const response = await app.request(`/s/${token.slice(0, -2)}xx`);
    expect(response.status).toBe(400);
    expect(response.headers.get('set-cookie')).toBeNull();
    const text = await response.text();
    expect(text).not.toContain('algebre');
  });

  it('rejette un jeton expiré avec un 410', async () => {
    const token = signLink(payload({ exp: Math.floor(Date.now() / 1000) - 10 }), SECRET);
    const response = await app.request(`/s/${token}`);
    expect(response.status).toBe(410);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('/s/end efface le cookie', async () => {
    const response = await app.request('/s/end');
    expect(response.status).toBe(302);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});

describe('requêtes arrivées avec le seul cookie de lien', () => {
  async function cookieFor(): Promise<string> {
    const token = await makeToken({ items: [{ exerciseId: 'algebre-1.1', parts: ['a'] }] });
    return `${LINK_COOKIE}=${token}`;
  }

  it('laissent passer les routes d’étude', async () => {
    const cookie = await cookieFor();
    const response = await app.request('/api/catalog', { headers: { 'x-link-scope': '1', cookie } });
    expect(response.status).toBe(200);

    const created = await app.request(
      '/api/sessions',
      json({ mode: 'step', items: [{ exerciseId: 'algebre-2.4', parts: [] }] }, 'POST', { 'x-link-scope': '1', cookie }),
    );
    expect(created.status).toBe(201);
  });

  it('refusent les routes d’administration', async () => {
    const cookie = await cookieFor();
    const headers = { 'x-link-scope': '1', cookie };
    expect((await app.request('/api/lists', { headers })).status).toBe(403);
    expect(
      (await app.request('/api/links', json({ items: [{ exerciseId: 'algebre-2.4', parts: [] }] }, 'POST', headers)))
        .status,
    ).toBe(403);
    expect(
      (await app.request('/api/exercises/algebre-1.1/verify', json({ verified: true }, 'POST', headers))).status,
    ).toBe(403);
  });

  it('refusent un cookie absent, falsifié ou expiré, et l’effacent', async () => {
    const forged = `${LINK_COOKIE}=${signLink(payload(), 'autre-secret-suffisamment-long')}`;
    const expired = `${LINK_COOKIE}=${signLink(payload({ exp: Math.floor(Date.now() / 1000) - 5 }), SECRET)}`;
    for (const cookie of ['', forged, expired, `${LINK_COOKIE}=n-importe-quoi`]) {
      const response = await app.request('/api/catalog', { headers: { 'x-link-scope': '1', cookie } });
      expect(response.status).toBe(401);
      expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    }
  });

  it('sans l’en-tête de Caddy, rien ne change', async () => {
    const response = await app.request('/api/lists');
    expect(response.status).toBe(200);
  });
});
