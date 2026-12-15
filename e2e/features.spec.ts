import { expect, test, type Page } from '@playwright/test';

const example = (name: string) => `docs/beispiele/${name}.json`;

async function menu(page: Page, top: string, entry: string | RegExp) {
  await page.getByRole('menubar').getByRole('menuitem', { name: top, exact: true }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: entry }).click();
}

async function openProject(page: Page, file: string) {
  const chooser = page.waitForEvent('filechooser');
  await menu(page, 'Datei', /^Öffnen/);
  await (await chooser).setFiles(file);
  await expect(page.locator('.toast').last()).toContainText('geladen');
}

/** Gerät aus einer Shop-Kategorie holen. */
async function shop(page: Page, category: string, item: RegExp) {
  await page.getByRole('navigation', { name: 'Geräte' }).getByRole('button', { name: category, exact: true }).click();
  await page.getByRole('dialog', { name: category }).getByRole('button', { name: item }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('Profil 2 versteckt den Layer-3-Switch, Profil 4 zeigt ihn', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Geräte' }).getByRole('button', { name: 'Switches', exact: true }).click();
  const flyout = page.getByRole('dialog', { name: 'Switches' });
  await expect(flyout.getByRole('button', { name: /^L3-Switch/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'P2' }).click();
  const dialog = page.getByRole('dialog', { name: 'Funktionsumfang' });
  await dialog.getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Geräte' }).getByRole('button', { name: 'Switches', exact: true }).click();
  await expect(flyout.getByRole('button', { name: /^L3-Switch 24/ })).toBeVisible();
});

test('Projekte schalten benötigte Funktionen beim Laden ein', async ({ page }) => {
  await openProject(page, example('router-on-a-stick'));
  await expect(page.locator('.toast').last()).toContainText('eingeschaltet');
  await expect(page.locator('.toast').last()).toContainText('VLANs');
});

test('Router über die Befehlszeile konfigurieren (OSPF)', async ({ page }) => {
  await page.getByRole('button', { name: 'P2' }).click();
  await page.getByRole('dialog', { name: 'Funktionsumfang' }).getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');
  await shop(page, 'Router', /^Router \(2 Interfaces\)/);
  await page.getByRole('complementary', { name: 'Eigenschaften' }).getByRole('button', { name: /Befehlszeile \(CLI\)/ }).first().click();
  const cli = page.getByLabel('CLI-Befehl eingeben');
  for (const line of ['enable', 'conf t', 'int eth0', 'ip address 10.1.1.1/24', 'exit', 'router ospf', 'network 10.1.1.0/24 area 0', 'end', 'show ip route', 'show ip protocols']) {
    await cli.fill(line);
    await cli.press('Enter');
  }
  const log = page.getByRole('log');
  await expect(log).toContainText('10.1.1.0/24 is directly connected, eth0');
  await expect(log).toContainText('ospf', { ignoreCase: true });
  await expect(page.getByLabel('IP-Adresse von eth0')).toHaveValue('10.1.1.1');
});

test('Befehlszeile: Fokus, mehrzeilig einfügen, Verlauf über den Moduswechsel, verschiebbar', async ({ page }) => {
  await page.getByRole('button', { name: 'P2' }).click();
  await page.getByRole('dialog', { name: 'Funktionsumfang' }).getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');
  await shop(page, 'Router', /^Router \(2 Interfaces\)/);
  await page.getByRole('complementary', { name: 'Eigenschaften' }).getByRole('button', { name: /Befehlszeile \(CLI\)/ }).first().click();
  const cli = page.getByLabel('CLI-Befehl eingeben');
  await expect(cli).toBeFocused();
  // Ganze Konfiguration auf einmal einfügen: jede Zeile wird ausgeführt.
  await cli.evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text/plain', 'enable\nconf t\n! Kommentar\ninterface eth0\n ip address 10.9.9.1/24\nend\n');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.getByLabel('IP-Adresse von eth0')).toHaveValue('10.9.9.1');
  // Fenster am Kopf verschieben.
  const win = page.getByRole('dialog', { name: /Befehlszeile/ });
  const head = win.locator('header');
  const before = (await win.boundingBox())!;
  const h = (await head.boundingBox())!;
  await page.mouse.move(h.x + 60, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 260, h.y + h.height / 2 + 80, { steps: 4 });
  await page.mouse.up();
  const after = (await win.boundingBox())!;
  expect(after.x - before.x).toBeGreaterThan(150);
  // Verlauf bleibt nach Simulation und zurück in den Entwurf.
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('radio', { name: 'Entwurf' }).click();
  await page.getByRole('complementary', { name: 'Eigenschaften' }).getByRole('button', { name: /Befehlszeile \(CLI\)/ }).first().click();
  await cli.press('ArrowUp');
  await expect(cli).toHaveValue('end');
});

test('SSH vom PC zum Router in der Simulation', async ({ page }) => {
  await openProject(page, example('router-on-a-stick'));
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: 'Alles zeigen' }).click();
  await page.getByRole('button', { name: 'PC Verwaltung, Rechner' }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const input = page.getByLabel('Befehl eingeben');
  await input.fill('ssh admin@192.168.10.1');
  await input.press('Enter');
  await input.fill('Netz2026');
  await input.press('Enter');
  const cli = page.getByLabel('CLI-Befehl eingeben');
  await expect(cli).toBeVisible({ timeout: 10_000 });
  await cli.fill('show ip route');
  await cli.press('Enter');
  await expect(page.getByRole('log').first()).toContainText('eth0.20');
  await expect(page.locator('.packets')).toContainText('SSH');
});

test('Bereich im Entwurf zeichnen', async ({ page }) => {
  await page.keyboard.press('b');
  const canvas = page.getByRole('application');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, box.y + 300, { steps: 5 });
  await page.mouse.up();
  await page.getByLabel('Netz (CIDR)').fill('192.168.5.0/26');
  await page.getByLabel('Netz (CIDR)').press('Tab');
  await expect(page.locator('.inspector')).toContainText('192.168.5.1 – 192.168.5.62');
  await expect(canvas).toContainText('Bereich 1');
});

test('Bereichsname: Einfügen wie im Safe Exam Browser (ohne input, über maxlength) blockiert das Feld nicht', async ({ page }) => {
  await page.keyboard.press('b');
  const canvas = page.getByRole('application');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, box.y + 300, { steps: 5 });
  await page.mouse.up();
  const title = page.getByLabel('Titel', { exact: true });
  await title.click();
  // SEB setzt den Text selbst und verhindert das normale Einfügen: kein «input», maxlength gilt nicht.
  await title.evaluate((el: HTMLInputElement) => {
    el.addEventListener('paste', (e) => {
      e.preventDefault();
      el.value = 'Standort Bern\n' + 'Aufgabe: '.repeat(20);
    }, { once: true });
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true }));
  });
  await expect(title).toHaveValue(/^Standort Bern/);
  // Gekürzt wird kurz nach dem Einfügen (pasteGuard.ts, setTimeout 0): darauf warten.
  await expect.poll(async () => (await title.inputValue()).length).toBeLessThanOrEqual(80);
  // Die Änderung ist im Netz angekommen (sonst bliebe «Bereich 1» stehen).
  await expect(canvas).toContainText('Standort Bern');
  await title.fill('Bern');
  await title.press('Tab');
  await expect(canvas).toContainText('Bern');
});

