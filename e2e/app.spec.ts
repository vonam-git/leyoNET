import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const example = (name: string) => `docs/beispiele/${name}.json`;
const task = (name: string) => `docs/aufgaben/${name}.json`;

/** Menü der Menüleiste öffnen und einen Eintrag wählen. */
async function menu(page: Page, top: string, entry: string | RegExp) {
  await page.getByRole('menubar').getByRole('menuitem', { name: top, exact: true }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: entry }).click();
}

/** Öffnet ein Projekt über «Datei → Öffnen …». */
async function openProject(page: Page, file: string) {
  const chooser = page.waitForEvent('filechooser');
  await menu(page, 'Datei', /^Öffnen/);
  await (await chooser).setFiles(file);
  await expect(page.locator('.toast').last()).toContainText('geladen');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('lädt ohne eine einzige Netzwerkanfrage ausser der Seite selbst', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.reload();
  await expect(page.getByRole('menubar')).toBeVisible();
  expect(requests).toEqual(['http://localhost:4174/']);
});

test('Startmeldung verschwindet, sobald das Programm läuft', async ({ page }) => {
  await expect(page.getByRole('menubar')).toBeVisible();
  await expect(page.locator('#boot')).toHaveCount(0);
});

test('zeigt statt einer weissen Seite einen Hinweis, wenn Skripte blockiert sind', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('#boot')).toContainText('startet das Programm nicht');
  await context.close();
});

test('die Seite selbst scrollt nie, die App füllt das Fenster (auch kleines Fenster, Rauszoomen)', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 520 });
  await page.evaluate(() => {
    window.scrollTo(0, 600);
    document.scrollingElement!.scrollTop = 600;
  });
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(0);
  const box = await page.locator('.app').boundingBox();
  expect(box?.y).toBe(0);
  expect(Math.round(box!.height)).toBe(520);
});

test('startet leer im Entwurf', async ({ page }) => {
  await expect(page.getByRole('radio', { name: 'Entwurf' })).toBeChecked();
  await expect(page.getByRole('application').getByRole('button')).toHaveCount(0);
});

test('Gerät aus dem Shop holen und rückgängig machen', async ({ page }) => {
  await page.getByRole('button', { name: 'Endgeräte' }).click();
  await page.getByRole('dialog', { name: 'Endgeräte' }).getByRole('button', { name: /^Desktop-PC/ }).click();
  const pc = page.getByRole('application').getByRole('button', { name: /^PC 1,/ });
  await expect(pc).toBeVisible();
  await expect(page.getByRole('button', { name: /^CHF / })).toHaveText(/1.100/);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(pc).toHaveCount(0);
});

test('unmanaged Switch aus dem Shop: günstig, ohne Konsole, umstellbar auf managed', async ({ page }) => {
  await page.getByRole('button', { name: 'Switches' }).click();
  await page.getByRole('dialog', { name: 'Switches' }).getByRole('button', { name: /^Switch 8 Port, unmanaged/ }).click();
  const sw = page.getByRole('application').getByRole('button', { name: /^Switch 1,/ });
  await expect(sw).toBeVisible();
  await expect(page.getByRole('button', { name: /^CHF / })).toHaveText(/63/);
  await expect(page.getByText('Switch (unmanaged)').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Befehlszeile/ })).toHaveCount(0);
  await sw.dblclick();
  const win = page.getByRole('dialog', { name: /Switch 1/ });
  await expect(win.getByRole('tab', { name: 'VLAN & STP' })).toHaveCount(0);
  await win.getByLabel('Managed (mit Verwaltung)').check();
  await expect(win.getByRole('tab', { name: 'VLAN & STP' })).toBeVisible();
});

