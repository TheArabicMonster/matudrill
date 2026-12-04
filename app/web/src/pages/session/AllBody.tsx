import { Eye, EyeOff, Info } from 'lucide-react';

import { EditableCrop } from '../../components/EditableCrop';
import { StatusPill } from '../../components/ui';
import u from '../../components/ui.module.css';
import { cx } from '../../lib/cx';
import { answerSlot, questionSlot, solutionSlot, statementSlot } from '../../lib/slots';
import type { ResultValue } from '../../types';
import { EvalButtons } from './EvalButtons';
import { answerPage } from './StepBody';
import { allRevealed as isAllRevealed, keyOf, revealableLabels, type SessionView } from './view';
import s from './SessionPage.module.css';

/** Bouton Révéler / Cacher d'une réponse : le libellé dit l'action, pas l'état. */
function RevealToggle({
  revealed,
  name,
  onReveal,
  onHide,
}: {
  revealed: boolean;
  name: string;
  onReveal: () => void;
  onHide: () => void;
}) {
  return (
    <button
      type="button"
      className={cx(u.btn, u.secondary)}
      onClick={revealed ? onHide : onReveal}
      aria-label={`${revealed ? 'Cacher' : 'Révéler'} ${name}`}
    >
      {revealed ? (
        <EyeOff size={16} strokeWidth={2} aria-hidden="true" />
      ) : (
        <Eye size={16} strokeWidth={2} aria-hidden="true" />
      )}
      {revealed ? 'Cacher' : 'Révéler'}
    </button>
  );
}

