import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const base = mode === 'production' ? (process.env.VITE_BASE_PATH ?? '/diorama-lens/') : '/';

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        manifestFilename: 'manifest.json',
        manifest: {
          name: 'DioramaLens — 3D Museum Shadowbox Studio',
          short_name: 'DioramaLens',
          description:
            'Convert any 2D photograph into an interactive 3D museum shadowbox diorama in your browser using on-device Depth Anything V2 AI.',
          theme_color: '#0d0c0a',
          background_color: '#0d0c0a',
          display: 'standalone',
          orientation: 'any',
          scope: base,
          start_url: base,
          categories: ['photography', 'art', 'graphics', 'utilities'],
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 25 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,woff2}'],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              // Cache Hugging Face model weights, ONNX graphs, and processor configs for offline reuse
              urlPattern: /^https:\/\/(huggingface\.co|cdn-lfs[^/]*\.hf\.co|cas-bridge\.xethub\.hf\.co)\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'dioramalens-ml-weights-v1',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
                rangeRequests: true,
              },
            },
            {
              // Cache ONNX Runtime Web WASM binaries (local or CDN)
              urlPattern: /(\.wasm$|^https:\/\/cdn\.jsdelivr\.net\/npm\/(onnxruntime-web|@huggingface\/transformers)\/.*)/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'dioramalens-onnx-runtime-v1',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Cache Google Fonts stylesheets and font files
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'dioramalens-fonts-v1',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
    ],
    optimizeDeps: {
      exclude: ['@huggingface/transformers'],
    },
    build: {
      target: 'es2022',
    },
  };
});