test('Snapshot erstellen und wiederherstellen', async ({ page }) => {
  await shop(page, 'Endgeräte', /^Desktop-PC/);
  await page.getByRole('button', { name: 'Snapshots …' }).click();
  const dialog = page.getByRole('dialog', { name: 'Snapshots' });
  await dialog.getByLabel('Name des Snapshots').first().fill('Ein PC');
  await dialog.getByRole('button', { name: 'Snapshot erstellen' }).click();
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await shop(page, 'Endgeräte', /^Desktop-PC/);
  await expect(page.getByRole('button', { name: /^PC 2,/ })).toBeVisible();
  await page.getByRole('button', { name: 'Snapshots …' }).click();
  await dialog.getByRole('button', { name: 'Wiederherstellen' }).click();
  await expect(page.getByRole('button', { name: /^PC 2,/ })).toHaveCount(0);
});

test('WLAN-Mesh: Link-Status grün, falsches Passwort rot', async ({ page }) => {
  await openProject(page, example('wlan-mesh'));
  await expect(page.locator('.led.up').first()).toBeVisible();
  await page.getByRole('button', { name: 'Notebook OG, Notebook' }).click();
  await page.getByRole('button', { name: /^Erweitert/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Notebook OG' });
  await dialog.getByRole('tab', { name: 'WLAN' }).click();
  // Ohne «Übernehmen»: gespeichert, sobald das Feld verlassen wird.
  await dialog.getByLabel('Passwort').fill('falsch123');
  await dialog.getByLabel('Passwort').press('Tab');
  await dialog.getByRole('tab', { name: 'Anschlüsse' }).click();
  await expect(dialog.locator('.led.down')).toBeVisible();
});

test('Erweiterte Einstellungen: Reiter, Wechsel zum nächsten Gerät, Speichern ohne Übernehmen', async ({ page }) => {
  await openProject(page, example('zwei-subnetze'));
  await page.getByRole('button', { name: /^PC 1,/ }).click();
  // Rechts nur die Grundeinstellungen; die IP-Adresse speichert beim Verlassen des Feldes.
  await page.locator('#config-ip').fill('192.168.1.20');
  await page.locator('#config-ip').press('Tab');
  await expect(page.getByRole('button', { name: /^PC 1,/ })).toContainText('192.168.1.20/24');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Router 1,/ }).click();
  await page.keyboard.press('e');
  const dialog = page.getByRole('dialog', { name: 'Router 1' });
  await dialog.getByRole('tab', { name: 'Routing' }).click();
  await expect(dialog.locator('table.routes')).toContainText('192.168.2.0/24');
  // Statische Route in der letzten Zeile hinzufügen.
  await dialog.getByLabel('Zielnetz').fill('10.9.0.0');
  await dialog.getByLabel('Maske').last().fill('/16');
  await dialog.getByLabel('Nächster Router').fill('192.168.2.10');
  await dialog.getByRole('button', { name: 'Route hinzufügen' }).click();
  await expect(dialog.locator('table.routes')).toContainText('10.9.0.0/16');
  // Standardroute dazu: Sie steht unten, auch wenn sie später kommt (sortiert nach Präfixlänge).
  await dialog.getByRole('button', { name: 'Standardroute 0.0.0.0/0 vorbereiten' }).click();
  await dialog.getByLabel('Nächster Router').fill('192.168.2.10');
  await dialog.getByRole('button', { name: 'Route hinzufügen' }).click();
  const rows = dialog.locator('table.routes tbody tr:not(.add):not(.reason) td:nth-child(2)');
  await expect(rows.last()).toContainText('0.0.0.0/0');
  // Route bearbeiten: in die Eingabezeile laden, ändern, übernehmen.
  await dialog.locator('table.routes tr', { hasText: '10.9.0.0/16' }).getByRole('button', { name: 'Route bearbeiten' }).click();
  await expect(dialog.getByLabel('Zielnetz')).toHaveValue('10.9.0.0');
  await dialog.getByLabel('Zielnetz').fill('10.8.0.0');
  await dialog.getByRole('button', { name: 'Änderung übernehmen' }).click();
  await expect(dialog.locator('table.routes')).toContainText('10.8.0.0/16');
  await expect(dialog.locator('table.routes')).not.toContainText('10.9.0.0/16');
  // Zum nächsten Gerät; der Reiter bleibt, solange es ihn gibt.
  await dialog.getByRole('button', { name: 'Nächstes Gerät' }).click();
  await expect(page.getByRole('dialog', { name: 'Switch 1' })).toBeVisible();
});

test('Angefangene Eingabe bleibt stehen, wenn ein anderes Feld desselben Geräts gespeichert wird', async ({ page }) => {
  await openProject(page, example('arp-ping'));
  await page.getByRole('button', { name: /^PC 2,/ }).click();
  // Halbes Gateway: lässt sich noch nicht speichern, bleibt aber im Feld.
  await page.locator('#config-gateway').fill('192.168.1.');
  await page.locator('#inspector-name').fill('PC B');
  await page.locator('#inspector-name').press('Enter');
  await expect(page.getByRole('button', { name: /^PC B,/ })).toBeVisible();
  await expect(page.locator('#config-gateway')).toHaveValue('192.168.1.');
  // Fertig eintippen und mit Enter speichern: übernommen.
  await page.locator('#config-gateway').fill('192.168.1.1');
  await page.locator('#config-gateway').press('Enter');
  await page.locator('#inspector-name').fill('PC C');
  await page.locator('#inspector-name').press('Enter');
  await expect(page.locator('#config-gateway')).toHaveValue('192.168.1.1');
});

test('Simulation: nach Änderung neu, «Stand behalten» nur ausdrücklich und sichtbar', async ({ page }) => {
  await openProject(page, example('arp-ping'));
  const simulation = page.getByRole('radio', { name: /Simulation/ });
  await simulation.click();
  const keep = page.getByRole('button', { name: 'Stand behalten' });
  await expect(keep).toHaveAttribute('aria-pressed', 'false');
  await expect(simulation).not.toContainText('Stand behalten');
  await page.waitForTimeout(300);
  // Ändern im Entwurf, zurück: neu gestartet, mit Meldung.
  await page.getByRole('radio', { name: 'Entwurf' }).click();
  await page.getByRole('button', { name: /^PC 2,/ }).click();
  await page.locator('#inspector-name').fill('PC B');
  await page.locator('#inspector-name').press('Enter');
  await simulation.click();
  await expect(page.getByText(/Simulation neu gestartet/)).toBeVisible();
  // Einschalten: Knopf und Modus zeigen es.
  await keep.click();
  await expect(page.getByRole('button', { name: 'Stand wird behalten' })).toHaveAttribute('aria-pressed', 'true');
  await expect(simulation).toContainText('Stand behalten');
});

test('Doppelte Adresse wird markiert', async ({ page }) => {
  await openProject(page, example('arp-ping'));
  await page.getByRole('button', { name: /^PC 2,/ }).click();
  await page.locator('#config-ip').fill('192.168.1.10');
  await page.locator('#config-ip').press('Enter');
  await expect(page.locator('.dup-badge')).toHaveCount(2);
  await expect(page.getByRole('alert').filter({ hasText: 'doppelt' })).toBeVisible();
});

test('Kabel mit gewähltem Anschluss', async ({ page }) => {
  await shop(page, 'Endgeräte', /^Desktop-PC/);
  await shop(page, 'Switches', /^Switch 8 Port(?!,)/);
  await page.keyboard.press('k');
  await page.getByLabel('aus Liste wählen').check();
  await page.getByRole('button', { name: /^PC 1,/ }).click();
  await page.getByRole('button', { name: /^Switch 1,/ }).click();
  await page.getByRole('dialog', { name: /Anschluss an Switch 1/ }).getByRole('button', { name: /Port 5/ }).click();
  await expect(page.getByRole('button', { name: /Switch 1 \(Port 5\)/ })).toBeVisible();
});