export function AllBody({ view }: { view: SessionView }) {
  const { exercise, subject, parts, results, revealed, editing, saving } = view;
  const hasRevealable = revealableLabels(exercise, parts).length > 0;
  const allRevealed = isAllRevealed(exercise, parts, revealed);
  const single = parts.length === 0;
  const globalRevealed = revealed[keyOf(exercise.id, null)] === true;
  const shown = parts.flatMap((label) => {
    const part = exercise.parts.find((item) => item.label === label);
    return part ? [part] : [];
  });

  return (
    <>
      <div className={s.allHead}>
        <h2 className={s.allTitle}>Exercice</h2>
        {hasRevealable ? (
          <button
            type="button"
            className={cx(u.btn, u.secondary)}
            onClick={allRevealed ? view.hideAll : view.revealAll}
            aria-pressed={allRevealed}
          >
            {allRevealed ? (
              <EyeOff size={16} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Eye size={16} strokeWidth={2} aria-hidden="true" />
            )}
            {single
              ? allRevealed
                ? 'Cacher la solution'
                : 'Révéler la solution'
              : allRevealed
                ? 'Tout cacher'
                : 'Tout révéler'}
          </button>
        ) : null}
      </div>

      {/* L'énoncé et toutes les questions d'un seul tenant, comme sur la page du polycopié. */}
      <div className={s.sheet}>
        {exercise.statement.map((crop, index) => (
          <EditableCrop
            key={crop.src}
            exerciseId={exercise.id}
            slot={statementSlot(index)}
            subject={subject}
            crop={crop}
            alt={`Exercice ${exercise.number}, énoncé${exercise.statement.length > 1 ? ` (partie ${index + 1})` : ''}`}
            title={`Énoncé de l’exercice ${exercise.number}`}
            page={crop.page ?? exercise.pages[0] ?? 1}
            eager
          />
        ))}
        {shown.map((part) => (
          <div key={part.label} className={s.sheetPart}>
            <h3 className="visually-hidden">Sous-question {part.label}</h3>
            <EditableCrop
              exerciseId={exercise.id}
              slot={questionSlot(part.label)}
              subject={subject}
              crop={part.question}
              alt={`Sous-question ${part.label})`}
              title={`Sous-question ${part.label})`}
              page={part.question.page ?? exercise.pages[0] ?? 1}
              eager
            />
          </div>
        ))}
      </div>

      {exercise.solution?.finalOnly ? (
        <p className={s.note}>
          <Info size={18} strokeWidth={2} aria-hidden="true" />
          Le polycopié donne seulement le résultat final.
        </p>
      ) : null}

      {single ? (
        <section className={s.answers} aria-label="Solution et auto-évaluation de l’exercice">
          {exercise.solution && exercise.solution.crops.length > 0 ? (
            <div className={s.answerRow}>
              <div className={s.answerHead}>
                <span className={s.answerLabel}>Solution</span>
                {!globalRevealed ? <span className={s.hiddenText}>masquée</span> : null}
                <RevealToggle
                  revealed={globalRevealed}
                  name="la solution"
                  onReveal={() => view.reveal(null)}
                  onHide={() => view.hide(null)}
                />
              </div>
              {globalRevealed ? (
                <div className={s.solutionCrops}>
                  {exercise.solution.crops.map((crop, index) => (
                    <EditableCrop
                      key={crop.src}
                      exerciseId={exercise.id}
                      slot={solutionSlot(index)}
                      subject={subject}
                      crop={crop}
                      alt={`Solution de l’exercice ${exercise.number}`}
                      title={`Solution de l’exercice ${exercise.number}`}
                      page={crop.page ?? exercise.solution?.pages[0] ?? 1}
                    />
                  ))}
                  {exercise.solution.pages[0] !== undefined ? (
                    <p className={s.answerCaption}>
                      Solution {exercise.number} · p. {exercise.solution.pages[0]}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <p className={s.partNoAnswer}>
              {exercise.solution?.finalOnly
                ? 'Le polycopié donne seulement le résultat final — auto-évalue avec ta démarche.'
                : 'Pas de solution fournie pour cet exercice — auto-évalue avec ta démarche.'}
            </p>
          )}
          {!hasRevealable || globalRevealed || results[keyOf(exercise.id, null)] !== undefined ? (
            <EvalRow view={view} label={null} />
          ) : null}
        </section>
      ) : (
        <section className={s.answers} aria-label="Réponses et auto-évaluation">
          {shown.map((part) => {
            const label = part.label;
            const key = keyOf(exercise.id, label);
            const isRevealed = revealed[key] === true;
            const hasAnswer = Boolean(part.answer);
            return (
              <div key={label} className={s.answerRow} onFocus={() => view.setActivePart(label)}>
                <div className={s.answerHead}>
                  <span className={s.answerLabel}>Réponse {label})</span>
                  {hasAnswer && !isRevealed ? <span className={s.hiddenText}>masquée</span> : null}
                  {hasAnswer ? (
                    <RevealToggle
                      revealed={isRevealed}
                      name={`la réponse ${label}`}
                      onReveal={() => view.reveal(label)}
                      onHide={() => view.hide(label)}
                    />
                  ) : null}
                </div>

                {hasAnswer && isRevealed && part.answer ? (
                  <div className={s.solutionCrops}>
                    <EditableCrop
                      exerciseId={exercise.id}
                      slot={answerSlot(label)}
                      subject={subject}
                      crop={part.answer}
                      alt={`Réponse ${label})`}
                      title={`Réponse ${label})`}
                      page={part.answer.page ?? answerPage(exercise, part)}
                    />
                    {part.answer.page !== undefined ? (
                      <p className={s.answerCaption}>p. {part.answer.page}</p>
                    ) : null}
                  </div>
                ) : null}

                {!hasAnswer ? (
                  <div className={s.solutionCrops}>
                    <p className={s.partNoAnswer}>Pas de réponse fournie — auto-évalue avec ta démarche.</p>
                    <EditableCrop
                      exerciseId={exercise.id}
                      slot={answerSlot(label)}
                      subject={subject}
                      crop={null}
                      alt={`Réponse ${label})`}
                      title={`Réponse ${label})`}
                      page={answerPage(exercise, part)}
                    />
                  </div>
                ) : null}

                {!hasAnswer || isRevealed || results[key] !== undefined ? <EvalRow view={view} label={label} /> : null}
              </div>
            );
          })}
        </section>
      )}

      {editing && saving ? <span className="visually-hidden">Enregistrement…</span> : null}
      {view.attemptError ? (
        <p className={s.attemptError} role="alert">
          {view.attemptError}
          <button type="button" className={s.change} onClick={view.retry}>
            Réessayer
          </button>
        </p>
      ) : null}
    </>
  );
}

function EvalRow({ view, label }: { view: SessionView; label: string | null }) {
  const key = keyOf(view.exercise.id, label);
  const result = view.results[key] ?? null;
  const editing = view.editing[key] === true;

  return (
    <div className={s.evalInline} onFocus={() => view.setActivePart(label)}>
      {result !== null && !editing ? (
        <>
          <StatusPill status={result} />
          <span className={s.resultText}>Choisi par toi. Tu peux le changer.</span>
          <button type="button" className={s.change} onClick={() => view.setEditing(label, true)}>
            Changer
          </button>
        </>
      ) : (
        <>
          <span className={s.evalLabel}>Comment as-tu fait ?</span>
          <EvalButtons
            value={result}
            onPick={(value: ResultValue) => view.evaluate(label, value)}
            label={label ? `Auto-évaluation de la sous-question ${label}` : 'Auto-évaluation de l’exercice'}
            disabled={view.saving}
            compact
          />
        </>
      )}
    </div>
  );
}
