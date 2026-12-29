import { expect, test, type Page } from '@playwright/test';

/** Menü der Menüleiste öffnen und einen Eintrag wählen. */
async function menu(page: Page, top: string, entry: string | RegExp) {
  await page.getByRole('menubar').getByRole('menuitem', { name: top, exact: true }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: entry }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('Fenster «Rohe Bytes zerlegen»: Hex einfügen zeigt die Schichten', async ({ page }) => {
  // Profil 4 («Profi») schaltet Hex/pcap frei.
  await page.getByRole('button', { name: 'P2' }).click();
  await page.getByRole('dialog', { name: 'Funktionsumfang' }).getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');

  await menu(page, 'Datei', /Rohe Bytes zerlegen/);
  const dialog = page.getByRole('dialog', { name: 'Rohe Bytes zerlegen' });
  await expect(dialog).toBeVisible();

  // Ein ARP-Request (Broadcast), 42 Byte: Ethernet II + ARP.
  const arp = [
    'ffffffffffff', '020000000001', '0806', // Ethernet: Ziel, Quelle, Typ 0x0806
    '0001', '0800', '06', '04', '0001', // ARP: htype, ptype, hlen, plen, op=Anfrage
    '020000000001', 'c0a80101', // sha, spa 192.168.1.1
    '000000000000', 'c0a80102', // tha, tpa 192.168.1.2
  ].join(' ');
  await dialog.getByRole('textbox').fill(arp);
  await dialog.getByRole('button', { name: 'Zerlegen', exact: true }).click();

  await expect(dialog.getByText('Ethernet II · 42 B', { exact: true })).toBeVisible();
  await expect(dialog.getByText('ARP · 28 B', { exact: true })).toBeVisible();
  // Die eingelesenen Adressen tauchen als Feldwerte auf.
  await expect(dialog.getByText('192.168.1.1').first()).toBeVisible();
  await expect(dialog.getByText('192.168.1.2').first()).toBeVisible();

  // Ein Klick auf ein Feld markiert seine Bytes in der Hex-Ansicht («hl»).
  await dialog.locator('button.lx-field').first().click();
  await expect(dialog.locator('[data-i].hl').first()).toBeVisible();
});

test('leere Eingabe meldet freundlich statt abzustürzen', async ({ page }) => {
  await page.getByRole('button', { name: 'P2' }).click();
  await page.getByRole('dialog', { name: 'Funktionsumfang' }).getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');

  await menu(page, 'Datei', /Rohe Bytes zerlegen/);
  const dialog = page.getByRole('dialog', { name: 'Rohe Bytes zerlegen' });
  await dialog.getByRole('textbox').fill('xyz wupq rstu'); // keine Hex-Ziffern (kein a–f)
  await dialog.getByRole('button', { name: 'Zerlegen', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
});