test('Demo vorführen, Desktop minimieren, Einzelschritt packt aus', async ({ page }) => {
  await page.getByRole('button', { name: 'Demo-Netze …' }).click();
  await page.locator('li').filter({ hasText: 'ARP und Ping im LAN' }).getByRole('button', { name: /Vorführen/ }).click();
  await expect(page.getByRole('radio', { name: 'Simulation' })).toBeChecked();
  const desktop = page.getByRole('dialog', { name: 'Desktop von PC 1' });
  await expect(desktop).toContainText('Antwort von 192.168.1.11', { timeout: 10_000 });
  await desktop.getByRole('button', { name: 'Minimieren' }).click();
  await expect(desktop).toBeHidden();
  await page.getByRole('group', { name: 'Offene Desktops' }).getByRole('button', { name: /PC 1/ }).click();
  await expect(desktop).toBeVisible();
  await page.getByRole('button', { name: /Anhalten/ }).click();
  await desktop.getByRole('textbox').fill('ping 192.168.1.12');
  await desktop.getByRole('textbox').press('Enter');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: /Einzelschritt/ }).first().click();
  await expect(page.locator('.osi-legend')).toBeVisible();
  await expect(page.locator('.unpack-label')).toContainText('Schicht');
});

test('VLAN-Farbe färbt Switch-Ports', async ({ page }) => {
  await openProject(page, example('vlan-stp'));
  await menu(page, 'Werkzeuge', /^VLANs/);
  const dialog = page.getByRole('dialog', { name: 'VLANs' });
  await expect(dialog).toContainText('ohne Farbe');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
});

test('Kosten in anderer Währung', async ({ page }) => {
  await shop(page, 'Endgeräte', /^Desktop-PC/);
  await page.getByRole('button', { name: /^CHF / }).click();
  const dialog = page.getByRole('dialog', { name: 'Kosten' });
  await dialog.getByRole('radio', { name: 'EUR' }).click();
  await expect(dialog).toContainText("1'155");
});

