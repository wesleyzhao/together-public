import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { checkPublicAssets } from './server/privacy'

checkPublicAssets('public')

export default defineConfig({
  plugins: [react()],
  build: { target: 'safari17' },
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '.npmrc',
        '.netrc',
        '**/.git/**',
        '**/.private/**',
        '*.{crt,cer,pem,p8,p12,pfx,key,keychain,keychain-db,mobileprovision,provisionprofile,ipa,zip}',
        '**/*.{xcarchive,dSYM}/**',
        'Together-setup*.txt',
        'Together-Workouts-*.json',
      ],
    },
  },
})
