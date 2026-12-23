import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMOS } from './demos';

/**
 * Website-Zahlen, die sich aus dem Code ergeben, automatisch nachführen und beim Release prüfen
 * (gleiches Muster wie das Wiki): «npm run website» schreibt sie, der Testlauf ohne Env prüft nur.
 *
 * Nur die EXAKT aus dem Code ableitbaren Werte werden berührt:
 *  - Zahl der fertigen Demo-Netze (= DEMOS.length),
 *  - die Version (= package.json).
 * Die gerundeten Marketing-Zahlen mit «+» (Übungen, Normen, Tests) und die kuratierte Zahl der
 * Gerätetypen bleiben von Hand gepflegt; andere Tests prüfen sie als Untergrenze.
 */
const root = join(__dirname, '..', '..');
const sites = ['website/httpdocs/index.html', 'website/httpdocs/en/index.html'];
const version = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;

/** Die aus dem Code abgeleiteten Zahlen in eine Startseite einsetzen. */
export function syncWebsiteData(html: string, demos = DEMOS.length, ver = version): string {
  return html
    .replace(/(<dt>[^<]*(?:Demo-Netze|demo networks)[^<]*<\/dt><dd data-count=")\d+(">)\d+(<\/dd>)/, `$1${demos}$2${demos}$3`)
    .replace(/(<span data-version>)[^<]+(<\/span>)/, `$1${ver}$2`);
}

describe('Website-Zahlen', () => {
  it('Demo-Zahl und Version sind aktuell (neu schreiben: npm run website)', () => {
    for (const rel of sites) {
      const path = join(root, rel);
      const current = readFileSync(path, 'utf8');
      const wanted = syncWebsiteData(current);
      if (process.env.WEBSITE === '1' && wanted !== current) writeFileSync(path, wanted);
      expect(readFileSync(path, 'utf8') === wanted, `${rel} veraltet – npm run website`).toBe(true);
    }
  });
});
