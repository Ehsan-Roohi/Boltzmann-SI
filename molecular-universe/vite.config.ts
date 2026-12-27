import { defineConfig } from 'vite';
/** KaTeX ships every font three times; all browsers with WebGL 2 read WOFF2. */
const woff2Only = () => ({
  name: 'katex-woff2',
  enforce: 'pre' as const,
  transform: (code: string, id: string) =>
    id.includes('katex.min.css')
      ? {
          code: code
            .replace(/,url\([^)]+\.woff\) format\("woff"\)/g, '')
            .replace(/,url\([^)]+\.ttf\) format\("truetype"\)/g, ''),
          map: null,
        }
      : null,
});

export default defineConfig({
  base: './',
  plugins: [woff2Only()],
  build: { target: 'es2022', chunkSizeWarningLimit: 2500, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 180000 },
} as never);
