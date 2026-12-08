import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import UnoCSS from 'unocss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export function runtimeChunk(id: string): string | undefined {
  if (!id.includes('/node_modules/')) return undefined
  if (/\/@iris(?:\/|\+)calls(?:\/|\+|@)/.test(id)) return 'calls'
  if (/\/@fips(?:\/|\+)(?:core|transport-)/.test(id)) return 'fips'
  if (/\/(?:@hashtree|dexie|@msgpack)(?:\/|\+)/.test(id)) return 'storage'
  return 'vendor'
}

// https://vite.dev/config/
export default defineConfig({
  // Keep @iris/calls/opus unbundled in dev so new URL('./opus/opus.wasm', import.meta.url) resolves to the real WASM file.
  optimizeDeps: { exclude: ['@iris/calls', '@iris/calls/opus'] },
  resolve: { dedupe: ['nostr-pubsub', 'nostr-tools'] },
  plugins: [
    UnoCSS(),
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['iris-meet-icon.svg', 'iris-meet-icon-180.png', 'iris-meet-icon.png'],
      manifest: {
        name: 'Iris Meet',
        short_name: 'Iris Meet',
        description: 'Simple, private video meetings',
        theme_color: '#121212',
        background_color: '#121212',
        display: 'standalone',
        icons: [
          {
            src: 'iris-meet-icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'iris-meet-icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'iris-meet-icon-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,wasm}'],
      },
    }),
  ],
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
  build: {
    chunkSizeWarningLimit: 550,
    rollupOptions: {
      onwarn(warning, warn) {
        if (warning.code === 'EVAL' && warning.id?.includes('tseep')) return
        warn(warning)
      },
      output: { manualChunks: runtimeChunk },
    },
  },
  server: {
    allowedHosts: true,
  },
})
