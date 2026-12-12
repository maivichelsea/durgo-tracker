import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { formatInput, parseInput } from '../lib/money';

interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string) => ReactNode;
  className?: string;
}

export function Field({ label, hint, error, children, className = '' }: FieldProps) {
  const id = useId();
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="field__hint">{hint}</p>
      )}
    </div>
  );
}

interface MoneyProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'size'> {
  value: number | null;
  onChange: (v: number | null) => void;
  size?: 'md' | 'lg';
}

/** Campo de pesos: teclado numérico y separadores de miles mientras se escribe. */
export function MoneyInput({ value, onChange, size = 'md', className = '', ...rest }: MoneyProps) {
  return (
    <div className={`money money--${size} ${className}`}>
      <span className="money__sign" aria-hidden="true">
        $
      </span>
      <input
        className="input tnum"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={formatInput(value)}
        onChange={(e) => onChange(parseInput(e.target.value))}
        {...rest}
      />
    </div>
  );
}