test('Ping über einen Router in der Simulation, mit Filter und OSI-Ansicht', async ({ page }) => {
  await openProject(page, example('zwei-subnetze'));
  await page.keyboard.press('m');
  await expect(page.getByRole('radio', { name: 'Simulation' })).toBeChecked();
  await page.getByRole('button', { name: 'PC 1, Rechner' }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const input = page.getByLabel('Befehl eingeben');
  await input.fill('ping 192.168.2.10');
  await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('Antwort von 192.168.2.10', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Desktop schliessen' }).click();

  const packets = page.locator('.packets');
  await packets.getByRole('searchbox').fill('icmp and ip.dst == 192.168.2.10');
  await expect(packets.locator('tbody tr').first()).toContainText('ICMP');
  await expect(packets.locator('tbody')).not.toContainText('ARP');
  // Weiterleitungen durch den Switch: ausgeblendet, eingeschaltet zusätzliche Zeilen.
  const once = await packets.locator('tbody tr').count();
  await packets.getByLabel('Jedes Paket nur einmal').uncheck();
  await expect.poll(() => packets.locator('tbody tr').count()).toBeGreaterThan(once);
  await packets.getByLabel('Jedes Paket nur einmal').check();
  await packets.locator('tbody tr').first().click();
  const details = page.locator('.details');
  await expect(details).toContainText('Vermittlung');
  await expect(details).toContainText('IPv4');
  // Fehlerhafter Filter wird gemeldet.
  await packets.getByRole('searchbox').fill('icmp and (');
  await expect(packets.getByRole('status')).toContainText('Filter');
});

test('Aufgabe prüfen', async ({ page }) => {
  await openProject(page, task('zwei-subnetze-loesung'));
  // Mit neun Zielen öffnet sich die Aufgabe zusätzlich im grossen Fenster.
  const win = page.getByRole('dialog', { name: 'Aufgabe' });
  await win.getByRole('button', { name: 'Prüfen' }).click();
  // Das letzte Ziel verlangt einen selbst gesendeten Ping.
  await expect(win.getByRole('status').filter({ hasText: 'Zielen erfüllt' })).toHaveText('8 von 9 Zielen erfüllt.');
  await expect(page.locator('.tasks').getByRole('status').filter({ hasText: 'Zielen erfüllt' })).toHaveText('8 von 9 Zielen erfüllt.');
});

test('Abgaben mehrerer Lernender auswerten', async ({ page }) => {
  await page.getByRole('button', { name: 'Abgaben auswerten …' }).click();
  const dialog = page.getByRole('dialog', { name: 'Abgaben auswerten' });
  await dialog.locator('input[type=file]').setInputFiles([task('zwei-subnetze-loesung'), task('zwei-subnetze')]);
  await expect(dialog.getByRole('row', { name: /zwei-subnetze-loesung\.json/ })).toContainText('8/8');
  await expect(dialog.getByRole('row', { name: /^zwei-subnetze\.json/ })).toContainText('0/8');
  // Gewählte Abgabe: ganze Zeile markiert, Platzspalte bleibt beim seitlichen Scrollen stehen.
  const first = dialog.getByRole('row', { name: /zwei-subnetze-loesung\.json/ });
  await first.locator('td.goal button').nth(3).click();
  await expect(first).toHaveClass(/active/);
  await expect(first).toHaveAttribute('aria-current', 'true');
  await expect(dialog.getByRole('row', { name: /^zwei-subnetze\.json/ })).not.toHaveClass(/active/);
  await expect(first.locator('th')).toHaveCSS('position', 'sticky');
  // Vergleich wie bei git: erfüllte Abgabe ohne Abweichungen, leere Abgabe mit − und +.
  const diff = dialog.getByRole('region', { name: 'Vergleich: abgegeben – erwartet' });
  await diff.getByLabel('Nur Abweichungen').check();
  await expect(diff).toContainText('keine Abweichungen');
  await dialog.getByRole('row', { name: /^zwei-subnetze\.json/ }).getByRole('button', { name: 'zwei-subnetze.json' }).click();
  await expect(diff.locator('.line.del').first()).toContainText('abgegeben:');
  await expect(diff.locator('.line.add').first()).toContainText('erwartet:');
  await diff.locator('.goal .head').nth(1).click();
  await expect(dialog.getByRole('row', { name: /^zwei-subnetze\.json/ }).locator('td.sel')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Als CSV speichern' }).click();
  expect((await download).suggestedFilename()).toMatch(/_\d{4}-\d{2}-\d{2}_Auswertung\.csv$/);
});

test('Auswertung: unsichere Stellen orange, Vorschlag übernehmen, dann Export ohne Warnung', async ({ page }) => {
  const data = JSON.parse(readFileSync(task('zwei-subnetze-loesung'), 'utf8'));
  // Tippfehler im Gerätenamen: leyoNET ordnet das Gerät selbst zu (alle Ziele zählen).
  data.topology.devices.find((d: { name: string }) => d.name === 'PC 1').name = 'pc-1';
  // Freitext anders formuliert: «bitte prüfen».
  data.tasks.goals.push({ id: 'frage', text: 'Wozu braucht PC 1 ein Gateway?', check: { type: 'answer', accept: ['um andere Netze zu erreichen'] } });
  data.tasks.answers = { frage: 'damit es ins andere Subnetz kommt' };
  await page.getByRole('button', { name: 'Abgaben auswerten …' }).click();
  const dialog = page.getByRole('dialog', { name: 'Abgaben auswerten' });
  await dialog.locator('input[type=file]').setInputFiles([{ name: 'tippfehler.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) }]);
  const row = dialog.getByRole('row', { name: /tippfehler\.json/ });
  await expect(row.locator('.pill.check')).toContainText('zu prüfen');
  await expect(row.locator('td.check')).toHaveCount(1);
  await expect(row.locator('td.check').first()).toHaveText('?');
  await expect(row).toContainText('8/9');
  await dialog.getByRole('button', { name: 'Nächste offene Stelle →' }).first().click();
  await expect(dialog.locator('.checkbox')).toContainText('damit es ins andere Subnetz kommt');
  // Alle offenen Stellen: Vorschlag (richtiger Name) übernehmen.
  for (let i = 0; i < 10 && (await row.locator('td.check').count()) > 0; i++) {
    await dialog.getByRole('button', { name: /^Vorschlag übernehmen|^Bestätigen/ }).first().click();
    if ((await row.locator('td.check').count()) > 0) await dialog.getByRole('button', { name: 'Nächste offene Stelle →' }).first().click();
  }
  await expect(row.locator('td.check')).toHaveCount(0);
  await expect(dialog.locator('.figures')).toContainText('geprüft');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Als CSV speichern' }).click();
  expect((await download).suggestedFilename()).toMatch(/_\d{4}-\d{2}-\d{2}_Auswertung\.csv$/);
});

test('Aufgabe im Formular erstellen, auch mit neuen Prüfbausteinen', async ({ page }) => {
  await menu(page, 'Werkzeuge', /^Aufgabe erstellen/);
  const dialog = page.getByRole('dialog', { name: 'Aufgabe bearbeiten' });
  await dialog.getByLabel('Titel').fill('Mein Netz');
  await dialog.getByRole('button', { name: '+ Lernziel' }).click();
  const goal = dialog.getByRole('group', { name: 'Ziel 4' });
  await goal.getByLabel('Prüfbaustein').selectOption('budget');
  await goal.getByLabel('Höchstens (CHF)').fill('5000');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.tasks')).toContainText('Mein Netz');
  await expect(page.locator('.tasks')).toContainText('Das Netz kostet höchstens 5000 CHF.');
});

test('Sprache und Darstellung wechseln und behalten', async ({ page }) => {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Ansicht', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sprache' }).hover();
  await page.getByRole('menuitemcheckbox', { name: 'English' }).click();
  await expect(page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('menubar').getByRole('menuitem', { name: 'View', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Appearance' }).hover();
  await page.getByRole('menuitemcheckbox', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('Admin-Konsole gibt es in der lokalen Datei nicht', async ({ page }) => {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Werkzeuge', exact: true }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Admin-Konsole/ })).toHaveCount(0);
});

test('Aufgabe aus dem Katalog laden', async ({ page }) => {
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Starten|Laden|Übernehmen/ }).first().click();
  await expect(page.locator('.tasks')).not.toBeEmpty();
});

test('erledigte Übungen sind im Katalog markiert', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('netzwerk-simulator.catalogDone', JSON.stringify({ 'two-pcs': Date.now() })));
  await page.reload();
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  await expect(page.getByRole('dialog')).toContainText(/1 von \d+ erledigt/);
  await expect(page.locator('li.done')).toHaveCount(1);
  await expect(page.locator('li.done')).toContainText('erledigt');
  await expect(page.locator('li.done').getByRole('button', { name: 'Nochmals' })).toBeVisible();
});

test('Adresse wird gespeichert, wenn man mit der Maus ein anderes Gerät anklickt', async ({ page }) => {
  await page.getByRole('button', { name: /Aufgaben-Katalog/ }).click();
  await page.getByRole('button', { name: 'Starten' }).first().click();
  const nodes = page.locator('g.device');
  const click = async (i: number) => {
    const box = (await nodes.nth(i).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
  };
  await click(0);
  await page.locator('#config-ip').click();
  await page.keyboard.type('192.168.5.20');
  // Ohne Enter, ohne Maske: direkt das andere Gerät anklicken.
  await click(1);
  await click(0);
  await expect(page.locator('#config-ip')).toHaveValue('192.168.5.20');
  await expect(page.locator('#config-mask')).toHaveValue('255.255.255.0');
});

test('Befehlssuche und Hilfe', async ({ page }) => {
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: /Befehl suchen/ });
  await palette.getByLabel(/Befehl oder Gerät suchen/).fill('IP-Rechner');
  await page.keyboard.press('Enter');
  const calc = page.getByRole('dialog', { name: 'IP-Rechner' });
  await calc.getByLabel(/Adresse/).first().fill('192.168.10.77/26');
  await expect(calc).toContainText('192.168.10.64');
  await expect(calc).toContainText('192.168.10.127');
  await page.keyboard.press('Escape');
  await page.keyboard.press('F1');
  await expect(page.getByRole('complementary', { name: 'Hilfe' })).toBeVisible();
});

test('Rack-Ansicht: Hostname als Etikett, Patchkabel zwischen den Einschüben, Kabel nach aussen als Hinweis', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('netzwerk-simulator.level', 'pro'));
  await page.reload();
  await openProject(page, example('rechenzentrum'));
  await menu(page, 'Ansicht', /Rack/);
  const rack = page.getByRole('dialog', { name: 'Rack-Ansicht' });
  await expect(rack.locator('.tape').first()).toHaveText('Spine 1');
  await expect(rack.locator('path.cable')).toHaveCount(6);
  await expect(rack.getByRole('list', { name: 'Kabel zu Geräten ausserhalb des Racks' }).first()).toContainText('Web 1');
  await rack.locator('[data-port="0"]').first().hover(); // Spine 1, Port 1 → Leaf 1
  await expect(rack.locator('path.cable.hot')).toHaveCount(1);
});

test('Fenster: am Griff unten links breiter und höher ziehen, neu geöffnet wieder normal gross', async ({ page }) => {
  await openProject(page, example('zwei-subnetze'));
  await page.keyboard.press('m');
  await page.getByRole('button', { name: 'PC 1, Rechner' }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const win = page.locator('.desktop');
  const before = (await win.boundingBox())!;
  const grip = win.getByRole('button', { name: /Fenstergrösse ändern/ });
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + 8, g.y + 8);
  await page.mouse.down();
  await page.mouse.move(g.x + 8 - 90, g.y + 8 + 100, { steps: 8 });
  await page.mouse.up();
  const after = (await win.boundingBox())!;
  expect(after.width).toBeGreaterThan(before.width + 70);
  expect(after.height).toBeGreaterThan(before.height + 80);
  // Rechte Kante bleibt, das Fenster wächst nach links.
  expect(Math.abs(after.x + after.width - (before.x + before.width))).toBeLessThan(3);
  await page.getByRole('button', { name: 'Desktop schliessen' }).click();
  await page.getByRole('button', { name: 'Desktop öffnen' }).click();
  const again = (await win.boundingBox())!;
  expect(Math.round(again.width)).toBe(Math.round(before.width));
  expect(Math.round(again.height)).toBe(Math.round(before.height));
  // Gerätefenster «Erweitert …» hat denselben Griff.
  await page.getByRole('button', { name: 'Desktop schliessen' }).click();
  await page.keyboard.press('e');
  const dev = page.locator('.device-window');
  const d0 = (await dev.boundingBox())!;
  const dg = (await dev.getByRole('button', { name: /Fenstergrösse ändern/ }).boundingBox())!;
  await page.mouse.move(dg.x + 8, dg.y + 8);
  await page.mouse.down();
  await page.mouse.move(dg.x + 8 - 100, dg.y + 8 + 40, { steps: 6 });
  await page.mouse.up();
  expect((await dev.boundingBox())!.width).toBeGreaterThan(d0.width + 80);
});

test('Abwehr-Training: Einsatzkarte führt durch Erkennen, Eindämmen und Bericht', async ({ page }) => {
  // Abwehr-Einsatz gibt es ab Profil 3.
  await page.getByRole('button', { name: 'P2' }).click();
  await page.getByRole('dialog', { name: 'Funktionsumfang' }).getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');
  await openProject(page, example('dnat'));
  await menu(page, 'Werkzeuge', 'Abwehr-Training');
  const card = page.getByRole('complementary', { name: 'Abwehr-Einsatz' });
  const step = card.locator('.steps li.now');
  await expect(step).toContainText('Erkennen', { timeout: 30_000 });
  await expect(card.locator('.evidence li').first()).toBeVisible();
  // Erkennen: Antworten probieren (Fehler kosten nur Punkte), bis beide stimmen.
  const choices = card.locator('.choices');
  for (const group of [0, 1]) {
    const buttons = choices.nth(group).getByRole('button');
    for (let i = 0; i < (await buttons.count()) && (await step.textContent())?.includes('Erkennen'); i++) {
      if (await buttons.nth(i).isEnabled()) await buttons.nth(i).click();
      if (!(await step.textContent())?.includes('Erkennen') || (await buttons.nth(i).evaluate((b) => b.classList.contains('right')))) break;
    }
  }
  // Eindämmen: Massnahmen probieren, bis eine in der Simulation wirkt.
  await expect(step).toContainText('Eindämmen');
  const measures = card.locator('.measures button');
  for (let i = 0; i < 6 && (await step.textContent())?.includes('Eindämmen'); i++) {
    await measures.nth(i).click();
    await expect(card.locator('.busy')).toHaveCount(0, { timeout: 30_000 });
  }
  // Bericht: STRIDE-Kategorie.
  await expect(step).toContainText('Bericht');
  const stride = card.locator('.choices button');
  for (let i = 0; i < 6 && !(await card.locator('.score').count()); i++) await stride.nth(i).click();
  await expect(card.locator('.score')).toContainText('Punkte');
  await expect(card.locator('.timeline li')).not.toHaveCount(0);
  await card.locator('.actions').getByRole('button', { name: 'Schliessen' }).click();
  await expect(card).toHaveCount(0);
});

test('Physischer Vorfall: Karte führt durch Erkennen, Wiederherstellen (Backup) und Bericht', async ({ page }) => {
  await page.getByRole('button', { name: 'P2' }).click();
  await page.getByRole('dialog', { name: 'Funktionsumfang' }).getByRole('radio', { name: /Profi/ }).click();
  await page.keyboard.press('Escape');
  await openProject(page, example('dnat'));
  // Backup: Snapshot vor dem Vorfall.
  await menu(page, 'Datei', 'Snapshots …');
  const snaps = page.getByRole('dialog', { name: 'Snapshots' });
  await snaps.getByLabel('Name des Snapshots').fill('Backup');
  await snaps.getByRole('button', { name: 'Snapshot erstellen' }).click();
  await page.keyboard.press('Escape');
  page.once('dialog', (d) => d.accept());
  await menu(page, 'Werkzeuge', 'Physischen Vorfall üben …');
  const card = page.getByRole('complementary', { name: 'Abwehr-Einsatz' });
  const step = card.locator('.steps li.now');
  await expect(step).toContainText('Erkennen');
  // Erkennen: genau ein Gerät ist betroffen; der Reihe nach probieren.
  const options = card.locator('.choices button');
  const confirm = card.getByRole('button', { name: 'Schaden melden' });
  for (let i = 0; i < (await options.count()) && (await step.textContent())?.includes('Erkennen'); i++) {
    await options.nth(i).click();
    await confirm.click();
    if ((await step.textContent())?.includes('Erkennen')) await options.nth(i).click();
  }
  // Wiederherstellen: Backup zurückspielen bringt das Gerät samt Konfiguration zurück.
  await expect(step).toContainText('Wiederherstellen');
  await card.getByRole('button', { name: 'Backup zurückspielen' }).click();
  await expect(step).toContainText('Bericht');
  await expect(card.locator('.feedback')).toContainText('Backup «Backup»');
  const stride = card.locator('.choices button');
  for (let i = 0; i < 6 && !(await card.locator('.score').count()); i++) await stride.nth(i).click();
  await expect(card.locator('.score')).toContainText('Punkte');
  await card.locator('.actions').getByRole('button', { name: 'Schliessen' }).click();
  await expect(card).toHaveCount(0);
});
