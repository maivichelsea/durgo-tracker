import type { Movement } from '../data/types';
import { type Category } from '../data/categories';
import { useCategoryLookup } from '../data/useCategories';
import { serviceFor, type Service } from '../data/services';
import { Icon } from './Icon';

/** Logo de un servicio (o su insignia), dentro de un círculo claro. */
export function ServiceLogo({ service, size = 36 }: { service: Service; size?: number }) {
  const inner = Math.round(size * 0.5);
  if (service.logo) {
    // Logos negros u oscuros toman el color del texto para verse en cualquier fondo.
    const dark = ['#000000', '#181717', '#191919'].includes(service.logo.hex.toLowerCase());
    return (
      <span className="cat-icon cat-icon--brand" style={{ width: size, height: size }} aria-hidden="true">
        <svg width={inner} height={inner} viewBox="0 0 24 24" fill={dark ? 'currentColor' : service.logo.hex}>
          <path d={service.logo.path} />
        </svg>
      </span>
    );
  }
  const b = service.badge!;
  return (
    <span
      className="cat-icon cat-icon--badge"
      style={{ width: size, height: size, background: b.bg, color: b.fg ?? '#fff', fontSize: Math.round(size * (b.text.length > 1 ? 0.34 : 0.42)) }}
      aria-hidden="true"
    >
      {b.text}
    </span>
  );
}

export function CategoryBadge({ category, size = 36 }: { category: Category; size?: number }) {
  if (category.service) return <ServiceLogo service={category.service} size={size} />;
  return (
    <span
      className="cat-icon"
      style={{ width: size, height: size, background: `var(--c${category.tone}-bg)`, color: `var(--c${category.tone}-fg)` }}
      aria-hidden="true"
    >
      <Icon name={category.icon} size={Math.round(size * 0.47)} />
    </span>
  );
}

/** Ícono de un movimiento: logo del servicio, si no la categoría; null si no tiene ninguno. */
export function MovementIcon({ m, size = 36 }: { m: Pick<Movement, 'kind' | 'category' | 'description'>; size?: number }) {
  const lookup = useCategoryLookup();
  const service = serviceFor(m);
  if (service) return <ServiceLogo service={service} size={size} />;
  const cat = lookup(m.category);
  if (cat) return <CategoryBadge category={cat} size={size} />;
  return null;
}
