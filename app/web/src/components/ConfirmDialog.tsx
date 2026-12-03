import { useId, useRef } from 'react';
import type { ReactNode } from 'react';

import { useFocusTrap } from '../hooks/useFocusTrap';
import { cx } from '../lib/cx';
import s from './ConfirmDialog.module.css';
import u from './ui.module.css';

/**
 * Boîte de confirmation modale. Le focus est piégé dedans (sur « Annuler » à
 * l'ouverture, action sûre par défaut) puis rendu à l'élément d'origine.
 * La fermeture par Échap est gérée par la page, qui connaît ses autres calques.
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Annuler',
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const textId = useId();
  useFocusTrap(true, ref);

  return (
    <div className={s.layer}>
      <div className={s.scrim} aria-hidden="true" onClick={onCancel} />
      <div
        ref={ref}
        className={s.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        tabIndex={-1}
      >
        <h2 id={titleId} className={s.title}>
          {title}
        </h2>
        <p id={textId} className={s.text}>
          {children}
        </p>
        <div className={s.actions}>
          <button type="button" className={cx(u.btn, u.secondary)} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className={cx(u.btn, s.danger)} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
