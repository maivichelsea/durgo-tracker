import {
  si1password,
  siAppletv,
  siApplemusic,
  siAudible,
  siBitwarden,
  siClaude,
  siCrunchyroll,
  siCursor,
  siDeezer,
  siDiscord,
  siDropbox,
  siDuolingo,
  siExpressvpn,
  siFigma,
  siGithub,
  siGooglegemini,
  siGrammarly,
  siHbomax,
  siHeadspace,
  siIcloud,
  siMubi,
  siNetflix,
  siNordvpn,
  siNotion,
  siParamountplus,
  siPatreon,
  siPerplexity,
  siPlaystation,
  siSpotify,
  siSteam,
  siStrava,
  siTidal,
  siTinder,
  siTwitch,
  siUber,
  siYoutube,
  siYoutubemusic,
  siZoom,
} from 'simple-icons';
import type { Movement } from './types';

/**
 * Servicios de suscripción conocidos. Con logo oficial cuando simple-icons (licencia CC0) lo incluye;
 * si no, una insignia con la inicial en el color de la marca.
 */
export interface Service {
  id: string;
  name: string;
  /** Palabras que lo identifican en la descripción (sin tildes, en minúscula). La primera que coincida gana. */
  keywords: string[];
  logo?: { path: string; hex: string };
  badge?: { text: string; bg: string; fg?: string };
  /** Se ofrece como atajo en el formulario. */
  popular?: boolean;
}

const logo = (i: { path: string; hex: string }) => ({ path: i.path, hex: `#${i.hex}` });

