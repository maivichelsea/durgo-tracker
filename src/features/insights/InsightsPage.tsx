import { useMemo, useState, type ReactNode } from 'react';
import { Segmented } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { Amount, EmptyState, PageHead } from '../../components/Page';
import { toISO, today } from '../../lib/dates';
import { balanceAt, currentBalance, firstMonth, monthSummary, shiftMonth, utilTone } from '../../lib/finance';
import { cop } from '../../lib/money';
import { sortedCards, useStore } from '../../store/useStore';
import { CardSwatch } from '../movements/MovementSheet';
import { BarChart, DataTable, HBars, LineChart, type Point } from './charts';
import { useCategoryLookup } from '../../data/useCategories';
import { CategoryBadge } from '../../components/CategoryIcon';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const short = (key: string) => MONTHS[Number(key.slice(5)) - 1];
const long = (key: string) => `${MONTHS_LONG[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;

export function InsightsPage() {
  const rawCards = useStore((s) => s.cards);
  const movements = useStore((s) => s.movements);
  const categoryById = useCategoryLookup();
  const cards = useMemo(() => sortedCards(rawCards), [rawCards]);
  const [span, setSpan] = useState<'6' | '12'>('6');

  const current = today().slice(0, 7);
  const keys = useMemo(() => {
    const start = shiftMonth(current, -(Number(span) - 1));
    const first = firstMonth(cards, movements);
    const from = first > start ? first : start;
    const out: string[] = [];
    for (let k = from; k <= current; k = shiftMonth(k, 1)) out.push(k);
    return out;
  }, [current, span, cards, movements]);

  const summaries = useMemo(() => keys.map((k) => monthSummary(cards, movements, k)), [keys, cards, movements]);
  const credit = cards.filter((c) => c.kind === 'credit' && c.credit);

  const purchases: Point[] = summaries.map((s) => ({
    key: s.key,
    label: short(s.key),
    long: long(s.key),
    value: Math.max(0, s.netPurchases),
    note: s.key === current ? 'mes en curso' : undefined,
  }));

  // Deuda al cierre de cada mes, con las tarjetas que ya estaban registradas ese mes.
  // Solo desde el primer mes con alguna tarjeta de crédito registrada: antes, Durgo no conoce esa deuda.
  const debt: Point[] = keys.filter((k) => credit.some((c) => c.createdAt.slice(0, 7) <= k)).map((k) => {
    const [y, m] = k.split('-').map(Number);
    const end = toISO(new Date(y, m, 0));
    const at = end < today() ? end : today();
    const value = credit.filter((c) => c.createdAt.slice(0, 7) <= k).reduce((s, c) => s + Math.max(0, balanceAt(c, movements, at)), 0);
    return { key: k, label: short(k), long: long(k), value, note: k === current ? 'a hoy' : undefined };
  });

  const totalPurchases = summaries.reduce((s, x) => s + x.netPurchases, 0);
  const totalPayments = summaries.reduce((s, x) => s + x.payments, 0);
  const closed = summaries.filter((s) => s.key !== current);
  const average = closed.length ? closed.reduce((s, x) => s + x.netPurchases, 0) / closed.length : null;

  const byCard = cards
    .map((c) => ({ card: c, value: summaries.reduce((s, x) => s + (x.byCard[c.id] ?? 0), 0) }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);

  // Por categoría en el periodo: compras netas (las devoluciones restan) e ingresos a cuentas.
  const first = keys[0] ?? current;
  const kindOf = new Map(cards.map((c) => [c.id, c.kind]));
  const spendCat = new Map<string, number>();
  const incomeCat = new Map<string, number>();
  for (const m of movements) {
    if (m.date.slice(0, 7) < first || m.date.slice(0, 7) > current || !kindOf.has(m.cardId)) continue;
    const key = m.category ?? 'none';
    if (m.kind === 'expense') spendCat.set(key, (spendCat.get(key) ?? 0) + m.amount);
    else if (m.kind === 'refund') spendCat.set(key, (spendCat.get(key) ?? 0) - m.amount);
    else if (m.kind === 'income' && kindOf.get(m.cardId) !== 'credit') incomeCat.set(key, (incomeCat.get(key) ?? 0) + m.amount);
  }
  const catRows = (map: Map<string, number>) => {
    const total = [...map.values()].reduce((s, v) => s + Math.max(0, v), 0);
    return [...map.entries()]
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id, value]) => {
        const cat = categoryById(id);
        return {
          key: id,
          label: cat ? (
            <>
              <CategoryBadge category={cat} size={22} /> {cat.label}
            </>
          ) : (
            <>
              <span className="cat-icon cat-icon--none" style={{ width: 22, height: 22 }} aria-hidden="true" /> Sin categoría
            </>
          ),
          value,
          sub: total > 0 ? `${Math.round((value / total) * 100)} % del total` : undefined,
        };
      });
  };
  const spendRows = catRows(spendCat);
  const incomeRows = catRows(incomeCat);

  const limit = credit.reduce((s, c) => s + c.credit!.limit, 0);
  const debtNow = credit.reduce((s, c) => s + currentBalance(c, movements), 0);
  const usedPct = limit > 0 ? (debtNow / limit) * 100 : 0;

  const periodLabel = keys.length === 1 ? 'este mes' : `los últimos ${keys.length} meses`;

  if (!movements.length) {
    return (
      <div className="page page--narrow">
        <PageHead title="Análisis" />
        <EmptyState icon={<Icon name="chart" size={28} strokeWidth={1.5} />} title="Aún no hay datos para analizar">
          Cuando registres compras y pagos, aquí verás cómo evolucionan tus gastos y tu deuda mes a mes.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead
        title="Análisis"
        subtitle={`Datos de ${periodLabel}.`}
        actions={
          <Segmented
            size="sm"
            label="Periodo"
            options={[
              { value: '6', label: '6 meses' },
              { value: '12', label: '12 meses' },
            ]}
            value={span}
            onChange={setSpan}
          />
        }
      />

      <div className="tiles">
        <div className="tile">
          <span className="tile__label">Gastos del periodo</span>
          <Amount value={totalPurchases} className="tile__value" />
          <span className="tile__note">
            {average !== null ? (
              <>
                Promedio por mes cerrado: <Amount value={average} />
              </>
            ) : (
              'Lo que compraste, no lo que debes.'
            )}
          </span>
        </div>
        <div className="tile">
          <span className="tile__label">Pagos a tarjetas</span>
          <Amount value={totalPayments} className="tile__value" />
          <span className="tile__note">Bajan la deuda; no son gasto.</span>
        </div>
        {credit.length > 0 && (
          <div className="tile">
            <span className="tile__label">Uso del cupo hoy</span>
            <span className="tile__value tnum">{Math.round(usedPct)} %</span>
            <span className="tile__note">
              <Amount value={debtNow} /> de <Amount value={limit} />
            </span>
          </div>
        )}
      </div>

      <div className="charts">
        <ChartCard
          title="Compras por mes"
          caption="Compras menos devoluciones, de todas tus tarjetas y cuentas. No incluye pagos de tarjeta."
          table={<DataTable data={purchases} valueLabel="Gastos netos" />}
        >
          <BarChart data={purchases} name="Compras por mes" />
        </ChartCard>

        {credit.length > 0 && (
          <ChartCard
            title="Deuda al cierre de cada mes"
            caption="Suma de lo que debías en tus tarjetas de crédito el último día de cada mes (el mes en curso, a hoy)."
            table={<DataTable data={debt} valueLabel="Deuda" />}
          >
            {debt.length > 1 ? (
              <LineChart data={debt} name="Deuda al cierre de cada mes" />
            ) : (
              <p className="muted small">
                Hoy debes <Amount value={debt[0]?.value ?? 0} />. La evolución aparece cuando Durgo lleve más de un mes con tus tarjetas.
              </p>
            )}
          </ChartCard>
        )}

        <section className="chart-card">
          <div className="chart-card__head">
            <h2>Gastos por categoría</h2>
          </div>
          <p className="chart-card__caption">En {periodLabel}. Compras menos devoluciones.</p>
          {spendRows.length ? <HBars rows={spendRows} /> : <p className="muted small">Sin compras en este periodo.</p>}
        </section>

        {incomeRows.length > 0 && (
          <section className="chart-card">
            <div className="chart-card__head">
              <h2>Ingresos por categoría</h2>
            </div>
            <p className="chart-card__caption">En {periodLabel}. Lo que entró a tus cuentas, billeteras y efectivo.</p>
            <HBars rows={incomeRows} />
          </section>
        )}

        <section className="chart-card">
          <div className="chart-card__head">
            <h2>Gastos por cuenta</h2>
          </div>
          <p className="chart-card__caption">En {periodLabel}. Muestra dónde se concentran tus compras.</p>
          {byCard.length ? (
            <HBars
              rows={byCard.map((x) => ({
                key: x.card.id,
                label: (
                  <>
                    <CardSwatch card={x.card} /> {x.card.name}
                  </>
                ),
                value: x.value,
                sub: totalPurchases > 0 ? `${Math.round((x.value / totalPurchases) * 100)} % del total` : undefined,
              }))}
            />
          ) : (
            <p className="muted small">Sin compras en este periodo.</p>
          )}
        </section>

        {credit.length > 0 && (
          <section className="chart-card">
            <div className="chart-card__head">
              <h2>Uso del cupo por tarjeta</h2>
            </div>
            <p className="chart-card__caption">Deuda actual sobre el cupo total de cada tarjeta.</p>
            <HBars
              format={(n) => `${Math.round(n)} %`}
              max={100}
              rows={credit.map((c) => {
                const d = currentBalance(c, movements);
                const pct = c.credit!.limit > 0 ? Math.max(0, (d / c.credit!.limit) * 100) : 0;
                return {
                  key: c.id,
                  label: (
                    <>
                      <CardSwatch card={c} /> {c.name}
                    </>
                  ),
                  value: pct,
                  sub: `Debes ${cop(d)} de ${cop(c.credit!.limit)}`,
                  tone: utilTone(pct) === 'ok' ? '' : `is-${utilTone(pct)}`,
                };
              })}
            />
          </section>
        )}
      </div>
    </div>
  );
}

function ChartCard({ title, caption, table, children }: { title: string; caption: string; table: ReactNode; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="chart-card">
      <div className="chart-card__head">
        <h2>{title}</h2>
        <button type="button" className="link-btn" onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
          {asTable ? 'Ver gráfica' : 'Ver tabla'}
        </button>
      </div>
      <p className="chart-card__caption">{caption}</p>
      {asTable ? table : children}
    </section>
  );
}
