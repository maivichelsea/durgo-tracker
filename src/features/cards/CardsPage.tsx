import { useMemo, useState } from 'react';
import { Button, Segmented } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { PageHead } from '../../components/Page';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { realCards, useStore } from '../../store/useStore';
import { isLoan } from '../../lib/finance';
import { LoansSection } from './LoansSection';
import { go } from '../../app/router';
import { useUI } from '../../app/ui';
import { CardArt } from './CardArt';
import { CardDetail } from './CardDetail';
import { CardList } from './CardList';
import { CardStack } from './CardStack';

type View = 'stack' | 'list';
const VIEW_KEY = 'durgo:cards-view';

export function CardsPage({ selectedId }: { selectedId?: string }) {
  const rawCards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const openCard = useUI((s) => s.openCard);
  const all = useMemo(() => realCards(rawCards), [rawCards]);
  // Las tarjetas y cuentas van en la pila; los créditos sin tarjeta, en su propia sección.
  const cards = useMemo(() => all.filter((c) => !isLoan(c)), [all]);
  const loans = useMemo(() => all.filter(isLoan), [all]);
  // Lista y detalle lado a lado solo si caben bien junto a la barra lateral.
  const wide = useMediaQuery('(min-width: 1180px)');
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'stack'));
  const setView = (v: View) => {
    setViewState(v);
    localStorage.setItem(VIEW_KEY, v);
  };

  // Si la tarjeta abierta ya no existe (se borró), se vuelve a la lista.
  const selected = all.find((c) => c.id === selectedId) ?? null;
  const selectedLoan = !!selected && isLoan(selected);
  const select = (id: string | null) => {
    go(id ? { name: 'cards', id } : { name: 'cards' });
    if (!wide) window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const head = (
    <PageHead
      title="Cuentas"
      subtitle={`${all.length} ${all.length === 1 ? 'cuenta' : 'cuentas'}: tarjetas, cuentas de banco, billeteras y créditos`}
      actions={
        <>
          <Segmented
            size="sm"
            label="Vista"
            options={[
              { value: 'stack', label: <Icon name="layers" size={16} /> },
              { value: 'list', label: <Icon name="rows" size={16} /> },
            ]}
            value={view}
            onChange={setView}
          />
          <Button size="sm" variant="secondary" onClick={() => openCard()}>
            <Icon name="plus" size={16} strokeWidth={2.2} />
            Agregar
          </Button>
        </>
      }
    />
  );

  const browser =
    view === 'stack' ? (
      <>
        <div className="stack-wrap">
          <CardStack cards={cards} selectedId={selectedLoan ? null : (selected?.id ?? null)} onSelect={select} />
        </div>
        {!selected && <p className="stack-hint muted">Toca una cuenta para ver su detalle y movimientos.</p>}
        <LoansSection loans={loans} movements={movements} selectedId={selected?.id ?? null} onSelect={select} />
      </>
    ) : (
      <>
        <CardList cards={cards} movements={movements} selectedId={selected?.id ?? null} onSelect={select} />
        <LoansSection loans={loans} movements={movements} selectedId={selected?.id ?? null} onSelect={select} />
      </>
    );

  // Teléfono: con una tarjeta abierta, la sección muestra solo esa tarjeta.
  if (!wide) {
    return (
      <div className="page page--narrow">
        {selected ? (
          <>
            {selectedLoan ? null : view === 'stack' ? (
              <div className="stack-wrap">
                <CardStack cards={cards} selectedId={selected.id} onSelect={select} />
              </div>
            ) : (
              <CardArt card={selected} className="solo-art" />
            )}
            <CardDetail key={selected.id} card={selected} onBack={() => select(null)} />
          </>
        ) : (
          <>
            {head}
            {browser}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="layout">
        <div className="layout__left">
          {head}
          {browser}
        </div>
        <div className="layout__right">
          {selected ? (
            <CardDetail key={selected.id} card={selected} />
          ) : (
            <div className="placeholder">
              <Icon name="card" size={30} strokeWidth={1.5} />
              <p>Elige una cuenta para ver su detalle y todos sus movimientos.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
