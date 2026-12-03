import type { CartItem, Exercise, SessionMode } from '../types';

/** Nom du paramètre d'URL posé par `/s/:token` : la sélection à pré-remplir. */
export const SEED_PARAM = 'session';

export interface Seed {
  items: CartItem[];
  mode: SessionMode;
}

export interface AppliedSeed extends Seed {
  /** Exercices du lien absents du catalogue, ou sans aucune sous-question valide. */
  dropped: number;
}

function fromBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Lit la sélection d'un lien ; `null` si le paramètre est absent ou illisible. */
export function decodeSeed(param: string | null): Seed | null {
  if (!param) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(param));
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const { items, mode } = raw as { items?: unknown; mode?: unknown };
  if (mode !== 'step' && mode !== 'all') return null;
  if (!Array.isArray(items)) return null;

  const clean: CartItem[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) return null;
    const { exerciseId, parts } = item as { exerciseId?: unknown; parts?: unknown };
    if (typeof exerciseId !== 'string' || !Array.isArray(parts)) return null;
    if (!parts.every((part) => typeof part === 'string')) return null;
    clean.push({ exerciseId, parts: parts as string[] });
  }
  return { items: clean, mode };
}

/**
 * Confronte la sélection au catalogue : un exercice inconnu est écarté, une
 * sous-question inexistante est ignorée sans bruit (comme le serveur).
 */
export function applySeed(seed: Seed, exercises: Map<string, Exercise>): AppliedSeed {
  const items: CartItem[] = [];
  let dropped = 0;
  for (const item of seed.items) {
    const exercise = exercises.get(item.exerciseId);
    if (!exercise) {
      dropped += 1;
      continue;
    }
    const labels = exercise.parts.map((part) => part.label);
    const parts = labels.filter((label) => item.parts.includes(label));
    if (labels.length > 0 && parts.length === 0) {
      dropped += 1;
      continue;
    }
    items.push({ exerciseId: exercise.id, parts });
  }
  return { items, mode: seed.mode, dropped };
}

export function droppedMessage(dropped: number): string {
  return dropped > 1
    ? `${dropped} exercices du lien n’existent plus dans le catalogue.`
    : '1 exercice du lien n’existe plus dans le catalogue.';
}
