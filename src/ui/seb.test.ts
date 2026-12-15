import { createDecipheriv, createHmac, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { appPath } from './adminPage.svelte';
import { SEB_KEY, cleanSebSettings, isSebHash, randomPassword, sebFile, sebPlist, sha256Hex, validSebHost } from './seb';

/** Unabhängig nachgebaute Entschlüsselung nach der SEB-Dokumentation (Node statt Web Crypto). */
function decrypt(block: Buffer, password: string): Buffer {
  expect([block[0], block[1]]).toEqual([2, 1]);
  const encSalt = block.subarray(2, 10);
  const hmacSalt = block.subarray(10, 18);
  const iv = block.subarray(18, 34);
  const mac = block.subarray(block.length - 32);
  const cipher = block.subarray(34, block.length - 32);
  const hmacKey = pbkdf2Sync(password, hmacSalt, 10_000, 32, 'sha1');
  const ok = timingSafeEqual(createHmac('sha256', hmacKey).update(block.subarray(0, block.length - 32)).digest(), mac);
  if (!ok) throw new Error('hmac');
  const encKey = pbkdf2Sync(password, encSalt, 10_000, 32, 'sha1');
  const d = createDecipheriv('aes-256-cbc', encKey, iv);
  return Buffer.concat([d.update(cipher), d.final()]);
}

const url = 'https://app.leyonet.example/?seb=' + 'a'.repeat(64);

describe('Safe Exam Browser', () => {
  it('Passwort-Hash wie SEB: SHA-256 in Kleinbuchstaben-Hex', async () => {
    expect(await sha256Hex('test')).toBe('9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08');
  });

  it('Zufallspasswörter: 3 × 4 Zeichen ohne verwechselbare, jedes Mal anders', () => {
    const a = randomPassword();
    expect(a).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{4}(-[a-km-zA-HJ-NP-Z2-9]{4}){2}$/);
    expect(new Set(Array.from({ length: 20 }, () => randomPassword())).size).toBe(20);
  });

  it('ohne Konfigurationspasswort: gzip(«plnd» + gzip(Property-List)) mit Start-Adresse und Hashes', async () => {
    const file = Buffer.from(await sebFile({ startUrl: url, adminPassword: 'admin', quitPassword: 'ende' }));
    const outer = gunzipSync(file);
    expect(outer.subarray(0, 4).toString()).toBe('plnd');
    const plist = gunzipSync(outer.subarray(4)).toString('utf8');
    expect(plist).toContain('<key>startURL</key>\n\t<string>https://app.leyonet.example/?seb=' + 'a'.repeat(64) + '</string>');
    expect(plist).toContain(`<key>hashedAdminPassword</key>\n\t<string>${await sha256Hex('admin')}</string>`);
    expect(plist).toContain(`<key>hashedQuitPassword</key>\n\t<string>${await sha256Hex('ende')}</string>`);
    expect(plist).toContain('<key>expression</key>\n\t\t\t<string>app.leyonet.example</string>');
    expect(plist).not.toContain('admin<');
    expect(plist).not.toContain('ende<');
  });

  it('mit Konfigurationspasswort: «pswd», AES-256-CBC, PBKDF2 und HMAC wie SEB; falsches Passwort scheitert', async () => {
    const file = Buffer.from(await sebFile({ startUrl: url, settingsPassword: 'Start-1234', quitPassword: 'ende' }));
    const outer = gunzipSync(file);
    expect(outer.subarray(0, 4).toString()).toBe('pswd');
    const plist = gunzipSync(decrypt(outer.subarray(4), 'Start-1234')).toString('utf8');
    expect(plist).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>/);
    expect(plist).toContain('<key>URLFilterEnable</key>\n\t<true/>');
    expect(() => decrypt(outer.subarray(4), 'falsch')).toThrow('hmac');
  });

  it('Sonderzeichen in der Adresse werden für XML maskiert', async () => {
    const plist = gunzipSync(gunzipSync(Buffer.from(await sebFile({ startUrl: 'https://x.example/?a=1&b=<2>' }))).subarray(4)).toString('utf8');
    expect(plist).toContain('?a=1&amp;b=%3C2%3E');
    expect(SEB_KEY.test('a'.repeat(64))).toBe(true);
    expect(SEB_KEY.test('A'.repeat(64))).toBe(false);
  });

  it('fertigen SHA-256-Hash übernimmt die Datei unverändert (Kleinbuchstaben), Klartext wird gehasht', async () => {
    const hash = (await sha256Hex('geheim')).toUpperCase();
    expect(isSebHash(hash)).toBe(true);
    expect(isSebHash('geheim')).toBe(false);
    const plist = await sebPlist({ startUrl: url, adminPassword: hash, quitPassword: 'ende' });
    expect(plist).toContain(`<key>hashedAdminPassword</key>\n\t<string>${hash.toLowerCase()}</string>`);
    expect(plist).toContain(`<key>hashedQuitPassword</key>\n\t<string>${await sha256Hex('ende')}</string>`);
  });

  it('Einstellungen landen unter den SEB-Schlüsseln, Beenden-Link nur mit allowQuit', async () => {
    const plist = await sebPlist({ startUrl: url, settings: { reload: false, displays: 2, video: true, extraHosts: ['formeln.example/m117'], quitLink: true } });
    expect(plist).toContain('<key>browserWindowAllowReload</key>\n\t<false/>');
    expect(plist).toContain('<key>showReloadButton</key>\n\t<false/>');
    expect(plist).toContain('<key>allowedDisplaysMaxNumber</key>\n\t<integer>2</integer>');
    expect(plist).toContain('<key>allowVideoCapture</key>\n\t<true/>');
    expect(plist).toContain('<string>formeln.example/m117</string>');
    expect(plist).toContain('<key>quitURL</key>\n\t<string>https://app.leyonet.example/?seb-ende=1</string>');
    const closed = await sebPlist({ startUrl: url, settings: { allowQuit: false } });
    expect(closed).toContain('<key>allowQuit</key>\n\t<false/>');
    expect(closed).toContain('<key>quitURL</key>\n\t<string></string>');
  });

  it('gespeicherte Einstellungen werden bereinigt: nur gültige Adressen, 1 bis 4 Bildschirme', () => {
    const c = cleanSebSettings({ displays: 9, reload: 'ja', extraHosts: ['javascript:alert(1)', 'x', 'ok.example', '*.example', 'a.example/<b>'], zoom: false });
    expect(c.displays).toBe(1);
    expect(c.reload).toBe(true);
    expect(c.zoom).toBe(false);
    expect(c.extraHosts).toEqual(['ok.example']);
    expect(validSebHost('schule.example:8443/pfad')).toBe(true);
  });

  it('startet nie die Admin-Seite: «/admin» wird zur App, auch für den Beenden-Link', async () => {
    expect(appPath('/admin')).toBe('/');
    expect(appPath('/admin/')).toBe('/');
    expect(appPath('/dev.html')).toBe('/dev.html');
    expect(appPath('/')).toBe('/');
    const plist = await sebPlist({ startUrl: `https://app.leyonet.example/admin?seb=${'a'.repeat(64)}` });
    expect(plist).toContain(`<key>startURL</key>\n\t<string>https://app.leyonet.example/?seb=${'a'.repeat(64)}</string>`);
    expect(plist).toContain('<string>https://app.leyonet.example/?seb-ende=1</string>');
    expect(plist).not.toContain('/admin');
  });

  it('Ausbruchswege ausdrücklich zu, auch mit allen Schaltern auf «erlaubt»', async () => {
    const open = await sebPlist({ startUrl: url, settings: { reload: true, taskbar: true, zoom: true, spellCheck: true, virtualMachine: true, screenSharing: true } });
    for (const k of ['allowDeveloperConsole', 'enableRightMouse', 'enablePrintScreen', 'allowPrint', 'browserWindowAllowAddressBar', 'newBrowserWindowAllowAddressBar', 'allowPreferencesWindow', 'allowSiri', 'allowDictation', 'allowDownUploads', 'allowBrowsingBackForward']) {
      expect(open).toMatch(new RegExp(`<key>${k}</key>\\s*<false/>`));
    }
    expect(open).toMatch(/<key>newBrowserWindowByLinkPolicy<\/key>\s*<integer>0<\/integer>/);
    expect(open).toMatch(/<key>URLFilterEnable<\/key>\s*<true\/>/);
  });

  it('Seitenmenü (Windows-Taste + A) ist aus', async () => {
    const plist = await sebPlist({ startUrl: url });
    expect(plist).toMatch(/<key>showSideMenu<\/key>\s*<false\/>/);
  });

  it('Zwischenablage: Vorgabe erlaubt (clipboardPolicy 0), isoliert nur auf Wunsch; alter Schalter greift nicht mehr', async () => {
    const plain = await sebPlist({ startUrl: url });
    expect(plain).toMatch(/<key>clipboardPolicy<\/key>\s*<integer>0<\/integer>/);
    expect(plain).toMatch(/<key>enablePrivateClipboard<\/key>\s*<false\/>/);
    const isolated = await sebPlist({ startUrl: url, settings: { isolatedClipboard: true } });
    expect(isolated).toMatch(/<key>clipboardPolicy<\/key>\s*<integer>2<\/integer>/);
    expect(cleanSebSettings({ privateClipboard: true }).isolatedClipboard).toBe(false);
  });
});
