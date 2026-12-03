import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { api } from '../api';
import { useAsync } from '../hooks/useAsync';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { cx } from '../lib/cx';
import type { CartItem, ExerciseListDetail } from '../types';
import s from './ListDialog.module.css';
import u from './ui.module.css';

const NEW_LIST = '__new__';

type Props = {
  onClose: () => void;
  /** Texte à annoncer une fois l'action faite. */
  onDone: (message: string) => void;
} & (
  | { kind: 'save'; items: CartItem[] }
  | { kind: 'add'; exerciseId: string; exerciseNumber: string; parts: string[] }
  | { kind: 'load'; hasCart: boolean; onLoad: (list: ExerciseListDetail) => void }
);

function countLabel(exercises: number, parts: number): string {
  return `${exercises} ${exercises > 1 ? 'exercices' : 'exercice'} · ${parts} ${parts > 1 ? 'parties' : 'partie'}`;
}

/**
 * Trois usages d'une même boîte : enregistrer le panier comme liste, ajouter un
 * exercice à une liste (existante ou créée à la volée), charger une liste dans
 * le panier. Le focus est piégé dedans ; Échap ne ferme que cette boîte.
 */
export function ListDialog(props: Props) {
  const { kind, onClose, onDone } = props;
  const ref = useRef<HTMLFormElement>(null);
  const titleId = useId();
  const nameId = useId();
  useFocusTrap(true, ref);

  const lists = useAsync(() => api.lists(), []);
  const [choice, setChoice] = useState<string>(kind === 'add' ? NEW_LIST : '');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const existing = lists.status === 'ready' ? lists.data.lists : [];
  const creating = kind === 'save' || (kind === 'add' && choice === NEW_LIST);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (props.kind === 'save') {
        const list = await api.createList({ name, items: props.items });
        onDone(`Liste « ${list.name} » enregistrée (${countLabel(list.exerciseCount, list.partCount)}).`);
      } else if (props.kind === 'add') {
        if (choice === NEW_LIST) {
          const list = await api.createList({
            name,
            items: [{ exerciseId: props.exerciseId, parts: props.parts }],
          });
          onDone(`Exercice ${props.exerciseNumber} ajouté à la nouvelle liste « ${list.name} ».`);
        } else {
          const list = await api.addListItem(choice, { exerciseId: props.exerciseId, parts: props.parts });
          onDone(`Exercice ${props.exerciseNumber} ajouté à la liste « ${list.name} ».`);
        }
      } else {
        const list = await api.list(choice);
        props.onLoad(list);
        onDone(`Liste « ${list.name} » chargée dans la session.`);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'L’action a échoué. Réessaie.');
      setBusy(false);
    }
  }

  const title =
    kind === 'save'
      ? 'Enregistrer comme liste'
      : kind === 'add'
        ? 'Ajouter à une liste'
        : 'Charger une liste';
  const confirmLabel = kind === 'save' ? 'Enregistrer' : kind === 'add' ? 'Ajouter' : 'Charger';
  const canSubmit = !busy && (creating ? name.trim().length > 0 : choice !== '');

  return (
    <div className={s.layer}>
      <div className={s.scrim} aria-hidden="true" onClick={onClose} />
      <form
        ref={ref}
        className={s.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onSubmit={(event) => void submit(event)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
      >
        <h2 id={titleId} className={s.title}>
          {title}
        </h2>

        {kind === 'load' && props.hasCart ? (
          <p className={s.hint}>La liste remplace les exercices de la session en cours.</p>
        ) : null}

        {kind !== 'save' ? (
          lists.status === 'loading' ? (
            <p className={s.hint}>Chargement des listes…</p>
          ) : lists.status === 'error' ? (
            <p className={s.error} role="alert">
              {lists.error}
            </p>
          ) : (
            <fieldset className={s.choices}>
              <legend className="visually-hidden">Listes</legend>
              {existing.length === 0 && kind === 'load' ? (
                <p className={s.hint}>Aucune liste pour l’instant. Enregistre d’abord une sélection comme liste.</p>
              ) : null}
              {existing.map((list) => (
                <label key={list.id} className={s.choice}>
                  <input
                    type="radio"
                    name="liste"
                    value={list.id}
                    checked={choice === list.id}
                    onChange={() => setChoice(list.id)}
                  />
                  <span className={s.choiceName}>{list.name}</span>
                  <span className={s.choiceMeta}>{countLabel(list.exerciseCount, list.partCount)}</span>
                </label>
              ))}
              {kind === 'add' ? (
                <label className={s.choice}>
                  <input
                    type="radio"
                    name="liste"
                    value={NEW_LIST}
                    checked={choice === NEW_LIST}
                    onChange={() => setChoice(NEW_LIST)}
                  />
                  <span className={s.choiceName}>Nouvelle liste…</span>
                </label>
              ) : null}
            </fieldset>
          )
        ) : null}

        {creating ? (
          <div>
            <label className={s.label} htmlFor={nameId}>
              Nom de la liste
            </label>
            <input
              id={nameId}
              className={cx(u.input)}
              value={name}
              maxLength={120}
              placeholder="Test 3 algèbre"
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
          </div>
        ) : null}

        {error ? (
          <p className={s.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={s.actions}>
          <button type="button" className={cx(u.btn, u.secondary)} onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className={cx(u.btn, u.primary)} disabled={!canSubmit}>
            {busy ? 'Un instant…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
