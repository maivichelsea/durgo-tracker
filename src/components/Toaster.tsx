import { createPortal } from 'react-dom';
import { useUI } from '../app/ui';
import { Icon } from './Icon';

/** Avisos breves de confirmación, abajo y discretos. Uno a la vez. */
export function Toaster() {
  const toasts = useUI((s) => s.toasts);
  const dismiss = useUI((s) => s.dismiss);
  return createPortal(
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.tone ?? 'ok'}`}>
          <Icon name={t.tone === 'info' ? 'clock' : 'checkCircle'} size={18} />
          <span className="toast__text">{t.text}</span>
          {t.action && (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>,
    document.body,
  );
}
