import type { Card, Movement } from '../../data/types';
import { Button } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Amount } from '../../components/Page';
import { shortDate } from '../../lib/dates';
import { currentBalance, minimumPayment, upcomingDues } from '../../lib/finance';
import { useUI } from '../../app/ui';
import { CardSwatch } from '../movements/MovementSheet';
import { DueTag } from './DueTag';

/**
 * Créditos y préstamos sin tarjeta: Addi, Sistecrédito, Brilla, Solventa, créditos rotativos, adelantos de nómina…
 * Van aparte de las tarjetas porque no tienen tarjeta física ni fecha de corte: se pagan por cuotas.
 */
export function LoansSection({
  loans,
  movements,
  selectedId,
  onSelect,
}: {
  loans: Card[];
  movements: Movement[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const openCard = useUI((s) => s.openCard);
  const dues = new Map(upcomingDues(loans, movements).map((d) => [d.cardId, d]));

  return (
    <section className="loans" aria-labelledby="loans-title">
      <div className="loans__head">
        <div>
          <h2 id="loans-title">Créditos</h2>
          <p className="muted small">Addi, Sistecrédito, Brilla, Solventa, rotativos y préstamos.</p>
        </div>
        {loans.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => openCard(null, { loan: true })}>
            <Icon name="plus" size={16} strokeWidth={2.2} />
            Agregar
          </Button>
        )}
      </div>

      {loans.length === 0 ? (
        <button type="button" className="loans__empty" onClick={() => openCard(null, { loan: true })}>
          <Icon name="plus" size={18} />
          <span>
            <b>Agregar un crédito</b>
            <span className="muted small">Lleva lo que debes, la cuota de cada mes y su fecha de pago.</span>
          </span>
        </button>
      ) : (
        <ul className="clist">
          {loans.map((c) => {
            const debt = currentBalance(c, movements);
            const due = dues.get(c.id);
            const min = due ? minimumPayment(c, movements, due) : null;
            const limit = c.credit?.limit ?? 0;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={`citem ${c.id === selectedId ? 'is-on' : ''}`}
                  onClick={() => onSelect(c.id)}
                  aria-current={c.id === selectedId || undefined}
                >
                  <span className="citem__head">
                    <CardSwatch card={c} size="md" />
                    <span className="citem__title">
                      <span className="citem__name">{c.name}</span>
                      <span className="citem__meta">{[c.issuer !== c.name ? c.issuer : '', 'Crédito'].filter(Boolean).join(' · ')}</span>
                    </span>
                  </span>
                  <span className="citem__figures">
                    <span className="fig">
                      <span className="fig__label">Debes</span>
                      <Amount value={debt} className="fig__value" />
                    </span>
                    {min ? (
                      <span className="fig">
                        <span className="fig__label">Cuota del mes</span>
                        <Amount value={min.amount} className="fig__value fig__value--sm" />
                      </span>
                    ) : (
                      limit > 0 && (
                        <span className="fig">
                          <span className="fig__label">Disponible</span>
                          <Amount value={limit - debt} className="fig__value fig__value--sm" />
                        </span>
                      )
                    )}
                  </span>
                  {due && debt > 0 && (
                    <span className="citem__dates">
                      <span>
                        Paga el <b>{shortDate(due.pay)}</b>
                      </span>
                      <DueTag due={due} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
