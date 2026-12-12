import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.durgo.tracker',
  appName: 'Durgo',
  webDir: 'dist',
  android: {
    // La app guarda todo localmente; no hace falta contenido mixto.
    allowMixedContent: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_durgo',
      iconColor: '#37352F',
    },
  },
};

export default config;
