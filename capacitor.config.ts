import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.example.together',
  appName: 'Together',
  webDir: 'dist',
  loggingBehavior: 'none',
  plugins: {
    CapacitorCookies: { disabled: true },
    CapacitorHttp: { disabled: true },
  },
  ios: {
    contentInset: 'never',
  },
}

export default config
