/**
 * Labor für die Website: der Simulationskern mit Befehlszeile und Paketdetails als eine
 * JavaScript-Datei (website/httpdocs/js/labor.js), ohne Svelte und ohne fremden Code.
 * Statt src/i18n (Svelte, Speicher) nimmt das Labor src/labor/i18n.ts; die Sprachdateien werden
 * auf die Bereiche gekürzt, die das Labor braucht (LABOR_KEYS).
 */
import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Schlüsselbereiche der Sprachdateien, die das Labor braucht (Konsole, Paketliste, Paketdetails, Geräte, Demos). */
export const LABOR_KEYS = ['console.', 'packets.', 'device.', 'role.', 'iface.', 'switch.role.', 'error.', 'field.', 'osi.', 'wire.', 'fmt.', 'layer.', 'filter.error.', 'demo.', 'defaultName.'];

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const i18nIndex = resolve('src/i18n/index.ts');
const shim = resolve('src/labor/i18n.ts');

function laborI18n(): Plugin {
  return {
    name: 'labor-i18n',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !/^\.\.?\/(\.\.\/)?i18n$/.test(source)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved?.id === i18nIndex ? shim : null;
    },
    transform(code, id) {
      if (!/src\/i18n\/(de|en)\.json$/.test(id)) return null;
      const all = JSON.parse(code) as Record<string, string>;
      const kept = Object.fromEntries(Object.entries(all).filter(([k]) => LABOR_KEYS.some((p) => k.startsWith(p))));
      return { code: JSON.stringify(kept), map: null };
    },
  };
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [laborI18n()],
  build: {
    outDir: 'website/httpdocs/js',
    emptyOutDir: false,
    copyPublicDir: false,
    target: 'es2022',
    minify: true,
    lib: { entry: 'src/labor/main.ts', formats: ['es'], fileName: () => 'labor.js' },
    rollupOptions: { output: { minify: true, postBanner: '/* leyoNET Labor – AGPL-3.0-or-later – Quellcode: https://github.com/vonam-git/leyoNET */' } },
  },
});
