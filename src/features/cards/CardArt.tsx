import type { Card } from '../../data/types';
import { Icon } from '../../components/Icon';
import { KIND_ICON, KIND_LABEL, skin } from './meta';

type ArtCard = Pick<Card, 'kind' | 'name' | 'issuer' | 'last4' | 'photo' | 'color'>;

/**
 * Frente de la tarjeta: la foto si hay, o un diseño generado.
 * Nombre y últimos 4 van arriba porque en la pila solo se ve la franja superior.
 */
export function CardArt({ card, className = '' }: { card: ArtCard; className?: string }) {
  const s = skin(card.color);
  const digits = card.kind !== 'cash' && card.last4 ? `•••• ${card.last4}` : '';
  const name = card.name || KIND_LABEL[card.kind];

  if (card.photo) {
    return (
      <div className={`art art--photo ${className}`}>
        <img src={card.photo} alt="" draggable={false} />
        <span className="art__scrim" aria-hidden="true" />
        <span className="art__photo-top">
          <span className="art__pill">{name}</span>
          {digits && <span className="art__pill tnum">{digits}</span>}
        </span>
      </div>
    );
  }

  return (
    <div className={`art ${className}`} style={{ background: s.bg, color: s.fg }}>
      <span className="art__shine" aria-hidden="true" />
      <div className="art__top">
        <span className="art__name">{name}</span>
        {digits && <span className="art__digits tnum">{digits}</span>}
      </div>
      {(card.kind === 'credit' || card.kind === 'debit') && <span className="art__chip" aria-hidden="true" />}
      <div className="art__bottom">
        <span className="art__issuer">{card.issuer}</span>
        <span className="art__kind">
          <Icon name={KIND_ICON[card.kind]} size={15} />
          {KIND_LABEL[card.kind]}
        </span>
      </div>
    </div>
  );
}
