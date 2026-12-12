import { useSyncExternalStore } from 'react';

/** Tema elegido: seguir al sistema, claro u oscuro. Se recuerda en este dispositivo. */
export type Theme = 'system' | 'light' | 'dark';

const KEY = 'durgo:theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

export function getTheme(): Theme {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

/** Pinta el tema en <html> y en la barra del navegador del teléfono. */
export function applyTheme(theme = getTheme()) {
  const dark = theme === 'dark' || (theme === 'system' && media().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#191919' : '#ffffff');
}

export function setTheme(theme: Theme) {
  if (theme === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  applyTheme(theme);
  listeners.forEach((l) => l());
}

/** Escucha los cambios del sistema mientras se siga al sistema. */
export function watchSystemTheme() {
  media().addEventListener('change', () => getTheme() === 'system' && applyTheme());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getTheme,
    getTheme,
  );
}

export const THEME_LABEL: Record<Theme, string> = { system: 'Según el sistema', light: 'Claro', dark: 'Oscuro' };
