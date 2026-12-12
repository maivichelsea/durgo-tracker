import { useMemo, useState } from 'react';
import { Button, Segmented } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { PageHead, Section } from '../../components/Page';
import { CategoryBadge } from '../../components/CategoryIcon';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, toCategory } from '../../data/categories';
import { useStore } from '../../store/useStore';
import { useUI } from '../../app/ui';

/** Categorías: las propias se crean, editan y eliminan; las base solo se consultan. */
export function CategoriesPage() {
  const custom = useStore((s) => s.categories);
  const movements = useStore((s) => s.movements);
  const openCategory = useUI((s) => s.openCategory);
  const [kind, setKind] = useState<'expense' | 'income'>('expense');

  const uses = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of movements) if (m.category) map.set(m.category, (map.get(m.category) ?? 0) + 1);
    return map;
  }, [movements]);

  const own = custom.filter((c) => c.kind === kind).sort((a, b) => a.label.localeCompare(b.label, 'es'));
  const base = kind === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const count = (id: string) => {
    const n = uses.get(id) ?? 0;
    return n ? `${n} movimiento${n === 1 ? '' : 's'}` : 'Sin movimientos';
  };

  return (
    <div className="page">
      <PageHead
        title="Categorías"
        subtitle="Crea las tuyas para ordenar tus gastos e ingresos a tu manera."
        actions={
          <Button onClick={() => openCategory({ kind })}>
            <Icon name="plus" size={16} />
            Nueva categoría
          </Button>
        }
      />

      <Segmented
        label="Tipo"
        className="seg--block cats-page__seg"
        options={[
          { value: 'expense', label: 'Gastos' },
          { value: 'income', label: 'Ingresos' },
        ]}
        value={kind}
        onChange={setKind}
      />

      <Section title="Tus categorías">
        {own.length === 0 ? (
          <button type="button" className="cat-empty" onClick={() => openCategory({ kind })}>
            <span className="cat-icon cat-icon--more" style={{ width: 36, height: 36 }} aria-hidden="true">
              <Icon name="plus" size={16} />
            </span>
            <span>
              <b>Crea tu primera categoría de {kind === 'expense' ? 'gasto' : 'ingreso'}</b>
              <span className="muted small">Por ejemplo: {kind === 'expense' ? 'Gimnasio, Colegio, Moto' : 'Arriendo, Propinas, Cashback'}.</span>
            </span>
          </button>
        ) : (
          <ul className="rows">
            {own.map((c) => (
              <li key={c.id}>
                <button type="button" className="row" onClick={() => openCategory({ category: c })} aria-label={`${c.label}. Editar`}>
                  <span className="row__icon row__icon--custom" aria-hidden="true">
                    <CategoryBadge category={toCategory(c)} size={36} />
                  </span>
                  <span className="row__text">
                    <span className="row__title">{c.label}</span>
                    <span className="row__sub">{count(c.id)}</span>
                  </span>
                  <Icon name="pencil" size={16} style={{ color: "var(--text-3)", flex: "none" }} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Incluidas">
        <ul className="rows">
          {base.map((c) => (
            <li key={c.id}>
              <div className="row row--static">
                <span className="row__icon row__icon--custom" aria-hidden="true">
                  <CategoryBadge category={c} size={36} />
                </span>
                <span className="row__text">
                  <span className="row__title">{c.label}</span>
                  <span className="row__sub">{[c.hint, count(c.id)].filter(Boolean).join(' · ')}</span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
