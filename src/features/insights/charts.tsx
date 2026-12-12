import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cop, copShort } from '../../lib/money';

/** Ancho disponible del contenedor (las gráficas se dibujan a su tamaño real, sin deformar el texto). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    setW(Math.floor(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export interface Point {
  key: string;
  label: string;
  /** Etiqueta larga para el tooltip y la tabla. */
  long: string;
  value: number;
  note?: string;
}

const H = 190;
const PAD = { top: 12, right: 8, bottom: 26, left: 52 };

/** Escala "bonita": 0 hasta un máximo redondo, con 3 divisiones. */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  const n = Math.ceil(v / step);
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 3 ? 3 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 6 ? 6 : n <= 8 ? 8 : 10;
  return nice * step;
}

function Grid({ w, max }: { w: number; max: number }) {
  const ticks = [0, max / 2, max];
  const ih = H - PAD.top - PAD.bottom;
  return (
    <g className="viz__grid">
      {ticks.map((t) => {
        const y = PAD.top + ih - (t / max) * ih;
        return (
          <g key={t}>
            <line x1={PAD.left} x2={w - PAD.right} y1={y} y2={y} />
            <text x={PAD.left - 8} y={y} dy="0.32em" textAnchor="end" className="amt">
              {copShort(t)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function Tooltip({ x, w, children }: { x: number; w: number; children: ReactNode }) {
  // Se mantiene dentro de la gráfica.
  const left = Math.min(Math.max(x, 70), w - 70);
  return (
    <div className="viz__tip" style={{ left }} role="status">
      {children}
    </div>
  );
}

/** Columnas de una sola serie (magnitud por mes). */
export function BarChart({ data, name }: { data: Point[]; name: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const iw = Math.max(0, w - PAD.left - PAD.right);
  const ih = H - PAD.top - PAD.bottom;
  const band = data.length ? iw / data.length : 0;
  const bw = Math.min(24, band * 0.6);
  const y = (v: number) => PAD.top + ih - (Math.max(0, v) / max) * ih;
  const every = band < 34 ? 2 : 1;

  return (
    <div className="viz" ref={ref} onMouseLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={`${name}: ${data.map((d) => `${d.long} ${cop(d.value)}`).join('; ')}`}>
          <Grid w={w} max={max} />
          {data.map((d, i) => {
            const cx = PAD.left + band * i + band / 2;
            const top = y(d.value);
            const h = PAD.top + ih - top;
            const r = Math.min(4, h);
            const x0 = cx - bw / 2;
            const base = PAD.top + ih;
            return (
              <g key={d.key}>
                {h > 0 && (
                  <path
                    className={`viz__bar ${hover === i ? 'is-hover' : ''} ${d.note ? 'is-partial' : ''}`}
                    d={`M${x0},${base}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + bw - r}Q${x0 + bw},${top} ${x0 + bw},${top + r}V${base}Z`}
                  />
                )}
                {i % every === (data.length - 1) % every && (
                  <text x={cx} y={H - 8} textAnchor="middle" className="viz__x">
                    {d.label}
                  </text>
                )}
                <rect
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={ih}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${d.long}: ${cop(d.value)}`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  onClick={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && data[hover] && (
        <Tooltip x={PAD.left + band * hover + band / 2} w={w}>
          <b>{data[hover].long}</b>
          <span className="amt tnum">{cop(data[hover].value)}</span>
          {data[hover].note && <span className="muted">{data[hover].note}</span>}
        </Tooltip>
      )}
    </div>
  );
}

/** Línea de una sola serie con área suave y guía vertical al pasar el cursor. */
export function LineChart({ data, name }: { data: Point[]; name: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const iw = Math.max(0, w - PAD.left - PAD.right);
  const ih = H - PAD.top - PAD.bottom;
  const step = data.length > 1 ? iw / (data.length - 1) : 0;
  const x = (i: number) => PAD.left + (data.length > 1 ? step * i : iw / 2);
  const y = (v: number) => PAD.top + ih - (Math.max(0, v) / max) * ih;
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.value)}`).join('');
  const area = data.length ? `${line}L${x(data.length - 1)},${PAD.top + ih}L${x(0)},${PAD.top + ih}Z` : '';
  const every = step < 34 ? 2 : 1;
  const last = data.length - 1;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = step ? Math.round((px - PAD.left) / step) : 0;
    setHover(Math.max(0, Math.min(last, i)));
  }

  return (
    <div className="viz" ref={ref}>
      {w > 0 && (
        <svg
          width={w}
          height={H}
          role="img"
          aria-label={`${name}: ${data.map((d) => `${d.long} ${cop(d.value)}`).join('; ')}`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') setHover((h) => Math.min(last, (h ?? -1) + 1));
            if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? last + 1) - 1));
          }}
          onBlur={() => setHover(null)}
        >
          <Grid w={w} max={max} />
          <path className="viz__area" d={area} />
          <path className="viz__line" d={line} />
          {hover !== null && <line className="viz__cross" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + ih} />}
          {data.map((d, i) => (
            <g key={d.key}>
              {(i === last || i === hover) && <circle className="viz__dot" cx={x(i)} cy={y(d.value)} r={4.5} />}
              {i % every === last % every && (
                <text x={x(i)} y={H - 8} textAnchor={i === 0 && data.length > 1 ? 'start' : i === last && data.length > 1 ? 'end' : 'middle'} className="viz__x">
                  {d.label}
                </text>
              )}
            </g>
          ))}
        </svg>
      )}
      {hover !== null && data[hover] && (
        <Tooltip x={x(hover)} w={w}>
          <b>{data[hover].long}</b>
          <span className="amt tnum">{cop(data[hover].value)}</span>
          {data[hover].note && <span className="muted">{data[hover].note}</span>}
        </Tooltip>
      )}
    </div>
  );
}

/** Barras horizontales con nombre y valor escritos: no dependen del color ni del cursor. */
export function HBars({
  rows,
  format = cop,
  max: fixedMax,
}: {
  rows: { key: string; label: ReactNode; value: number; sub?: string; tone?: string }[];
  format?: (n: number) => string;
  /** Escala fija (p. ej. 100 para porcentajes); si no, la barra más larga llena el ancho. */
  max?: number;
}) {
  const max = fixedMax ?? (Math.max(...rows.map((r) => r.value), 0) || 1);
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.key} className="hbar">
          <span className="hbar__label">{r.label}</span>
          <span className="hbar__value amt tnum">{format(r.value)}</span>
          <span className={`hbar__track ${r.tone ?? ''}`} aria-hidden="true">
            <i style={{ width: `${Math.max(0, Math.min(100, (r.value / max) * 100))}%` }} />
          </span>
          {r.sub && <span className="hbar__sub">{r.sub}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Tabla equivalente a una gráfica (accesible y útil para revisar cifras exactas). */
export function DataTable({ data, valueLabel }: { data: Point[]; valueLabel: string }) {
  return (
    <table className="vtable">
      <thead>
        <tr>
          <th scope="col">Mes</th>
          <th scope="col">{valueLabel}</th>
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.key}>
            <th scope="row">
              {d.long}
              {d.note ? ` (${d.note})` : ''}
            </th>
            <td className="amt tnum">{cop(d.value)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
