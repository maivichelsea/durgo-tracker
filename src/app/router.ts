import { useSyncExternalStore } from 'react';

/**
 * Rutas con hash (#/tarjetas/abc): funcionan en GitHub Pages sin configurar el servidor.
 * Los hash que no empiezan por "#/" (p. ej. el #access_token del enlace de Supabase) se ignoran.
 */
export type Route =
  | { name: 'home' }
  | { name: 'cards'; id?: string }
  | { name: 'movements'; cardId?: string }
  | { name: 'calendar' }
  | { name: 'insights' }
  | { name: 'categories' };

export function parse(hash: string): Route {
  if (!hash.startsWith('#/')) return { name: 'home' };
  const [path, query = ''] = hash.slice(2).split('?');
  const [a, b] = path.split('/');
  const q = new URLSearchParams(query);
  switch (a) {
    case 'cuentas':
    case 'tarjetas': // enlaces antiguos
      return { name: 'cards', id: b || undefined };
    case 'movimientos':
      return { name: 'movements', cardId: q.get('tarjeta') ?? undefined };
    case 'calendario':
      return { name: 'calendar' };
    case 'analisis':
      return { name: 'insights' };
    case 'categorias':
      return { name: 'categories' };
    default:
      return { name: 'home' };
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'home':
      return '#/';
    case 'cards':
      return r.id ? `#/cuentas/${r.id}` : '#/cuentas';
    case 'movements':
      return r.cardId ? `#/movimientos?tarjeta=${r.cardId}` : '#/movimientos';
    case 'calendar':
      return '#/calendario';
    case 'insights':
      return '#/analisis';
    case 'categories':
      return '#/categorias';
  }
}

export function go(r: Route, replace = false) {
  const h = href(r);
  if (replace) history.replaceState(null, '', h);
  else location.hash = h;
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
}

let cache = { hash: '', route: parse('') };
const read = () => {
  const h = location.hash;
  if (h !== cache.hash) cache = { hash: h, route: parse(h) };
  return cache.route;
};

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('hashchange', cb);
      return () => window.removeEventListener('hashchange', cb);
    },
    read,
    read,
  );
}