test('Mehrere Geräte-Fenster, verschiebbar; Bereiche ein- und ausfahren', async ({ page }) => {
  await openProject(page, example('zwei-subnetze'));
  await page.getByRole('button', { name: /^PC 1,/ }).click();
  await page.keyboard.press('e');
  // Zweites Gerät über die Befehlssuche wählen und rechts «Erweitert …».
  await page.locator('.zoom').click();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Router 1');
  await page.keyboard.press('Enter');
  await page.locator('aside.inspector').getByRole('button', { name: /^Erweitert/ }).click();
  await expect(page.getByRole('dialog', { name: 'PC 1' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Router 1' })).toBeVisible();
  const win = page.getByRole('dialog', { name: 'Router 1' });
  const before = (await win.boundingBox())!;
  const head = win.locator('header');
  const box = (await head.boundingBox())!;
  await page.mouse.move(box.x + 320, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + 100, { steps: 5 });
  await page.mouse.up();
  const after = (await win.boundingBox())!;
  expect(Math.round(after.x - before.x)).toBe(100);
  await win.getByRole('button', { name: 'Schliessen' }).click();
  await page.getByRole('dialog', { name: 'PC 1' }).press('Escape');
  await expect(page.locator('.device-window')).toHaveCount(0);
  // Shop und Eigenschaften einfahren: Der Knopf steht in der Kopfzeile des Bereichs. Am Rand der
  // Zeichenfläche (neben dem Trenner zum Verbreitern) gibt es bei ausgefahrenem Bereich keinen Griff.
  await expect(page.locator('.grip.left, .grip.right')).toHaveCount(0);
  await page.getByRole('button', { name: 'Shop einfahren' }).click();
  await expect(page.locator('.toast').last()).toContainText('Ansicht → Shop');
  await expect(page.getByRole('navigation', { name: 'Geräte' })).toBeHidden();
  await page.getByRole('button', { name: 'Eigenschaften einfahren' }).click();
  await expect(page.locator('aside.inspector')).toHaveCount(0);
  await page.getByRole('button', { name: 'Shop ausfahren' }).click();
  await expect(page.getByRole('navigation', { name: 'Geräte' })).toBeVisible();
  await page.getByRole('button', { name: 'Eigenschaften ausfahren' }).click();
  await expect(page.locator('aside.inspector')).toHaveCount(1);
  await expect(page.locator('.grip.left, .grip.right')).toHaveCount(0);
});

test('Geführte Demo mit Avatar: Schritte, SNAT und DNAT im NAT-Reiter', async ({ page }) => {
  await page.getByRole('button', { name: 'Demo-Netze …' }).click();
  await page.locator('li').filter({ hasText: 'SNAT: Quelladresse ersetzen' }).getByRole('button', { name: /Schritt für Schritt/ }).click();
  const tour = page.getByRole('dialog', { name: 'SNAT: Quelladresse ersetzen' });
  await expect(tour).toContainText('Schritt 1 von 6');
  await tour.getByRole('button', { name: /Weiter/ }).click();
  const router = page.getByRole('dialog', { name: 'Firmenrouter' });
  await expect(router.getByRole('tab', { name: 'NAT' })).toHaveAttribute('aria-selected', 'true');
  await expect(router).toContainText('SNAT: Quelladresse ersetzen');
  await expect(router).toContainText('DNAT: Zieladresse ersetzen');
  await expect(router).toContainText('192.168.0.25 → 203.0.113.5');
  await tour.getByRole('button', { name: 'Avatar anpassen …' }).click();
  await page.getByRole('button', { name: 'Vollbart' }).click();
  await expect(page.getByRole('button', { name: 'Vollbart' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('dialog', { name: 'Avatar der Lehrperson' }).getByRole('button', { name: 'Schliessen' }).click();
  await tour.getByRole('button', { name: 'Führung beenden' }).click();
  await expect(tour).toBeHidden();
});

test('Mehrfachauswahl: Rahmen, gemeinsam verschieben, kopieren und einfügen', async ({ page }) => {
  await openProject(page, example('zwei-subnetze'));
  const canvas = page.getByRole('application');
  const box = (await canvas.boundingBox())!;
  const devices = page.locator('.device');
  const count = await devices.count();
  const cables = await page.locator('.cable').count();
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 4, box.y + box.height - 4, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.inspector')).toContainText(`Auswahl: ${count} Geräte`);
  const hit = page.locator('.device .hit').first();
  const before = (await hit.boundingBox())!;
  const last = page.locator('.device .hit').last();
  const lastBefore = (await last.boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 20);
  await page.mouse.down();
  await page.mouse.move(before.x + 80, before.y + 20, { steps: 5 });
  await page.mouse.up();
  // Alle zusammen verschoben, Auswahl bleibt.
  expect((await last.boundingBox())!.x).toBeGreaterThan(lastBefore.x + 40);
  await expect(page.locator('.inspector')).toContainText(`Auswahl: ${count} Geräte`);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(devices).toHaveCount(count * 2);
  await expect(page.locator('.cable')).toHaveCount(cables * 2);
  await page.keyboard.press('Delete');
  await expect(devices).toHaveCount(count);
});

test('Schnittstellennamen an Kabeln ein- und ausblenden', async ({ page }) => {
  await openProject(page, example('zwei-subnetze'));
  await expect(page.locator('text.port').first()).toBeVisible();
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Ansicht', exact: true }).click();
  await page.getByRole('menu').getByRole('menuitemcheckbox', { name: /Schnittstellen an Kabeln/ }).click();
  await expect(page.locator('text.port')).toHaveCount(0);
  await page.keyboard.press('p');
  await expect(page.locator('text.port').first()).toBeVisible();
});

test('Lehrperson aus- und wieder einblenden', async ({ page }) => {
  await page.getByRole('button', { name: 'Demo-Netze …' }).click();
  await page.locator('li').filter({ hasText: 'DNAT' }).first().getByRole('button', { name: /Schritt für Schritt/ }).click();
  await page.getByRole('button', { name: /^Weiter ›/ }).click();
  await page.getByRole('button', { name: 'Ausblenden' }).click();
  await expect(page.locator('.tour .bubble')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lehrperson einblenden' }).click();
  await expect(page.locator('.tour')).toContainText('Schritt 2 von');
  await page.getByRole('button', { name: 'Führung beenden' }).click();
  await expect(page.locator('.tour')).toHaveCount(0);
  await menu(page, 'Hilfe', 'Lehrperson einblenden');
  await expect(page.locator('.tour')).toContainText('Schritt 2 von');
});

test('Automatisches Routing: Häkchen am Router, Ping über drei Router', async ({ page }) => {
  await openProject(page, example('automatisches-routing'));
  await page.locator('.device').filter({ hasText: 'Router 1' }).first().click();
  const auto = page.locator('.inspector').getByRole('checkbox', { name: /Automatisches Routing/ });
  await expect(auto).toBeChecked();
  await auto.uncheck();
  await expect(page.locator('.inspector').getByRole('radio', { name: 'Statisch' })).toBeChecked();
  await auto.check();
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: 'PC A, Rechner' }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const input = page.getByLabel('Befehl eingeben');
  await input.fill('ping 192.168.30.10');
  await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('Antwort von 192.168.30.10', { timeout: 15_000 });
});

test('Projektname wird zum Dateinamen; Hilfe lässt sich schliessen', async ({ page }) => {
  await page.getByLabel('Projektname').first().fill('Übung 02');
  await page.getByLabel('Projektname').first().press('Enter');
  await page.keyboard.press('Control+s');
  const dialog = page.getByRole('dialog', { name: 'Projekt speichern' });
  await expect(dialog.getByLabel('Projektname')).toHaveValue('Übung 02');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  expect((await download).suggestedFilename()).toBe('Uebung 02.json');
  await page.keyboard.press('F1');
  await expect(page.locator('aside.help')).toBeVisible();
  await page.locator('aside.help').getByRole('button', { name: 'Schliessen' }).click();
  await expect(page.locator('aside.help')).toHaveCount(0);
});

test('IPv6: SLAAC, Ping über den Router, IP-Version umschalten', async ({ page }) => {
  await openProject(page, example('ipv6-slaac'));
  const ipMode = page.getByRole('radiogroup', { name: 'IP-Version' });
  await expect(ipMode.getByRole('radio', { name: 'IPv6' })).toBeChecked();
  await page.getByRole('radio', { name: 'Simulation' }).click();
  // Erst das Router Advertisement abwarten (SLAAC), sonst hat der PC noch keine globale Adresse.
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'PC 1, Rechner' }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const input = page.getByLabel('Befehl eingeben');
  await input.fill('ping 2001:db8:b::100');
  await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('Antwort von 2001:db8:b::100', { timeout: 15_000 });
  await page.locator('.packets input[type="search"]').fill('ndp');
  await expect(page.locator('.packets')).toContainText('Neighbor Solicitation');
  await page.getByRole('radio', { name: 'Entwurf' }).click();
  await ipMode.getByRole('radio', { name: 'v4 + v6' }).click();
  await expect(ipMode.getByRole('radio', { name: 'v4 + v6' })).toBeChecked();
});

test('DS-Lite: Webseite über den IPv6-Tunnel', async ({ page }) => {
  await openProject(page, example('ds-lite'));
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'Notebook, Notebook' }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  await page.getByRole('tab', { name: 'Webbrowser' }).click();
  const url = page.locator('#browser-url');
  await url.fill('http://198.51.100.80/');
  await url.press('Enter');
  await expect(page.locator('.desktop')).toContainText('200 OK', { timeout: 15_000 });
});

test('Firewall: Regel hinzufügen, Webseite erlaubt, Ping blockiert', async ({ page }) => {
  await openProject(page, example('firewall'));
  await page.getByRole('button', { name: /^Firewall,/ }).click();
  await page.keyboard.press('e');
  const dialog = page.getByRole('dialog', { name: 'Firewall' });
  await dialog.getByRole('tab', { name: 'Firewall' }).click();
  await expect(dialog.locator('tr.rule')).toHaveCount(2);
  // Neue Regel: DNS (UDP 53) zum Webserver erlauben.
  await dialog.getByLabel('Protokoll').selectOption('udp');
  await dialog.getByLabel('Zielport').fill('53');
  await dialog.locator('tr.add').getByLabel('Ziel', { exact: true }).fill('203.0.113.80');
  await dialog.getByRole('button', { name: 'Regel hinzufügen' }).click();
  await expect(dialog.locator('tr.rule')).toHaveCount(3);
  await expect(dialog.locator('tr.rule').nth(2)).toContainText('UDP 53');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: /^Aussen,/ }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const input = page.getByLabel('Befehl eingeben');
  await input.fill('ping 192.168.1.10');
  await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('Zeitüberschreitung', { timeout: 15_000 });
  await page.getByRole('tab', { name: 'Webbrowser' }).click();
  const url = page.locator('#browser-url');
  await url.fill('http://203.0.113.80/');
  await url.press('Enter');
  await expect(page.locator('.desktop')).toContainText('200 OK', { timeout: 15_000 });
});

test('VPN: Tunnel steht, Ping durch den Tunnel, ESP in der Paketliste', async ({ page }) => {
  await openProject(page, example('vpn'));
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: /^PC Zürich,/ }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const input = page.getByLabel('Befehl eingeben');
  await input.fill('ping 192.168.2.20');
  await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('Antwort von 192.168.2.20', { timeout: 15_000 });
  await page.locator('.packets input[type="search"]').fill('vpn');
  await expect(page.locator('.packets')).toContainText('IKE_AUTH');
  await expect(page.locator('.packets')).toContainText('ESP (verschlüsselt)');
});

test('Modul 117: Übung aus der Reihe starten', async ({ page }) => {
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  const catalog = page.getByRole('dialog');
  await catalog.getByRole('tab', { name: /M117/ }).click();
  await expect(catalog.locator('li')).toHaveCount(10);
  await expect(catalog).toContainText('Arbeitsblatt: M06C_M117_UE03_Router01.pdf');
  await catalog.locator('li').filter({ hasText: 'Auftrag 1: Ein Netz mit zwei Switches' }).getByRole('button', { name: 'Starten' }).click();
  await expect(page.locator('.tasks')).toContainText('PC01 erreicht PC06');
});

test('Prüfung: erstellen mit Plätzen, Platz wählen, gesperrt, abgeben, beenden, mit Schlüssel auswerten', async ({ page }) => {
  // Lehrperson: drei Plätze, Prüfungsdatei und Schlüssel.
  await menu(page, 'Werkzeuge', 'Prüfung erstellen …');
  const exam = page.getByRole('dialog', { name: /Prüfung erstellen/ });
  await exam.getByLabel('Plätze').fill('3');
  await expect(exam.locator('table.list tbody tr')).toHaveCount(3);
  const code = await exam.getByLabel('Code zum Beenden').inputValue();
  await exam.getByRole('button', { name: 'Erstellen' }).click();
  await expect(exam).toContainText(`Code zum Beenden des Prüfungsmodus: ${code}`);
  const learnerDl = page.waitForEvent('download');
  await exam.getByRole('button', { name: /Prüfungsdatei speichern/ }).click();
  const learner = await (await learnerDl).path();
  const keyDl = page.waitForEvent('download');
  await exam.getByRole('button', { name: /Schlüssel speichern/ }).click();
  const key = await (await keyDl).path();
  await exam.getByRole('button', { name: 'Schliessen' }).click();
  // Lernende: Datei öffnen, Platz wählen.
  const chooser = page.waitForEvent('filechooser');
  await menu(page, 'Datei', /^Öffnen/);
  await (await chooser).setFiles(learner);
  const start = page.getByRole('dialog', { name: /Varianten/ });
  await start.getByLabel('Dein Platz').selectOption('02');
  await start.getByRole('button', { name: 'Prüfung beginnen' }).click();
  await expect(page.locator('.exam-banner')).toContainText('Platz 02');
  await expect(page.locator('.tasks')).toContainText('Punkteraster');
  await expect(page.locator('.tasks')).not.toContainText('Aufgaben-Katalog');
  await expect(page.locator('.tasks').getByRole('button', { name: 'Prüfen' })).toHaveCount(0);
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Werkzeuge', exact: true }).click();
  await expect(page.getByRole('menu')).not.toContainText('Prüfung erstellen');
  await page.keyboard.press('Escape');
  // Abgeben = speichern.
  await page.keyboard.press('Control+s');
  const saveDl = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Projekt speichern' }).locator('.primary').click();
  const submission = await (await saveDl).path();
  // Beenden nur mit Code.
  await page.locator('.exam-banner').getByRole('button', { name: 'Prüfung beenden' }).click();
  const end = page.getByRole('dialog', { name: 'Prüfung beenden' });
  await end.getByLabel('Code der Lehrperson').fill('FALSCH');
  await end.locator('.primary').click();
  await expect(end).toContainText('Der Code stimmt nicht');
  await end.getByLabel('Code der Lehrperson').fill(code.toLowerCase());
  await end.locator('.primary').click();
  await expect(page.locator('.exam-banner')).toHaveCount(0);
  // Auswertung mit Schlüssel.
  await menu(page, 'Werkzeuge', 'Aufgabe prüfen …');
  const review = page.getByRole('dialog', { name: /Abgaben auswerten/ });
  const keyChooser = page.waitForEvent('filechooser');
  await review.getByRole('button', { name: /Prüfungsschlüssel laden/ }).click();
  await (await keyChooser).setFiles(key);
  await review.locator('input[type="file"]').setInputFiles([submission]);
  await expect(review.locator('tbody tr')).toHaveCount(1);
  await expect(review.locator('tbody tr td').first()).toHaveText('02');
  await expect(review.locator('tbody tr')).toContainText('1.0');
});

test('Doppelte MAC: Warnung, MAC ändern behebt sie; Schritt zurück und Zurücksetzen', async ({ page }) => {
  await openProject(page, example('doppelte-mac'));
  await page.getByRole('button', { name: 'Notebook, Notebook' }).click();
  const props = page.getByRole('complementary');
  await expect(props).toContainText('eth0');
  await expect(props).toContainText('02:00:00:00:03:00');
  await expect(props.getByRole('alert')).toContainText('zweimal');
  await props.getByRole('button', { name: 'ändern' }).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('02-00-00-00-04-00');
  await page.keyboard.press('Enter');
  await expect(props).toContainText('02:00:00:00:04:00');
  await expect(props.getByText(/zweimal/)).toHaveCount(0);

  await page.keyboard.press('m');
  await page.keyboard.press('Space');
  // Die Paketliste kann PC 1 verdecken: per Tastatur auswählen.
  await page.getByRole('button', { name: 'PC 1, Rechner' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const input = page.getByLabel('Befehl eingeben');
  await input.fill('ping 192.168.1.11');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Desktop schliessen' }).click();
  for (let i = 0; i < 8; i++) await page.locator('.controls').getByRole('button', { name: /Einzelschritt/ }).click();
  const rows = page.locator('.packets tbody tr');
  const forward = await rows.count();
  expect(forward).toBeGreaterThan(0);
  await page.locator('.controls').getByRole('button', { name: /Schritt zurück/ }).click();
  await page.locator('.controls').getByRole('button', { name: /Schritt zurück/ }).click();
  await page.locator('.controls').getByRole('button', { name: /Zurücksetzen/ }).click();
  await expect(page.locator('.controls')).toContainText('0.000');
  await expect(rows).toHaveCount(0);
});

test('IPv6 auf dem Layer-3-Switch: SVIs mit IPv6-Adresse, DHCPv6 und DNS-Server', async ({ page }) => {
  await page.getByRole('button', { name: 'Demo-Netze …' }).click();
  await page.locator('li').filter({ hasText: 'IPv6 auf dem Layer-3-Switch' }).getByRole('button', { name: /Schritt für Schritt/ }).click();
  const tour = page.getByRole('dialog', { name: 'IPv6 auf dem Layer-3-Switch' });
  await expect(tour).toContainText('Schritt 1 von 6');
  const core = page.getByRole('dialog', { name: 'Core' });
  await expect(core.getByLabel('IPv6-Adresse von VLAN 20')).toHaveValue('2001:db8:20::1/64');
  await expect(core.getByLabel(/IPv6-DNS-Server für das Netz an VLAN 10/)).toHaveValue('2001:db8:99::10');
  await expect(core).toContainText('2001:db8:99::1/64');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await tour.getByRole('button', { name: 'Führung beenden' }).click();
});

test('OSPFv3: Anschlüsse statt Netze im Reiter Routing', async ({ page }) => {
  await page.getByRole('button', { name: 'Demo-Netze …' }).click();
  await page.locator('li').filter({ hasText: 'OSPFv3 für IPv6' }).getByRole('button', { name: /Schritt für Schritt/ }).click();
  const tour = page.getByRole('dialog', { name: 'OSPFv3 für IPv6' });
  const r1 = page.getByRole('dialog', { name: 'R1' });
  await expect(r1.getByText('OSPFv3 (IPv6)')).toBeVisible();
  await expect(r1.getByLabel('OSPFv3 auf eth1')).toBeChecked();
  await expect(r1.getByLabel('Area von eth1')).toHaveValue('0');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await tour.getByRole('button', { name: 'Führung beenden' }).click();
});

test('Modul 129: Reiter, Übung mit Frage starten', async ({ page }) => {
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  const catalog = page.getByRole('dialog');
  await catalog.getByRole('tab', { name: /M129/ }).click();
  await expect(catalog.getByRole('tab', { name: /M129/ })).toHaveAttribute('aria-selected', 'true');
  await expect(catalog.locator('li')).toHaveCount(15);
  await expect(catalog).toContainText('Modul 129 (Subnetting, statisches und dynamisches Routing, Protokollanalyse)');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await catalog.locator('li').filter({ hasText: 'Auftrag 1: ICMP und TTL' }).getByRole('button', { name: 'Starten' }).click();
  await expect(page.locator('.tasks')).toContainText('Welche TTL hat der Echo Request');
});

test('Grosse Aufgabe: eigenes Fenster mit Gliederung', async ({ page }) => {
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  const catalog = page.getByRole('dialog');
  await catalog.getByRole('tab', { name: /M129/ }).click();
  await catalog.locator('li').filter({ hasText: 'Drei Router statisch' }).first().getByRole('button', { name: 'Starten' }).click();
  const win = page.getByRole('dialog', { name: 'Aufgabe' });
  await expect(win).toBeVisible();
  await expect(win.locator('li').filter({ hasText: 'Router2: eth0' })).toBeVisible();
  await expect(win.locator('strong').filter({ hasText: 'Router-Adressen' })).toBeVisible();
  await expect(win.locator('code').filter({ hasText: 'copy running-config startup-config' })).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.keyboard.press('Escape');
  await expect(win).toBeHidden();
  await page.locator('.tasks').getByRole('button', { name: /Gross anzeigen/ }).click();
  await expect(win).toBeVisible();
});

test('Firewall als Gerät und ACL am Switch im Formular', async ({ page }) => {
  await page.getByRole('button', { name: 'P2' }).click();
  await page.getByRole('dialog', { name: 'Funktionsumfang' }).getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');
  await shop(page, 'Router', /^Firewall \(4 Interfaces\)/);
  await page.keyboard.press('e');
  const fw = page.getByRole('dialog', { name: 'Firewall' });
  await fw.getByRole('tab', { name: 'Firewall' }).click();
  await expect(fw.locator('tr.rule').filter({ hasText: 'eth1 (LAN)' })).toBeVisible();
  await expect(fw.getByRole('radio', { name: 'Verbieten' })).toBeChecked();
  await fw.getByRole('button', { name: /Schliessen/ }).first().click();

  await shop(page, 'Switches', /^Switch 8 Port(?!,)/);
  await page.keyboard.press('e');
  const sw = page.getByRole('dialog', { name: 'Switch' });
  await sw.getByRole('tab', { name: 'ACL' }).click();
  await sw.getByLabel('Neue Zugriffsliste').fill('GAESTE');
  await sw.getByRole('button', { name: 'Anlegen' }).click();
  await sw.getByLabel('Ziel', { exact: true }).fill('192.168.10.80');
  await sw.getByRole('button', { name: 'Regel zu GAESTE hinzufügen' }).click();
  await expect(sw.locator('tr.rule').filter({ hasText: '192.168.10.80' })).toContainText('Erlauben (permit)');
  await sw.getByRole('combobox', { name: 'Port 1' }).selectOption('GAESTE');
  await expect(sw).toContainText('an Port 1');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});

test('ACL am Router: Standard-Liste anlegen und ausgehend zuweisen', async ({ page }) => {
  await page.getByRole('button', { name: 'P2' }).click();
  await page.getByRole('dialog', { name: 'Funktionsumfang' }).getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');
  await shop(page, 'Router', /^Router \(2 Interfaces\)/);
  await page.keyboard.press('e');
  const r = page.getByRole('dialog', { name: 'Router' });
  await r.getByRole('tab', { name: 'ACL' }).click();
  await r.getByLabel('Neue Zugriffsliste').fill('10');
  await r.getByRole('button', { name: 'Anlegen' }).click();
  await expect(r.locator('.list header')).toContainText('Standard');
  await r.getByLabel('Quelle', { exact: true }).fill('192.168.1.0/24');
  await r.getByRole('button', { name: 'Regel zu 10 hinzufügen' }).click();
  await expect(r.locator('tr.rule').filter({ hasText: '192.168.1.0/24' })).toContainText('Erlauben (permit)');
  await r.getByRole('combobox', { name: /eth1.* out/ }).selectOption('10');
  await expect(r).toContainText(/an eth1.* out/);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});

test('Textfeld (Bereich) mit gegliedertem Text', async ({ page }) => {
  await shop(page, 'Bereiche', /^Textfeld/);
  const canvas = page.getByRole('application');
  await expect(canvas).toContainText('Notiz 1');
  const text = page.locator('.inspector').getByLabel('Text', { exact: true });
  await text.fill('Auftrag für die Klasse\n\n- Router konfigurieren\n- **Ping** an 192.168.1.1');
  await text.press('Tab');
  await expect(canvas.locator('foreignObject li').filter({ hasText: 'Router konfigurieren' })).toBeVisible();
  await expect(canvas.locator('foreignObject strong')).toHaveText('Ping');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});

test('Aufgaben mit KI nur in der Webversion nach Admin-Anmeldung, offline nicht im Menü', async ({ page }) => {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Werkzeuge', exact: true }).click();
  const tools = page.getByRole('menu');
  await expect(tools.getByRole('menuitem', { name: /^Als Prüfung speichern/ })).toBeVisible();
  await expect(tools.getByRole('menuitem', { name: /Aufgaben mit KI/ })).toHaveCount(0);
});

test('Aufgabe öffnet in leerem Projekt: Rückfrage bei vorhandenem Aufbau, Abbrechen behält ihn', async ({ page }) => {
  await openProject(page, example('automatisches-routing'));
  await expect(page.locator('.device').filter({ hasText: 'Router 1' })).toHaveCount(1);
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  const catalog = page.getByRole('dialog');
  await catalog.getByRole('tab', { name: /M117/ }).click();
  const entry = catalog.locator('li').filter({ hasText: 'Auftrag 1: Ein Netz mit zwei Switches' });
  await entry.getByRole('button', { name: 'Starten' }).click();
  const ask = catalog.getByRole('alertdialog');
  await expect(ask).toContainText('öffnet in einem leeren Projekt');
  // Abbrechen: nichts geändert.
  await ask.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.locator('.device').filter({ hasText: 'Router 1' })).toHaveCount(1);
  // Speichern und öffnen: Datei wird heruntergeladen, der alte Aufbau ist weg.
  await entry.getByRole('button', { name: 'Starten' }).click();
  const download = page.waitForEvent('download');
  await ask.getByRole('button', { name: 'Speichern und öffnen' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
  await expect(page.locator('.tasks')).toContainText('PC01 erreicht PC06');
  await expect(page.locator('.device').filter({ hasText: 'Router 1' })).toHaveCount(0);
});

test('Router: Der Anschluss, dessen Adresse man bearbeitet, ist auf der Zeichenfläche hervorgehoben', async ({ page }) => {
  await openProject(page, example('automatisches-routing'));
  await page.locator('.device').filter({ hasText: 'Router 1' }).first().click();
  await expect(page.locator('.focus-ring')).toHaveCount(0);
  await page.locator('.inspector form.iface').first().getByRole('textbox').first().focus();
  await expect(page.locator('.focus-ring')).toHaveCount(1);
  await expect(page.locator('.inspector form.iface.focused')).toHaveCount(1);
  await page.locator('.inspector form.iface').nth(1).getByRole('textbox').first().focus();
  await expect(page.locator('.inspector form.iface.focused')).toHaveCount(1);
  await expect(page.locator('.inspector form.iface').nth(1)).toHaveClass(/focused/);
});

test('MAC-Tabelle heisst auch SAT', async ({ page }) => {
  await openProject(page, example('arp-ping'));
  await page.locator('.device').filter({ hasText: /Switch/ }).first().click();
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await expect(page.locator('body')).toContainText('MAC-Tabelle (SAT)');
});

test('Netzscanner installieren und scannen; Dauerping läuft bis Stopp', async ({ page }) => {
  test.setTimeout(90_000);
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  const catalog = page.getByRole('dialog');
  await catalog.getByRole('tab', { name: /M129/ }).click();
  await catalog.locator('li').filter({ hasText: 'Auftrag 4: Netzscan' }).getByRole('button', { name: 'Starten' }).click();
  const taskWindow = page.getByRole('dialog', { name: 'Aufgabe', exact: true });
  if (await taskWindow.isVisible().catch(() => false)) await taskWindow.getByRole('button', { name: /schliessen/i }).first().click();
  await page.getByRole('radio', { name: 'Simulation' }).click();
  // PC W11 hat den Netzscanner schon.
  const openDesktop = async (name: RegExp) => {
    await page.getByRole('button', { name }).click();
    await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  };
  await openDesktop(/^PC W11,/);
  const desktop = page.getByRole('dialog', { name: 'Desktop von PC W11' });
  await desktop.getByRole('tab', { name: 'Netzscanner' }).click();
  await page.waitForTimeout(6000);
  await desktop.getByLabel(/Ziel/).fill('192.168.1.0/24');
  await desktop.getByRole('button', { name: 'Scannen' }).click();
  await expect(desktop.locator('.hosts')).toContainText('192.168.1.100', { timeout: 40_000 });
  await expect(desktop.locator('.status')).toContainText('Fertig: 4 von 254', { timeout: 40_000 });
  await expect(desktop.locator('.hosts li').filter({ hasText: '192.168.1.100' })).toContainText('http');
  await page.screenshot({ path: 'test-results/scanner.png' });
  await desktop.getByLabel(/Ziel/).fill('x');
  await desktop.getByRole('button', { name: 'Scannen' }).click();
  await expect(desktop.getByRole('alert')).toContainText('Ziel nicht verstanden');
  // Dauerping mit Stopp.
  await desktop.getByRole('tab', { name: 'Befehlszeile' }).click();
  const input = desktop.getByLabel('Befehl eingeben');
  await input.fill('ping -t 192.168.1.1');
  await input.press('Enter');
  await expect(desktop.locator('.good').nth(4)).toBeVisible({ timeout: 15_000 });
  await desktop.getByRole('button', { name: 'Stopp' }).click();
  await expect(desktop.getByRole('log')).toContainText('Ping-Statistik');
  await expect(desktop.getByRole('button', { name: 'Stopp' })).toHaveCount(0);
  await input.fill('ping -n 1 -i 1 198.51.100.10');
  await input.press('Enter');
  await expect(desktop.getByRole('log')).toContainText('senkte sie auf 0');
  // Auf einem anderen Gerät zuerst installieren.
  await desktop.getByRole('button', { name: 'Desktop schliessen' }).click();
  await openDesktop(/^Server Intranet,/);
  const server = page.getByRole('dialog', { name: 'Desktop von Server Intranet' });
  await expect(server.getByRole('tab', { name: 'Netzscanner' })).toHaveCount(0);
  await server.getByRole('tab', { name: 'Programme' }).click();
  await server.getByRole('button', { name: 'Installieren' }).click();
  await server.getByRole('button', { name: 'Öffnen' }).click();
  await expect(server.getByRole('button', { name: 'Scannen' })).toBeVisible();
});

test('Angreifer: Abschnitt ragt nie über die Eigenschaften hinaus, auch bei schmaler Leiste und auf Englisch', async ({ page }) => {
  /** Grösster Überstand eines Elements über den rechten Rand des Bereichs. */
  const overflow = (selector: string) =>
    page.locator(selector).first().evaluate((box) => Math.max(box.scrollWidth - box.clientWidth, ...[...box.querySelectorAll('*')].map((e) => Math.round(e.getBoundingClientRect().right - box.getBoundingClientRect().right))));
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  await page.getByRole('dialog').locator('li').filter({ hasText: 'Wer gibt sich als Gateway aus?' }).getByRole('button', { name: 'Starten' }).click();
  const task = page.getByRole('dialog', { name: 'Aufgabe', exact: true });
  if (await task.isVisible().catch(() => false)) await task.getByRole('button', { name: /schliessen/i }).first().click();
  await page.getByRole('button', { name: /^Angreifer,/ }).click();
  await expect(page.locator('.inspector .attacker')).toBeVisible();
  for (const width of [1600, 1280, 1000]) {
    await page.setViewportSize({ width, height: 800 });
    for (const kind of ['arpSpoof', 'synFlood', 'portScan', 'sshGuess']) {
      await page.locator('.attacker select').selectOption(kind);
      expect(await overflow('.inspector'), `${width} ${kind}`).toBeLessThanOrEqual(1);
    }
  }
  await page.locator('.attacker select').selectOption('arpSpoof');
  // Desktop-Fenster «Sicherheit» vom schmalsten an.
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: 'Alles zeigen' }).click();
  await page.getByRole('button', { name: /^PC 1,/ }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const desktop = page.getByRole('dialog', { name: 'Desktop von PC 1' });
  await desktop.getByRole('tab', { name: 'Sicherheit' }).click();
  await expect(desktop.locator('.security li').first()).toContainText('ARP-Spoofing?', { timeout: 15_000 });
  for (const width of [320, 420, 620]) {
    await desktop.evaluate((e, w) => ((e as HTMLElement).style.width = `${w}px`), width);
    expect(await overflow('.desktop .security'), `Sicherheit ${width}`).toBeLessThanOrEqual(1);
  }
});

test('VRRP im Reiter Redundanz: Master in der Simulation', async ({ page }) => {
  // Die Wahl dauert gut 3,5 s Simulationszeit; auf langsamen Rechnern läuft die Simulation langsamer.
  test.setTimeout(90_000);
  await openProject(page, example('vrrp'));
  // Zuerst in die Simulation: Auf schmalen Bildschirmen verdeckt das Gerätefenster sonst den Umschalter.
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: 'Alles zeigen' }).click();
  await page.getByRole('button', { name: 'Router 1, Vermittlungsrechner' }).click();
  await page.keyboard.press('e');
  const r1 = page.getByRole('dialog', { name: 'Router 1' });
  await r1.getByRole('tab', { name: 'Redundanz' }).click();
  await expect(r1.getByRole('textbox', { name: 'Virtuelle Adresse' }).first()).toHaveValue('192.168.1.1');
  await expect(r1.locator('.state.master').first()).toBeVisible({ timeout: 60_000 });
});

test('Load Balancer: Dienst mit Verfahren und drei Servern', async ({ page }) => {
  await openProject(page, example('loadbalancer'));
  await page.getByRole('button', { name: 'Alles zeigen' }).click();
  await page.getByRole('button', { name: 'Load Balancer, Server' }).click();
  await page.keyboard.press('e');
  const lb = page.getByRole('dialog', { name: 'Load Balancer' });
  await lb.getByRole('tab', { name: 'Dienste' }).click();
  await lb.getByRole('tab', { name: /^Load Balancer/ }).click();
  await expect(lb.getByRole('combobox', { name: /Verfahren/ })).toHaveValue('roundRobin');
  await expect(lb.locator('td.mono')).toHaveCount(3);
});

test('Dienste als Reiter: Einschalten lässt den Reiter stehen, die Wahl wird gespeichert', async ({ page }) => {
  await openProject(page, example('loadbalancer'));
  await page.getByRole('button', { name: 'Alles zeigen' }).click();
  await page.getByRole('button', { name: 'Load Balancer, Server' }).click();
  await page.keyboard.press('e');
  const lb = page.getByRole('dialog', { name: 'Load Balancer' });
  await lb.getByRole('tab', { name: 'Dienste' }).click();
  const dns = lb.getByRole('tab', { name: /^DNS-Server/ });
  await dns.click();
  await expect(dns).toHaveAttribute('aria-selected', 'true');
  await lb.getByRole('checkbox', { name: 'DNS-Server-Dienst auf diesem Rechner' }).check();
  await expect(dns).toHaveAttribute('aria-selected', 'true');
  await expect(dns).toContainText('(aktiv)');
  expect(await page.evaluate(() => localStorage.getItem('netzwerk-simulator.serviceTab'))).toBe('dns');
});

test('IPv6-Routen: sortiert nach Präfix (::/0 unten) und bearbeitbar', async ({ page }) => {
  await openProject(page, example('ipv6-slaac'));
  await page.getByRole('button', { name: /^Router,/ }).click();
  await page.keyboard.press('e');
  const dialog = page.getByRole('dialog', { name: 'Router' });
  await dialog.getByRole('tab', { name: 'Routing' }).click();
  const table = dialog.locator('h3', { hasText: 'IPv6-Routen' }).locator('xpath=following-sibling::form[1]');
  const add = async (net: string, via: string) => {
    await table.getByLabel('Ziel').fill(net);
    await table.getByLabel('Gateway').fill(via);
    await table.getByRole('button', { name: 'Route hinzufügen' }).click();
  };
  await add('::/0', '2001:db8:a::fe');
  await add('2001:db8:c::/64', '2001:db8:a::2');
  const dest = table.locator('tbody tr:not(.add) td:nth-child(2)');
  await expect(dest.last()).toHaveText('::/0');
  await table.locator('tr', { hasText: '2001:db8:c::/64' }).getByRole('button', { name: 'Route bearbeiten' }).click();
  await table.getByLabel('Ziel').fill('2001:db8:d::/64');
  await table.getByRole('button', { name: 'Änderung übernehmen' }).click();
  await expect(table).toContainText('2001:db8:d::/64');
  await expect(table).not.toContainText('2001:db8:c::/64');
});

test('Aufgabenfenster loslösen: eigenes Fenster, live verbunden, zurück ins Hauptfenster', async ({ page, context }) => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Datei', exact: true }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: /^Öffnen/ }).click();
  await (await chooser).setFiles('docs/aufgaben/zwei-subnetze.json');
  // Grosse Aufgabe (9 Ziele): Das Fenster öffnet sich kurz nach dem Laden von selbst. Darauf warten
  // statt «Gross anzeigen» zu klicken (sonst schliesst der Klick ein gerade aufgegangenes Fenster).
  await expect(page.locator('.task-window')).toHaveCount(1);
  const popup = context.waitForEvent('page');
  await page.locator('.task-window').getByRole('button', { name: /Loslösen/ }).click();
  const win = await popup;
  await expect(win.locator('.task-body h3')).toHaveText('Netz mit zwei Subnetzen aufbauen');
  await expect(page.locator('.task-window')).toHaveCount(0);
  // Stile sind da (Einzeldatei mit CSP): Ziele als Karten, nicht ungestaltet.
  await win.getByRole('button', { name: /^Prüfen/ }).first().click();
  await expect(win.locator('.task-body ol.goals > li').first()).toContainText('✗');
  expect(await win.locator('.popout').evaluate((el) => getComputedStyle(el).display)).toBe('flex');
  // «gross» im Hauptfenster öffnet kein zweites Fenster
  await page.locator('button.enlarge').click();
  await expect(page.locator('.task-window')).toHaveCount(0);
  // Der Knopf schliesst sein eigenes Fenster. Geht es zu, bevor Playwright den Klick abgeschlossen
  // meldet, wirft click() «Target … closed»: Das ist hier das erwartete Ergebnis, andere Fehler nicht.
  const closed = win.waitForEvent('close');
  await win
    .getByRole('button', { name: /Zurück ins Hauptfenster/ })
    .click()
    .catch((error: Error) => {
      if (!/closed/i.test(error.message)) throw error;
    });
  await closed;
  await expect(page.locator('.task-window')).toHaveCount(1);
  expect(win.isClosed()).toBe(true);
});

test('Routing-Art: Fenster «Erweitert → Routing» nimmt den Eigenschaften das Häkchen nicht weg', async ({ page }) => {
  await openProject(page, example('statische-routen'));
  await page.locator('.device').filter({ hasText: 'Router 1' }).first().click();
  const side = page.locator('aside.inspector .routing-mode');
  await expect(side.getByRole('radio', { name: 'Statisch' })).toBeChecked();
  await side.getByRole('button', { name: /Routen und Protokolle einrichten/ }).click();
  const win = page.locator('.device-window .routing-mode');
  await expect(win.getByRole('radio', { name: 'Statisch' })).toBeChecked();
  // Beide Formulare zeigen gleichzeitig den richtigen Stand (früher eine gemeinsame Radiogruppe).
  await expect(side.getByRole('radio', { name: 'Statisch' })).toBeChecked();
});

test('Betrieb: NTP im Reiter «Betrieb» stellt die Uhr des Routers', async ({ page }) => {
  test.setTimeout(90_000);
  await openProject(page, example('ntp'));
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: 'Alles zeigen' }).click();
  await page.getByRole('button', { name: 'Router, Vermittlungsrechner' }).click();
  await page.keyboard.press('e');
  const router = page.getByRole('dialog', { name: 'Router' });
  await router.getByRole('tab', { name: 'Betrieb' }).click();
  await expect(router.getByRole('textbox', { name: 'Zeitserver' })).toHaveValue('192.168.10.10');
  await expect(router.getByText(/synchronisiert \(Stratum 2\)/)).toBeVisible({ timeout: 60_000 });
});

