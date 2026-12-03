import type { ReactNode } from 'react';

/** Flusso puro: l'editor non scrive fatti Atlas senza proposta e revisione. */
export const EDITOR_STEPS = [
  { id: 'elemento', label: 'Elemento' },
  { id: 'posizione', label: 'Posizione' },
  { id: 'dati', label: 'Dati' },
  { id: 'evidenze', label: 'Evidenze' },
  { id: 'revisione', label: 'Revisione' },
] as const;
export type EditorStep = typeof EDITOR_STEPS[number]['id'];
export type EditorWizardProps = {
  step: EditorStep;
  onStepChange: (step: EditorStep) => void;
  content: ReactNode;
  isNextEnabled?: boolean;
  canSubmit?: boolean;
  onSubmit?: () => void;
  submitting?: boolean;
};

export function EditorWizard({
  step, onStepChange, content, isNextEnabled = true, canSubmit = false,
  onSubmit, submitting = false,
}: EditorWizardProps) {
  const index = EDITOR_STEPS.findIndex((x) => x.id === step);
  const position = index >= 0 ? index : 0;
  const isLast = position === EDITOR_STEPS.length - 1;
  return (
    <section className="cbv1-wizard" aria-label="Procedura di modifica guidata">
      <ol className="cbv1-wizard__steps" aria-label="Passaggi">
        {EDITOR_STEPS.map((item, i) => (
          <li key={item.id} aria-current={i === position ? 'step' : undefined}>
            <span>{String(i + 1).padStart(2, '0')}</span> {item.label}
          </li>
        ))}
      </ol>
      <div className="cbv1-wizard__body">{content}</div>
      <div className="cbv1-wizard__actions cb-row cb-justify-between cb-gap-3 cb-wrap">
        <button type="button" onClick={() => onStepChange(EDITOR_STEPS[position - 1].id)}
          disabled={position === 0 || submitting}>Indietro</button>
        {!isLast ? (
          <button type="button" onClick={() => onStepChange(EDITOR_STEPS[position + 1].id)}
            disabled={!isNextEnabled || submitting}>Continua</button>
        ) : (
          <button type="button" onClick={onSubmit} disabled={!canSubmit || !onSubmit || submitting}>
            {submitting ? 'Invio…' : 'Proponi modifica'}
          </button>
        )}
      </div>
    </section>
  );
}
