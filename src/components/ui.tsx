import {
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
  type AnchorHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'md' | 'sm';

const btnClass = (variant: Variant, size: Size, block?: boolean, extra = '') =>
  ['btn', `btn--${variant}`, size === 'sm' && 'btn--sm', block && 'btn--block', extra].filter(Boolean).join(' ');

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  block?: boolean;
}

export function Button({ variant = 'primary', size = 'md', block, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={btnClass(variant, size, block, className)} {...rest} />;
}



export function ButtonAnchor({
  variant = 'primary',
  size = 'md',
  block,
  className,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size; block?: boolean }) {
  return <a className={btnClass(variant, size, block, className)} {...rest} />;
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
  variant?: 'plain' | 'outline' | 'solid';
}

/** Botón de solo ícono: siempre con aria-label. */
export function IconButton({ label, children, variant = 'plain', className = '', type = 'button', ...rest }: IconButtonProps) {
  return (
    <button type={type} aria-label={label} title={label} className={`icon-btn icon-btn--${variant} ${className}`} {...rest}>
      {children}
    </button>
  );
}

// ───────────── Selector segmentado ─────────────

interface SegmentedProps<T extends string> {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: 'md' | 'sm';
  className?: string;
}

export function Segmented<T extends string>({ options, value, onChange, label, size = 'md', className = '' }: SegmentedProps<T>) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      className={`seg seg--${size} ${className}`}
      role="radiogroup"
      aria-label={label}
      style={{ '--seg-n': options.length, '--seg-i': index } as React.CSSProperties}
    >
      <span className="seg__thumb" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={`seg__opt ${o.value === value ? 'is-active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ───────────── Etiquetas ─────────────

export type Tone = 'neutral' | 'ok' | 'danger' | 'warn' | 'dark' | 'accent' | 'orange';

export function Tag({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`tag tag--${tone} ${className}`}>{children}</span>;
}

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export function Chip({ selected, className = '', children, type = 'button', ...rest }: ChipProps) {
  return (
    <button type={type} aria-pressed={selected} className={`chip ${selected ? 'is-selected' : ''} ${className}`} {...rest}>
      {selected && <Icon name="check" size={14} strokeWidth={2.2} />}
      {children}
    </button>
  );
}

// ───────────── Modal y hoja inferior ─────────────

/** Hojas abiertas, de abajo arriba: solo la de encima responde a Escape y Tab (permite abrir una sobre otra). */
const overlayStack: object[] = [];

function useOverlay(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const token = {};
    overlayStack.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== token) return;
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab' && ref.current) {
        const focusables = ref.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => {
      const target = ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? ref.current;
      target?.focus();
    });
    return () => {
      document.removeEventListener('keydown', onKey);
      overlayStack.splice(overlayStack.indexOf(token), 1);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);
  return ref;
}

interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg' | 'full';
  className?: string;
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', className = '' }: OverlayProps) {
  const ref = useOverlay(open, onClose);
  const id = useId();
  if (!open) return null;
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className={`modal modal--${size} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <header className="modal__head">
          <div>
            <h2 id={id} className="modal__title">
              {title}
            </h2>
            {subtitle && <p className="modal__subtitle">{subtitle}</p>}
          </div>
          <IconButton label="Cerrar" onClick={onClose}>
            <Icon name="x" />
          </IconButton>
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function BottomSheet({ open, onClose, title, subtitle, children, footer, className = '' }: OverlayProps) {
  const ref = useOverlay(open, onClose);
  const id = useId();
  if (!open) return null;
  return createPortal(
    <div className="overlay overlay--sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`sheet ${className}`} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <div className="sheet__grip" aria-hidden="true" />
        <header className="sheet__head">
          <div>
            <h2 id={id} className="sheet__title">
              {title}
            </h2>
            {subtitle && <p className="sheet__subtitle">{subtitle}</p>}
          </div>
          <IconButton label="Cerrar" onClick={onClose}>
            <Icon name="x" />
          </IconButton>
        </header>
        <div className="sheet__body">{children}</div>
        {footer && <footer className="sheet__foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
