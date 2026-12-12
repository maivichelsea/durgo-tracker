import { createClient } from '@supabase/supabase-js';

/**
 * Proyecto de Supabase de Durgo. La clave publicable está hecha para ir dentro de la app:
 * no da acceso a nada por sí sola; las reglas (RLS) de supabase/schema.sql limitan cada fila a su dueño.
 * Nunca pongas aquí la clave secreta (service_role).
 */
const SUPABASE_URL = 'https://gqfszzjiljhvhvvppvax.supabase.co';
const SUPABASE_KEY = 'sb_publishable_CaqlkzBufv_W-34jhOwxdA_N6xp27eG';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // Implícito: el enlace del correo funciona aunque se abra en otro navegador del dispositivo
    // (con PKCE solo sirve en el mismo navegador que lo pidió). Las plantillas de correo
    // no se pueden editar sin SMTP propio, así que el correo trae enlace y no código.
    flowType: 'implicit',
  },
});

export const PHOTO_BUCKET = 'card-photos';
