# Durgo

Expense tracker personal. Sucesor de Tarkon con un diseño nuevo basado en el lenguaje visual de [Argumeter](https://maivichelsea.github.io/argumeter/).

## Sección actual: Tarjetas

- Tarjetas de crédito, débito, billeteras digitales y efectivo, con foto o diseño generado.
- Pila tipo billetera: al tocar una tarjeta sube y las demás bajan a una pila.
- Crédito: cupo, deuda y disponible; corte y pago (día fijo); tasa E.A. o M.V. con conversión; recordatorio de pago.
- Cuota de manejo: no cobra, fija o con condición (se exonera si compras al menos X en el ciclo).
- Todos los movimientos de cada tarjeta, agrupados por mes y día, con filtro y búsqueda.

## Desarrollo

```bash
npm install
npm run dev     # http://localhost:5173
npm test
npm run build
```

Se publica en GitHub Pages con `.github/workflows/deploy.yml` al hacer push a `main`.

## Datos y sincronización

Local primero: todo se guarda en IndexedDB del dispositivo y funciona sin internet.
Con sesión iniciada (código por correo), `src/sync/engine.ts` sube los cambios pendientes a Supabase,
baja los de otros dispositivos y escucha cambios en tiempo real. En conflictos gana el cambio más reciente.

- Esquema, reglas (RLS) y bucket de fotos: `supabase/schema.sql` (pegar en el SQL Editor de Supabase).
- La clave publicable vive en `src/sync/supabase.ts`; nunca uses ahí la clave `service_role`.
