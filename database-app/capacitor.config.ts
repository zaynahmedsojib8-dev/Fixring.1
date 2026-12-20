import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Static admin UI lives in www/ (no build step needed).
  webDir: 'www',
  appId: 'com.midnightgroups.zynxdatabase',
  appName: 'Zynx Database',
  server: {
    androidScheme: 'https',
  },
};

export default config;
