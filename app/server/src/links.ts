import { createHmac, timingSafeEqual } from 'node:crypto';

import type { SessionMode } from './types.js';

/**
 * Liens de session signés : `base64url(payload).base64url(HMAC-SHA256)`.
 * Le jeton ne dépend d'aucune ligne en base : le contenu est dans le lien.
 */

export interface LinkItem {
  exerciseId: string;
  parts: string[];
}

export interface LinkPayload {
  v: 1;
  mode: SessionMode;
  items: LinkItem[];
  /** Expiration, en secondes depuis l'epoch. */
  exp: number;
}

export type LinkVerification =
  | { ok: true; payload: LinkPayload; encodedPayload: string }
  | { ok: false; reason: 'malformed' | 'signature' | 'expired' };

export const DEFAULT_TTL_DAYS = 30;
export const MAX_TTL_DAYS = 365;
export const MIN_SECRET_LENGTH = 16;

/** Nom du cookie posé par `/s/:token` : il porte le jeton lui-même. */
export const LINK_COOKIE = 'matudrill_link';

/** Durée du cookie : une séance d'étude, pas un accès permanent. */
export const LINK_COOKIE_MAX_AGE_S = 12 * 60 * 60;

function encode(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

function sign(encodedPayload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(encodedPayload).digest();
}

function isPayload(value: unknown): value is LinkPayload {
  if (typeof value !== 'object' || value === null) return false;
  const raw = value as Partial<LinkPayload>;
  if (raw.v !== 1) return false;
  if (raw.mode !== 'step' && raw.mode !== 'all') return false;
  if (typeof raw.exp !== 'number' || !Number.isFinite(raw.exp)) return false;
  if (!Array.isArray(raw.items)) return false;
  return raw.items.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as LinkItem).exerciseId === 'string' &&
      Array.isArray((item as LinkItem).parts) &&
      (item as LinkItem).parts.every((part) => typeof part === 'string'),
  );
}

export function signLink(payload: LinkPayload, secret: string): string {
  const encodedPayload = encode(JSON.stringify(payload));
  return `${encodedPayload}.${encode(sign(encodedPayload, secret))}`;
}

export function verifyLink(
  token: string,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): LinkVerification {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1 || token.indexOf('.', dot + 1) !== -1) {
    return { ok: false, reason: 'malformed' };
  }
  const encodedPayload = token.slice(0, dot);
  const encodedSignature = token.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(encodedPayload) || !/^[A-Za-z0-9_-]+$/.test(encodedSignature)) {
    return { ok: false, reason: 'malformed' };
  }

  const expected = sign(encodedPayload, secret);
  const received = Buffer.from(encodedSignature, 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return { ok: false, reason: 'signature' };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (!isPayload(payload)) return { ok: false, reason: 'malformed' };
  if (payload.exp <= nowSeconds) return { ok: false, reason: 'expired' };
  return { ok: true, payload, encodedPayload };
}

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const chunk of header.split(';')) {
    const separator = chunk.indexOf('=');
    if (separator === -1) continue;
    if (chunk.slice(0, separator).trim() === name) return chunk.slice(separator + 1).trim();
  }
  return null;
}

export function linkCookie(value: string, maxAgeSeconds: number, secure: boolean): string {
  const parts = [
    `${LINK_COOKIE}=${value}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearLinkCookie(secure: boolean): string {
  return linkCookie('', 0, secure);
}

/**
 * Routes ouvertes à une requête arrivée avec le seul cookie de lien (sans le
 * basic auth de Caddy) : le front compilé et ce qu'il faut pour étudier.
 * Tout le reste (import, recadrage, création de liens, listes) reste réservé
 * au basic auth.
 */
const SCOPED_API: { method: string; pattern: RegExp }[] = [
  { method: 'GET', pattern: /^\/api\/health$/ },
  { method: 'GET', pattern: /^\/api\/catalog$/ },
  { method: 'GET', pattern: /^\/api\/exercises\/[^/]+$/ },
  { method: 'POST', pattern: /^\/api\/attempts$/ },
  { method: 'POST', pattern: /^\/api\/resolve-numbers$/ },
  { method: 'POST', pattern: /^\/api\/sessions$/ },
  { method: 'GET', pattern: /^\/api\/sessions\/[^/]+$/ },
  { method: 'GET', pattern: /^\/api\/sessions\/[^/]+\/summary$/ },
  { method: 'POST', pattern: /^\/api\/sessions\/[^/]+\/finish$/ },
  { method: 'PUT', pattern: /^\/api\/sessions\/[^/]+\/items\/[^/]+\/time$/ },
];

export function isLinkScopeAllowed(method: string, path: string): boolean {
  if (path.startsWith('/api/')) {
    return SCOPED_API.some((rule) => rule.method === method && rule.pattern.test(path));
  }
  if (path.startsWith('/pdf-pages/')) return false;
  return method === 'GET' || method === 'HEAD';
}
