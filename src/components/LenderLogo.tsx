import type { Lender } from '../data/lenders';
import { Icon } from './Icon';

/** Insignia redonda de una entidad de crédito (inicial con su color, o un ícono). */
export function LenderLogo({ lender, size = 32 }: { lender: Lender; size?: number }) {
  if (lender.badge) {
    const b = lender.badge;
    return (
      <span
        className="cat-icon cat-icon--badge"
        style={{ width: size, height: size, background: b.bg, color: b.fg ?? '#fff', fontSize: Math.round(size * 0.46) }}
        aria-hidden="true"
      >
        {b.text}
      </span>
    );
  }
  return (
    <span className="cat-icon lender-icon" style={{ width: size, height: size }} aria-hidden="true">
      <Icon name={lender.icon ?? 'cash'} size={Math.round(size * 0.5)} />
    </span>
  );
}
