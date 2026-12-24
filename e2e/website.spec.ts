import { readFileSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

/**
 * Website leyonet.ch mit dem Labor: Die Seiten kommen aus website/httpdocs, ausgeliefert unter
 * https://leyonet.ch mit der Content-Security-Policy aus der .htaccess. So zeigt der Test auch,
 * dass das Labor unter der echten CSP läuft (nur eigene Skripte, keine style-Attribute).
 */
const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'website', 'httpdocs');
const csp = /Header always set Content-Security-Policy "([^"]+)"/.exec(readFileSync(join(site, '.htaccess'), 'utf8'))![1]!;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };

async function serve(page: Page) {
  const foreign: string[] = [];
  const violations: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') violations.push(m.text());
  });
  page.on('pageerror', (e) => violations.push(String(e)));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'app.leyonet.ch') return route.fulfill({ status: 204 });
    if (url.hostname !== 'leyonet.ch') {
      foreign.push(url.href);
      return route.abort();
    }
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(site, path));
    if (!file.startsWith(site)) return route.fulfill({ status: 403 });
    try {
      const body = readFileSync(file);
      return route.fulfill({ status: 200, body, headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-security-policy': csp } });
    } catch {
      return route.fulfill({ status: 404 });
    }
  });
  return { foreign, violations };
}

test('Labor: Ping im echten Kern, Paketdetails, Aufgabe lösen über die Befehlszeile', async ({ page }) => {
  const { foreign, violations } = await serve(page);
  await page.goto('https://leyonet.ch/labor.html');
  const lab = page.locator('.lab[data-labor]');
  await expect(lab.locator('.lab-select')).toBeVisible();

  // Ping per Knopf: Antworten in der Konsole, Pakete in der Liste, Details mit Bytes.
  await lab.getByRole('button', { name: /PC 1 ping 192\.168\.2\.10/ }).click();
  await lab.locator('.lab-speed').selectOption('realtime');
  await expect(lab.locator('.lab-term')).toContainText('192.168.2.10', { timeout: 15_000 });
  await expect(lab.locator('.lab-packets tr[data-id]').first()).toBeVisible();
  await lab.locator('.lab-packets tr.proto-icmp').first().click();
  await expect(lab.locator('.lab-details .lx-osi-stack')).toBeVisible();
  await expect(lab.locator('.lab-details .lx-hex')).toBeVisible();

  // Aufgabe «Netz weg»: Prüfen schlägt fehl, nach «no shutdown» gelingt es.
  await lab.locator('.lab-select').selectOption('task-shutdown');
  await lab.getByRole('button', { name: 'Prüfen' }).click();
  await expect(lab.locator('.lab-result')).toHaveClass(/no/, { timeout: 15_000 });
  const cli = lab.locator('.lab-term-input');
  for (const line of ['enable', 'configure terminal', 'interface eth1', 'no shutdown', 'end']) {
    await cli.fill(line);
    await cli.press('Enter');
  }
  await expect(lab.locator('.lab-term')).toContainText('Router-1#');
  await lab.getByRole('button', { name: 'Prüfen' }).click();
  await expect(lab.locator('.lab-result')).toHaveClass(/ok/, { timeout: 15_000 });

  expect(foreign).toEqual([]);
  expect(violations.filter((v) => /Content Security Policy|Refused/i.test(v))).toEqual([]);
  expect(violations).toEqual([]);
});

test('Startseite: Labor auf Klick, Funktionsumfang filtern (englisch)', async ({ page }) => {
  const { foreign, violations } = await serve(page);
  await page.goto('https://leyonet.ch/en/');
  await expect(page.locator('script[src*="labor.js"]')).toHaveCount(0);
  await page.locator('[data-labor-start]').click();
  await expect(page.locator('#labor .lab-select')).toBeVisible();
  await page.locator('#labor .lab-select').selectOption('wlc');
  await page.locator('#labor').getByRole('button', { name: /WLC show ap summary/ }).click();
  await expect(page.locator('#labor .lab-term')).toContainText('Number of APs: 3');

  const cards = page.locator('[data-feat-grid] .feat');
  const all = await cards.count();
  await page.locator('.feat-chip[data-feat-cat="new"]').click();
  const visible = page.locator('[data-feat-grid] .feat:visible');
  expect(await visible.count()).toBeLessThan(all);
  await expect(visible.first().locator('.feat-new')).toBeVisible();
  await page.locator('.feat-chip[data-feat-cat=""]').click();
  await page.locator('.feat-search').fill('vxlan');
  await expect(page.locator('[data-feat-grid] .feat:visible')).toHaveCount(1);

  expect(foreign).toEqual([]);
  expect(violations).toEqual([]);
});
