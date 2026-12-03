import { ArrowDown, ArrowUp, ChevronLeft, ListChecks, Pencil, Play, Trash2, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { api } from '../../api';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState, ErrorState, Segmented, SkeletonList, SubjectTag } from '../../components/ui';
import u from '../../components/ui.module.css';
import { useAsync, useDocumentTitle } from '../../hooks/useAsync';
import { cx } from '../../lib/cx';
import { formatPages, formatShortDate } from '../../lib/format';
import type { Catalog, ExerciseListDetail, ExerciseListSummary, SessionMode } from '../../types';
import s from './ListsPage.module.css';

const MODE_OPTIONS: { value: SessionMode; label: string }[] = [
  { value: 'step', label: 'Pas à pas' },
  { value: 'all', label: 'Tout afficher' },
];

function counts(list: { exerciseCount: number; partCount: number }): string {
  const { exerciseCount: e, partCount: p } = list;
  return `${e} ${e > 1 ? 'exercices' : 'exercice'} · ${p} ${p > 1 ? 'parties' : 'partie'}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'L’action a échoué. Réessaie.';
}

export function ListsPage() {
  useDocumentTitle('Listes');
  const state = useAsync(() => api.lists(), []);
  const navigate = useNavigate();
  const nameId = useId();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy || name.trim().length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const list = await api.createList({ name });
      navigate(`/listes/${list.id}`);
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  return (
    <main id="contenu" className={s.page}>
      <h1 className={s.heading}>Listes</h1>
      <p className={s.lead}>
        Des listes d’exercices à rejouer : un test, un thème, une révision. Ajoute-en depuis la bibliothèque.
      </p>

      <form className={s.create} onSubmit={(event) => void create(event)}>
        <label className="visually-hidden" htmlFor={nameId}>
          Nom de la nouvelle liste
        </label>
        <input
          id={nameId}
          className={u.input}
          placeholder="Nom de la nouvelle liste"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className={cx(u.btn, u.primary)} disabled={busy || name.trim().length === 0}>
          Créer
        </button>
      </form>
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}

      {state.status === 'loading' ? <SkeletonList rows={4} /> : null}
      {state.status === 'error' ? <ErrorState message={state.error} onRetry={state.reload} /> : null}
      {state.status === 'ready' && state.data.lists.length === 0 ? (
        <EmptyState icon={ListChecks} title="Aucune liste pour l’instant">
          <p>Crée une liste ci-dessus, ou enregistre la session de la bibliothèque comme liste.</p>
        </EmptyState>
      ) : null}
      {state.status === 'ready' && state.data.lists.length > 0 ? (
        <ul className={s.lists} role="list">
          {state.data.lists.map((list: ExerciseListSummary) => (
            <li key={list.id}>
              <Link to={`/listes/${list.id}`} className={s.listRow}>
                <span className={s.listName}>{list.name}</span>
                <span className={s.listMeta}>{counts(list)}</span>
                <span className={s.listDate}>{formatShortDate(list.updatedAt) ?? ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}

export function ListDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const loaded = useAsync(() => api.list(id), [id]);
  const catalogState = useAsync<Catalog>(() => api.catalog(), []);
  const [list, setList] = useState<ExerciseListDetail | null>(null);
  const [mode, setMode] = useState<SessionMode>('step');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nameId = useId();

  useDocumentTitle(list?.name ?? 'Liste');

  useEffect(() => {
    if (loaded.status === 'ready') setList(loaded.data);
  }, [loaded.status, loaded.data]);

  async function run(action: () => Promise<ExerciseListDetail>) {
    setError(null);
    try {
      setList(await action());
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  async function start() {
    if (!list || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await api.startListSession(list.id, mode);
      navigate(`/session/${session.id}`);
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  async function remove() {
    if (!list) return;
    try {
      await api.deleteList(list.id);
      navigate('/listes');
    } catch (failure) {
      setConfirmDelete(false);
      setError(errorText(failure));
    }
  }

  function move(index: number, delta: number) {
    if (!list) return;
    const ids = list.items.map((item) => item.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void run(() => api.updateList(list.id, { itemIds: ids }));
  }

  if (loaded.status === 'error') {
    return (
      <main id="contenu" className={s.page}>
        <ErrorState message={loaded.error} onRetry={loaded.reload} />
      </main>
    );
  }
  if (!list || catalogState.status === 'loading') {
    return (
      <main id="contenu" className={s.page}>
        <SkeletonList rows={5} />
      </main>
    );
  }

  const catalog = catalogState.status === 'ready' ? catalogState.data : null;
  const byId = new Map((catalog?.exercises ?? []).map((exercise) => [exercise.id, exercise]));
  const usable = list.items.filter((item) => byId.has(item.exerciseId)).length;

  return (
    <main id="contenu" className={s.page}>
      <Link to="/listes" className={s.back}>
        <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
        Toutes les listes
      </Link>

      <header className={s.detailHead}>
        {renaming ? (
          <form
            className={s.rename}
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => api.updateList(list.id, { name: draftName })).then(() => setRenaming(false));
            }}
          >
            <label className="visually-hidden" htmlFor={nameId}>
              Nom de la liste
            </label>
            <input
              id={nameId}
              className={u.input}
              value={draftName}
              maxLength={120}
              autoFocus
              onChange={(event) => setDraftName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setRenaming(false);
              }}
            />
            <button type="submit" className={cx(u.btn, u.primary)} disabled={draftName.trim().length === 0}>
              Renommer
            </button>
            <button type="button" className={cx(u.btn, u.secondary)} onClick={() => setRenaming(false)}>
              Annuler
            </button>
          </form>
        ) : (
          <div className={s.titleRow}>
            <h1 className={s.heading}>{list.name}</h1>
            <button
              type="button"
              className={cx(u.btn, u.ghost, u.iconOnly)}
              aria-label="Renommer la liste"
              onClick={() => {
                setDraftName(list.name);
                setRenaming(true);
              }}
            >
              <Pencil size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        )}
        <p className={s.lead}>{counts(list)}</p>
      </header>

      <div className={s.launch}>
        <Segmented label="Mode de session" options={MODE_OPTIONS} value={mode} onChange={setMode} />
        <button type="button" className={cx(u.btn, u.primary)} onClick={() => void start()} disabled={busy || usable === 0}>
          <Play size={18} strokeWidth={2} aria-hidden="true" />
          {busy ? 'Ouverture…' : 'Lancer la session'}
        </button>
        <button type="button" className={cx(u.btn, u.ghost)} onClick={() => setConfirmDelete(true)}>
          <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
          Supprimer la liste
        </button>
      </div>

      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}

      {list.items.length === 0 ? (
        <EmptyState icon={ListChecks} title="Cette liste est vide">
          <p>
            Ouvre un exercice dans la <Link to="/">bibliothèque</Link> et choisis « Ajouter à une liste ».
          </p>
        </EmptyState>
      ) : (
        <ol className={s.items}>
          {list.items.map((item, index) => {
            const exercise = byId.get(item.exerciseId);
            const labels = exercise?.parts.map((part) => part.label) ?? [];
            return (
              <li key={item.id} className={s.item}>
                <div className={s.itemTop}>
                  <span className={s.itemNumber}>{exercise ? `Exercice ${exercise.number}` : item.exerciseId}</span>
                  {exercise?.title ? <span className={s.itemTitle}>{exercise.title}</span> : null}
                  {exercise ? (
                    <>
                      <SubjectTag
                        subjectId={exercise.subject}
                        name={catalog?.subjects.find((subject) => subject.id === exercise.subject)?.name ?? exercise.subject}
                      />
                      <span className={s.itemPage}>{formatPages(exercise.pages)}</span>
                    </>
                  ) : (
                    <span className={s.missing}>n’existe plus dans le catalogue</span>
                  )}
                  <span className={s.itemTools}>
                    <button
                      type="button"
                      className={cx(u.btn, u.ghost, u.iconOnly)}
                      aria-label={`Monter l’exercice ${exercise?.number ?? item.exerciseId}`}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={cx(u.btn, u.ghost, u.iconOnly)}
                      aria-label={`Descendre l’exercice ${exercise?.number ?? item.exerciseId}`}
                      disabled={index === list.items.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={cx(u.btn, u.ghost, u.iconOnly)}
                      aria-label={`Retirer l’exercice ${exercise?.number ?? item.exerciseId} de la liste`}
                      onClick={() => void run(() => api.removeListItem(list.id, item.id))}
                    >
                      <X size={16} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </span>
                </div>
                {exercise && labels.length > 0 ? (
                  <div className={s.parts} role="group" aria-label={`Sous-questions de l’exercice ${exercise.number}`}>
                    {labels.map((label) => (
                      <button
                        key={label}
                        type="button"
                        className={s.part}
                        aria-pressed={item.parts.includes(label)}
                        aria-label={`Sous-question ${label} de l’exercice ${exercise.number}`}
                        onClick={() => {
                          const next = item.parts.includes(label)
                            ? item.parts.filter((part) => part !== label)
                            : [...item.parts, label];
                          void run(() => api.setListItemParts(list.id, item.id, next));
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : exercise ? (
                  <p className={s.global}>Auto-évaluation globale</p>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {confirmDelete ? (
        <ConfirmDialog
          title="Supprimer cette liste ?"
          confirmLabel="Supprimer la liste"
          onConfirm={() => void remove()}
          onCancel={() => setConfirmDelete(false)}
        >
          La liste « {list.name} » sera supprimée. Les exercices et les sessions déjà lancées ne sont pas touchés.
        </ConfirmDialog>
      ) : null}
    </main>
  );
}