test('Datensicherung: Sicherung erscheint beim Sicherungsserver', async ({ page }) => {
  test.setTimeout(90_000);
  await openProject(page, example('datensicherung'));
  await page.getByRole('radio', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: 'Alles zeigen' }).click();
  await page.getByRole('button', { name: 'Sicherungsserver, Server' }).click();
  await page.keyboard.press('e');
  const backup = page.getByRole('dialog', { name: 'Sicherungsserver' });
  await backup.getByRole('tab', { name: 'Dienste' }).click();
  await backup.getByRole('tab', { name: /^Datensicherung/ }).click();
  await expect(backup.locator('td code').first()).toContainText('Webserver', { timeout: 60_000 });
});

test('WLAN-Controller: WLANs im Fenster, Access Points treten in der Simulation bei, Clients im VLAN', async ({ page }) => {
  test.setTimeout(60_000);
  await openProject(page, example('wlan-controller'));
  await page.getByRole('button', { name: /^AP 1,/ }).click();
  await expect(page.getByRole('radio', { name: 'Controller' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: /^WLC,/ }).click();
  await page.keyboard.press('e');
  const dialog = page.getByRole('dialog', { name: 'WLC' });
  await dialog.getByRole('tab', { name: 'WLANs' }).click();
  await expect(dialog.locator('table')).toContainText('Gäste');
  await dialog.getByRole('tab', { name: 'Access Points' }).click();
  // Das Fenster liegt über der Umschaltung: per Ereignis wechseln, Fenster bleibt offen.
  await page.getByRole('radio', { name: 'Simulation' }).dispatchEvent('click');
  await expect(dialog.getByRole('cell', { name: 'In Betrieb' })).toHaveCount(3, { timeout: 20_000 });
  await dialog.getByRole('tab', { name: 'Clients' }).click();
  await expect(dialog.locator('table')).toContainText('Gast-Notebook', { timeout: 20_000 });
  await expect(dialog.locator('table')).toContainText('10.0.30.');
});