export const SERVICES: Service[] = [
  { id: 'netflix', name: 'Netflix', keywords: ['netflix'], logo: logo(siNetflix), popular: true },
  { id: 'spotify', name: 'Spotify', keywords: ['spotify'], logo: logo(siSpotify), popular: true },
  { id: 'youtube-music', name: 'YouTube Music', keywords: ['youtube music', 'yt music'], logo: logo(siYoutubemusic) },
  { id: 'youtube', name: 'YouTube Premium', keywords: ['youtube'], logo: logo(siYoutube), popular: true },
  { id: 'disney', name: 'Disney+', keywords: ['disney'], badge: { text: 'D+', bg: '#0e2d8c' }, popular: true },
  { id: 'max', name: 'Max', keywords: ['hbo', 'max'], logo: logo(siHbomax), popular: true },
  { id: 'rappi', name: 'Rappi Prime', keywords: ['rappi'], badge: { text: 'R', bg: '#ff441f' }, popular: true },
  { id: 'prime', name: 'Prime Video', keywords: ['prime video', 'amazon prime', 'prime'], badge: { text: 'P', bg: '#1a98ff' }, popular: true },
  { id: 'apple-music', name: 'Apple Music', keywords: ['apple music'], logo: logo(siApplemusic) },
  { id: 'apple-tv', name: 'Apple TV+', keywords: ['apple tv'], logo: logo(siAppletv) },
  { id: 'icloud', name: 'iCloud+', keywords: ['icloud', 'apple one'], logo: logo(siIcloud), popular: true },
  { id: 'google-one', name: 'Google One', keywords: ['google one', 'google drive'], badge: { text: '1', bg: '#4285f4' } },
  { id: 'gemini', name: 'Gemini', keywords: ['gemini'], logo: logo(siGooglegemini) },
  { id: 'chatgpt', name: 'ChatGPT', keywords: ['chatgpt', 'chat gpt', 'openai'], badge: { text: 'G', bg: '#10a37f' }, popular: true },
  { id: 'claude', name: 'Claude', keywords: ['claude', 'anthropic'], logo: logo(siClaude) },
  { id: 'perplexity', name: 'Perplexity', keywords: ['perplexity'], logo: logo(siPerplexity) },
  { id: 'cursor', name: 'Cursor', keywords: ['cursor'], logo: logo(siCursor) },
  { id: 'github', name: 'GitHub', keywords: ['github', 'copilot'], logo: logo(siGithub) },
  { id: 'crunchyroll', name: 'Crunchyroll', keywords: ['crunchyroll'], logo: logo(siCrunchyroll) },
  { id: 'paramount', name: 'Paramount+', keywords: ['paramount'], logo: logo(siParamountplus) },
  { id: 'vix', name: 'ViX', keywords: ['vix'], badge: { text: 'V', bg: '#ff5a00' } },
  { id: 'mubi', name: 'MUBI', keywords: ['mubi'], logo: logo(siMubi) },
  { id: 'twitch', name: 'Twitch', keywords: ['twitch'], logo: logo(siTwitch) },
  { id: 'deezer', name: 'Deezer', keywords: ['deezer'], logo: logo(siDeezer) },
  { id: 'tidal', name: 'TIDAL', keywords: ['tidal'], logo: logo(siTidal) },
  { id: 'audible', name: 'Audible', keywords: ['audible'], logo: logo(siAudible) },
  { id: 'playstation', name: 'PlayStation Plus', keywords: ['playstation', 'ps plus', 'psn'], logo: logo(siPlaystation) },
  { id: 'xbox', name: 'Xbox Game Pass', keywords: ['xbox', 'game pass', 'gamepass'], badge: { text: 'X', bg: '#107c10' } },
  { id: 'nintendo', name: 'Nintendo Switch Online', keywords: ['nintendo'], badge: { text: 'N', bg: '#e60012' } },
  { id: 'steam', name: 'Steam', keywords: ['steam'], logo: logo(siSteam) },
  { id: 'discord', name: 'Discord Nitro', keywords: ['discord', 'nitro'], logo: logo(siDiscord) },
  { id: 'microsoft', name: 'Microsoft 365', keywords: ['microsoft', 'office 365', 'm365'], badge: { text: 'M', bg: '#d83b01' } },
  { id: 'adobe', name: 'Adobe', keywords: ['adobe', 'photoshop', 'lightroom'], badge: { text: 'A', bg: '#fa0f00' } },
  { id: 'canva', name: 'Canva', keywords: ['canva'], badge: { text: 'C', bg: '#00c4cc' } },
  { id: 'figma', name: 'Figma', keywords: ['figma'], logo: logo(siFigma) },
  { id: 'notion', name: 'Notion', keywords: ['notion'], logo: logo(siNotion) },
  { id: 'dropbox', name: 'Dropbox', keywords: ['dropbox'], logo: logo(siDropbox) },
  { id: 'zoom', name: 'Zoom', keywords: ['zoom'], logo: logo(siZoom) },
  { id: 'grammarly', name: 'Grammarly', keywords: ['grammarly'], logo: logo(siGrammarly) },
  { id: 'duolingo', name: 'Duolingo', keywords: ['duolingo'], logo: logo(siDuolingo) },
  { id: 'linkedin', name: 'LinkedIn Premium', keywords: ['linkedin'], badge: { text: 'in', bg: '#0a66c2' } },
  { id: 'uber', name: 'Uber One', keywords: ['uber'], logo: logo(siUber) },
  { id: 'smartfit', name: 'Smart Fit', keywords: ['smart fit', 'smartfit'], badge: { text: 'SF', bg: '#ffc20e', fg: '#1f1f1f' } },
  { id: 'bodytech', name: 'Bodytech', keywords: ['bodytech'], badge: { text: 'B', bg: '#e30613' } },
  { id: 'strava', name: 'Strava', keywords: ['strava'], logo: logo(siStrava) },
  { id: 'headspace', name: 'Headspace', keywords: ['headspace'], logo: logo(siHeadspace) },
  { id: 'tinder', name: 'Tinder', keywords: ['tinder'], logo: logo(siTinder) },
  { id: 'patreon', name: 'Patreon', keywords: ['patreon'], logo: logo(siPatreon) },
  { id: 'nordvpn', name: 'NordVPN', keywords: ['nordvpn', 'nord vpn'], logo: logo(siNordvpn) },
  { id: 'expressvpn', name: 'ExpressVPN', keywords: ['expressvpn', 'express vpn'], logo: logo(siExpressvpn) },
  { id: '1password', name: '1Password', keywords: ['1password'], logo: logo(si1password) },
  { id: 'bitwarden', name: 'Bitwarden', keywords: ['bitwarden'], logo: logo(siBitwarden) },
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Palabras completas: "max" no debe coincidir con "máximo".
const MATCHERS = SERVICES.flatMap((s) => s.keywords.map((k) => ({ s, re: new RegExp(`(^|[^a-z0-9])${escape(k)}($|[^a-z0-9])`) })));

/** Servicio conocido mencionado en la descripción, si hay. */
export function detectService(description: string): Service | null {
  const d = norm(description);
  if (!d.trim()) return null;
  return MATCHERS.find((m) => m.re.test(d))?.s ?? null;
}

export const POPULAR_SERVICES = SERVICES.filter((s) => s.popular);

/**
 * Servicio a mostrar para un movimiento: solo en suscripciones o en gastos sin categoría,
 * para no poner el logo de Uber en una compra de "Uber Eats" categorizada como comida, por ejemplo.
 */
export function serviceFor(m: Pick<Movement, 'kind' | 'category' | 'description'>): Service | null {
  if (m.kind !== 'expense' && m.kind !== 'refund') return null;
  if (m.category && m.category !== 'subscriptions') return null;
  return detectService(m.description);
}

