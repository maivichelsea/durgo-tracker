import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card } from '../../data/types';
import { CARD_RATIO } from '../../lib/image';
import { CardArt } from './CardArt';
import { KIND_LABEL } from './meta';

interface Props {
  cards: Card[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

/** Cuántas tarjetas se ven en la pila de abajo cuando hay una abierta. */
const PILE_MAX = 4;
const PILE_STEP = 9;
const GAP = 18;

/**
 * Pila tipo billetera: sin selección, las tarjetas se superponen y muestran su franja superior.
 * Al tocar una, sube arriba completa y las demás bajan a una pila pequeña; tocar la pila las vuelve a abrir.
 */
export function CardStack({ cards, selectedId, onSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  const cardH = width / CARD_RATIO;
  // Franja visible de cada tarjeta apilada: lo justo para leer banco y nombre.
  const peek = Math.round(Math.min(72, Math.max(54, cardH * 0.25)));
  const selIndex = cards.findIndex((c) => c.id === selectedId);
  const open = selIndex >= 0;
  const others = cards.length - (open ? 1 : 0);
  const pileShown = Math.min(others, PILE_MAX);

  const height = !width
    ? 0
    : open
      ? cardH + (others ? GAP + (pileShown - 1) * PILE_STEP + 20 : 0)
      : (cards.length - 1) * peek + cardH;

  // Posición de cada tarjeta dentro de la pila de abajo (la abierta no cuenta).
  const pileIndex = cards.map((_, i) => (i < selIndex ? i : i - 1));
  return (
    <div
      ref={ref}
      className={`stack ${open ? 'is-open' : ''}`}
      style={{ height, '--card-h': `${cardH}px` } as CSSProperties}
    >
      {cards.map((card, i) => {
        const isSel = i === selIndex;
        let y: number;
        let scale = 1;
        let z: number;
        let hidden = false;
        if (!open) {
          y = i * peek;
          z = i + 1;
        } else if (isSel) {
          y = 0;
          z = 100;
        } else {
          const k = pileIndex[i];
          const depth = Math.min(k, PILE_MAX - 1);
          // La primera de la pila queda adelante; las demás se asoman por debajo, un poco más pequeñas.
          y = cardH + GAP + depth * PILE_STEP;
          scale = 1 - (pileShown - 1 - depth) * 0.035;
          z = 50 + depth;
          hidden = k >= PILE_MAX;
        }
        const label = `${card.name}${card.last4 && card.kind !== 'cash' ? `, terminada en ${card.last4}` : ''}, ${KIND_LABEL[card.kind]}`;
        return (
          <button
            key={card.id}
            type="button"
            className={`stack__card ${isSel ? 'is-selected' : ''} ${open && !isSel ? 'is-pile' : ''}`}
            style={{
              transform: `translate3d(0, ${y}px, 0) scale(${scale})`,
              zIndex: z,
              opacity: hidden ? 0 : 1,
              pointerEvents: hidden ? 'none' : undefined,
            }}
            aria-label={open && !isSel ? 'Ver todas las tarjetas' : label}
            aria-pressed={isSel}
            tabIndex={open && !isSel && pileIndex[i] > 0 ? -1 : 0}
            onClick={() => onSelect(isSel || (open && !isSel) ? null : card.id)}
          >
            <CardArt card={card} />
          </button>
        );
      })}
    </div>
  );
}
