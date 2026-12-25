import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../labor/scenarios';

/** Website leyonet.ch (website/httpdocs/): nur eigene Dateien, Downloads passen zum Desktop-Workflow. */
const root = join(__dirname, '..', '..');
const site = join(root, 'website', 'httpdocs');
// Ohne die echten Seiten mit Kontaktdaten (nur lokal bzw. auf dem Server, in .gitignore).
const pages = [
  ...readdirSync(site).filter((f) => f.endsWith('.html') && f !== 'impressum.html' && f !== 'datenschutz.html'),
  ...readdirSync(join(site, 'en')).filter((f) => f.endsWith('.html')).map((f) => `en/${f}`),
];
const read = (f: string) => readFileSync(join(site, f), 'utf8');
const workflow = readFileSync(join(root, '.github', 'workflows', 'desktop.yml'), 'utf8');
const external = /^(https?:)?\/\//;

describe('Website leyonet.ch', () => {
  it('Kontaktformular: nur mailto, Adresse geprüft, Felder kodiert', () => {
    const js = read('js/site.js');
    const block = /Kontakt:[\s\S]*?\n  }\n/.exec(js)?.[0] ?? '';
    expect(block).toContain('mailto:');
    expect(block).not.toMatch(/fetch|XMLHttpRequest|sendBeacon|innerHTML|localStorage|document\.cookie/);
    expect(block).toMatch(/encodeURIComponent\(subject\)/);
    expect(block).toMatch(/encodeURIComponent\(body\)/);
    expect(block).toMatch(/\/\^\[\\w\.\+-\]\+\$\/\.test\(user\)/);
    // Ziel ist die Projektadresse info@leyonet.ch (keine Personendaten).
    expect(read('impressum.vorlage.html')).toContain('data-user="info" data-domain="leyonet.ch"');
  });

  it.each(pages)('%s lädt nichts von fremden Servern', (page) => {
    const html = read(page);
    for (const [, url] of html.matchAll(/<(?:script|img|source|iframe)[^>]+(?:src|srcset)="([^"]+)"/g)) expect(url, url).not.toMatch(external);
    for (const [, url] of html.matchAll(/<link[^>]+href="([^"]+)"/g)) expect(url, url).not.toMatch(/^(https?:)?\/\/(?!leyonet\.ch\/)/);
    expect(html).not.toMatch(/<iframe/i);
    // Einziges Formular: Kontakt im Impressum, ohne Ziel auf einem Server (öffnet nur das E-Mail-Programm).
    for (const [form] of html.matchAll(/<form[^>]*>/gi)) {
      expect(page, 'Formular nur im Impressum').toBe('impressum.vorlage.html');
      expect(form).toMatch(/class="contact"/);
      expect(form).toMatch(/\shidden[\s>]/);
      expect(form).not.toMatch(/\s(action|method|formaction)=/i);
    }
    expect(html).not.toMatch(/<script>(?!\s*<\/script>)/i);
  });

  it.each(pages)('%s verlinkt nur bekannte Ziele', (page) => {
    const allowed = /^(https:\/\/((app|beta|dc)\.)?leyonet\.ch|https:\/\/github\.com\/vonam-git\/leyoNET|https:\/\/www\.gnu\.org\/licenses\/|https:\/\/www\.edoeb\.admin\.ch|https:\/\/www\.hetzner\.com\/|https:\/\/docs\.github\.com\/|https:\/\/patreon\.com\/leyonet$|mailto:)/;
    for (const [, url] of read(page).matchAll(/<a[^>]+href="([^"]+)"/g)) if (external.test(url!)) expect(url, url).toMatch(allowed);
  });

  it.each(pages)('%s: Stil und Skript mit Versionsangabe (Browser laden nach einem Update keine alte Fassung aus dem Cache)', (page) => {
    const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
    const html = read(page);
    for (const [, ref] of html.matchAll(/(?:href|src)="(\/?(?:css|js)\/[^"]+)"/g)) expect(ref, ref).toMatch(new RegExp(`\\?v=${version.replace(/\./g, '\\.')}$`));
    expect(html).toContain('site.css?v=');
  });

  it('englische Startseite: gleicher Aufbau wie die deutsche, gegenseitig verlinkt (hreflang)', () => {
    const de = read('index.html');
    const en = read('en/index.html');
    const list = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
    for (const re of [/\sid="([\w-]+)"/g, /data-img="([\w-]+)"/g, /data-count="(\d+)"/g, /<span data-version>([^<]+)</g, /href="https:\/\/github\.com\/vonam-git\/leyoNET\/releases\/latest\/download\/([^"]+)"/g, /<section[^>]*class="([^"]+)"/g])
      expect(list(en, re), String(re)).toEqual(list(de, re));
    expect(en).toMatch(/<html lang="en">/);
    for (const html of [de, en]) {
      expect(html).toContain('<link rel="alternate" hreflang="de" href="https://leyonet.ch/">');
      expect(html).toContain('<link rel="alternate" hreflang="en" href="https://leyonet.ch/en/">');
    }
    expect(en).toContain('<link rel="canonical" href="https://leyonet.ch/en/">');
    expect(de).toContain('class="lang-switch" href="en/"');
    expect(en).toContain('class="lang-switch" href="../"');
    // Keine deutschen Reste im sichtbaren Text der englischen Seite.
    const visible = en.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    expect(visible).not.toMatch(/[äöüÄÖÜ]|\b(und|der|die|das|nicht|mit|für)\b/);
  });

  it('Suchmaschinen: Titel höchstens 65 und Beschreibung 50 bis 160 Zeichen auf allen Seiten', () => {
    const files = readdirSync(join(root, 'website/httpdocs'), { recursive: true }).map(String).filter((f) => f.endsWith('.html'));
    const bad: string[] = [];
    for (const f of files) {
      const html = readFileSync(join(root, 'website/httpdocs', f), 'utf8');
      const unescape = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      const title = unescape(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '');
      const desc = unescape(/<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '');
      if (title.length > 65 || desc.length > 160 || desc.length < 50) bad.push(`${f}: Titel ${title.length}, Beschreibung ${desc.length}`);
    }
    expect(bad).toEqual([]);
  });

  it('Auffindbarkeit: Titel, Beschreibung und strukturierte Daten nennen Netzwerksimulator und die Module', () => {
    const de = read('index.html');
    expect(/<title>([^<]+)<\/title>/.exec(de)?.[1]).toMatch(/Netzwerksimulator.*M117.*M129.*M145/);
    expect(/<meta name="description" content="([^"]+)"/.exec(de)?.[1]).toMatch(/Netzwerksimulator.*117, 129 und 145/);
    const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(de)![1]!) as { '@type': string; softwareVersion?: string }[];
    expect(ld.map((x) => x['@type'])).toEqual(['SoftwareApplication', 'WebSite']);
    const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
    expect(ld[0]!.softwareVersion).toBe(version);
    for (const m of ['m117', 'm129', 'm145']) expect(de).toContain(`href="wiki/${m}.html"`);
    const robots = read('robots.txt');
    expect(robots).toContain('Sitemap: https://leyonet.ch/sitemap.xml');
    expect(robots).toContain('Sitemap: https://leyonet.ch/wiki/sitemap.xml');
    const map = read('sitemap.xml');
    for (const loc of ['https://leyonet.ch/', 'https://leyonet.ch/en/']) expect(map).toContain(`<loc>${loc}</loc>`);
  });

  it('Schulung: Videos, Untertitel und Bilder vorhanden, Kapitel passen, jedes Arbeitsblatt verlinkt (de und en)', () => {
    const sheets = readdirSync(join(root, 'docs', 'arbeitsblaetter')).filter((f) => f.endsWith('.pdf') && !f.endsWith('_mL.pdf'));
    for (const page of ['schulung.html', 'en/schulung.html']) {
      const html = read(page);
      for (const [, ref] of html.matchAll(/(?:src|poster)="((?:\.\.\/)?(?:video|img)\/[^"]+)"/g)) expect(() => readFileSync(join(site, page, '..', ref!)), ref).not.toThrow();
      expect(html.match(/<article class="lern-video"/g)).toHaveLength(3);
      expect(html.match(/<track kind="subtitles" srclang="en"/g)).toHaveLength(3);
      for (const [, list] of html.matchAll(/<ol class="lern-chapters">([\s\S]*?)<\/ol>/g)) {
        const times = [...list!.matchAll(/data-t="(\d+)"/g)].map((m) => Number(m[1]));
        expect(times[0]).toBe(0);
        expect(times).toEqual([...times].sort((a, b) => a - b));
      }
      const linked = [...html.matchAll(/raw\/main\/docs\/arbeitsblaetter\/([^"]+\.pdf)"/g)].map((m) => m[1]!);
      expect(linked.sort()).toEqual([...sheets].sort());
      expect(html).toContain(`<span data-sheets>${sheets.length}</span>`);
      expect(html).not.toContain('_mL');
    }
    for (const n of [1, 2, 3]) for (const l of ['de', 'en']) expect(read(`video/schulung-${n}.${l}.vtt`).startsWith('WEBVTT')).toBe(true);
    for (const page of ['index.html', 'en/index.html']) expect(read(page)).toContain('href="schulung.html"');
    for (const loc of ['schulung.html', 'en/schulung.html']) expect(read('sitemap.xml')).toContain(`<loc>https://leyonet.ch/${loc}</loc>`);
  });

  it('Lehrmaterial: geschützt, nicht in Suchmaschinen, Code und Token nur im Arbeitsspeicher, kein HTML aus Daten', () => {
    const js = read('js/lehrmaterial.js');
    expect(js).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|innerHTML|insertAdjacentHTML|eval\(|sendBeacon/);
    // Einziger Server: app.leyonet.ch (lokal zum Ausprobieren nur localhost).
    expect([...js.matchAll(/https?:\/\/[a-z0-9.-]+/g)].map((m) => m[0]).filter((u) => !/^https?:\/\/(localhost|127)/.test(u))).toEqual(['https://app.leyonet.ch']);
    expect(js).toContain("credentials: 'omit'");
    for (const page of ['lehrmaterial.html', 'en/lehrmaterial.html']) {
      const html = read(page);
      expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
      expect(html).toContain('js/lehrmaterial.js');
      expect(read('sitemap.xml')).not.toContain(page);
    }
    for (const page of pages) expect(read(page).includes('js/lehrmaterial.js'), page).toBe(page === 'lehrmaterial.html' || page === 'en/lehrmaterial.html');
    // Nur diese Seite darf Videos und Bilder von app.leyonet.ch laden.
    const ht = readFileSync(join(site, '.htaccess'), 'utf8');
    expect(ht).toMatch(/<FilesMatch "\^lehrmaterial\\\.html\$">\s*Header always set Content-Security-Policy "default-src 'none'; script-src 'self'[^"]*media-src 'self' https:\/\/app\.leyonet\.ch;/);
    expect(read('datenschutz.vorlage.html')).toContain('lehrmaterial.html');
  });

  it('IPv6-Kurs: Fortschritt nur im eigenen Browser, ein fester Schlüssel, keine Verbindung, kein HTML aus Daten', () => {
    const js = read('js/kurs.js');
    expect(js).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|document\.cookie|sessionStorage|indexedDB|innerHTML|insertAdjacentHTML|eval\(|https?:\/\//);
    // Je Kurs ein Schlüssel «leyonet.kurs.ipv6» bzw. «leyonet.kurs.telefonie», gelesene Werte werden geprüft (Muster, Höchstzahl).
    expect([...js.matchAll(/localStorage\.(\w+)\(([^,)]*)/g)].map((m) => `${m[1]}(${m[2]})`).sort()).toEqual(['getItem(KEY)', 'removeItem(KEY)', 'setItem(KEY)'].sort());
    expect(js).toContain("const KEY = 'leyonet.kurs.' + (['telefonie', 'wlan', 'ipv4', 'elektronik'].find((k) => location.pathname.includes(k)) || 'ipv6');");
    expect(js).toMatch(/\.filter\(\(x\) => typeof x === 'string' && ID\.test\(x\)\)\.slice\(0, 300\)/);
    // Nur die Kursseiten laden kurs.js; die Datenschutzerklärung nennt die Einträge.
    const kursPages = ['kurs-ipv6.html', 'en/kurs-ipv6.html', 'kurs-telefonie.html', 'en/kurs-telefonie.html', 'kurs-wlan.html', 'en/kurs-wlan.html', 'kurs-ipv4.html', 'en/kurs-ipv4.html', 'kurs-elektronik.html', 'en/kurs-elektronik.html'];
    for (const page of pages) expect(read(page).includes('js/kurs.js'), page).toBe(kursPages.includes(page));
    for (const k of ['ipv6', 'telefonie', 'wlan', 'ipv4', 'elektronik']) expect(read('datenschutz.vorlage.html')).toContain(`leyonet.kurs.${k}`);
  });

  it('IPv6-Kurs: sieben Einheiten mit Video, Quiz, Lösungen und Labor; de und en gleich aufgebaut', () => {
    const de = read('kurs-ipv6.html');
    const en = read('en/kurs-ipv6.html');
    const list = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
    for (const re of [/\sid="([\w-]+)"/g, /<section[^>]*class="([^"]+)"/g, /data-right="(\d)"/g, /\?uebung=([\w-]+)"/g, /arbeitsblaetter\/([^"]+\.pdf)"/g, /data-t="(\d+)"/g])
      expect(list(en, re), String(re)).toEqual(list(de, re));
    for (const [page, html] of [['kurs-ipv6.html', de], ['en/kurs-ipv6.html', en]] as const) {
      expect(html).toContain('<body class="lern-page kurs-page">');
      for (let n = 1; n <= 7; n++) {
        expect(html).toContain(`id="einheit-${n}"`);
        expect(html).toContain(`https://app.leyonet.ch/?uebung=ipv6-gk-${n}"`);
        expect(html).toContain(`id="video-${n}"`);
      }
      // Videos, Untertitel und Poster liegen auf dem Server; Kapitel beginnen bei 0 und steigen.
      for (const [, ref] of html.matchAll(/(?:src|poster)="((?:\.\.\/)?(?:video|img)\/[^"]+)"/g)) expect(() => readFileSync(join(site, page, '..', ref!)), ref).not.toThrow();
      expect(html.match(/<track kind="subtitles"/g)).toHaveLength(14);
      for (const [, chapters] of html.matchAll(/<ol class="lern-chapters">([\s\S]*?)<\/ol>/g)) {
        const times = [...chapters!.matchAll(/data-t="(\d+)"/g)].map((m) => Number(m[1]));
        expect(times[0]).toBe(0);
        expect(times).toEqual([...times].sort((a, b) => a - b));
      }
      // Jede Quizfrage hat genau so viele Antworten, dass die richtige existiert, und eine Auflösung.
      for (const [, right, body] of html.matchAll(/<fieldset class="quiz-q" data-right="(\d)">([\s\S]*?)<\/fieldset>/g)) {
        expect(body!.match(/type="radio"/g)!.length).toBeGreaterThanOrEqual(Number(right));
        expect(body).toContain('class="quiz-key loesung"');
      }
      // Jedes verlinkte Arbeitsblatt gibt es, keine Musterlösungen.
      for (const [, pdf] of html.matchAll(/arbeitsblaetter\/([^"]+\.pdf)"/g)) expect(() => readFileSync(join(root, 'docs', 'arbeitsblaetter', pdf!)), pdf).not.toThrow();
      expect(html).not.toContain('_mL');
      expect(html).toContain('<script type="application/ld+json" id="kurs-videos">');
    }
    expect(JSON.parse(/<script type="application\/ld\+json" id="kurs-videos">([\s\S]*?)<\/script>/.exec(de)![1]!)).toHaveLength(7);
    const visible = en.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    expect(visible).not.toMatch(/[äöüÄÖÜ]|\b(und|der|die|das|nicht|mit|für)\b/);
    for (let n = 1; n <= 7; n++) for (const l of ['de', 'en']) expect(read(`video/ipv6-${n}.${l}.vtt`).startsWith('WEBVTT')).toBe(true);
    for (const page of ['index.html', 'en/index.html', 'schulung.html', 'en/schulung.html']) expect(read(page)).toContain('href="kurs-ipv6.html"');
    for (const loc of ['kurs-ipv6.html', 'en/kurs-ipv6.html']) expect(read('sitemap.xml')).toContain(`<loc>https://leyonet.ch/${loc}</loc>`);
  });

  it('IPv4-Kurs: sieben Einheiten mit Video, Quiz, Lösungen und Labor; de und en gleich aufgebaut', () => {
    const de = read('kurs-ipv4.html');
    const en = read('en/kurs-ipv4.html');
    const list = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
    for (const re of [/\sid="([\w-]+)"/g, /<section[^>]*class="([^"]+)"/g, /data-right="(\d)"/g, /\?uebung=([\w-]+)"/g, /arbeitsblaetter\/([^"]+\.pdf)"/g, /data-t="(\d+)"/g])
      expect(list(en, re), String(re)).toEqual(list(de, re));
    for (const [page, html] of [['kurs-ipv4.html', de], ['en/kurs-ipv4.html', en]] as const) {
      expect(html).toContain('<body class="lern-page kurs-page">');
      for (let n = 1; n <= 7; n++) {
        expect(html).toContain(`id="einheit-${n}"`);
        expect(html).toContain(`https://app.leyonet.ch/?uebung=ipv4-gk-${n}"`);
        expect(html).toContain(`id="video-${n}"`);
      }
      for (const [, ref] of html.matchAll(/(?:src|poster)="((?:\.\.\/)?(?:video|img)\/[^"]+)"/g)) expect(() => readFileSync(join(site, page, '..', ref!)), ref).not.toThrow();
      expect(html.match(/<track kind="subtitles"/g)).toHaveLength(14);
      for (const [, chapters] of html.matchAll(/<ol class="lern-chapters">([\s\S]*?)<\/ol>/g)) {
        const times = [...chapters!.matchAll(/data-t="(\d+)"/g)].map((m) => Number(m[1]));
        expect(times[0]).toBe(0);
        expect(times).toEqual([...times].sort((a, b) => a - b));
      }
      for (const [, right, body] of html.matchAll(/<fieldset class="quiz-q" data-right="(\d)">([\s\S]*?)<\/fieldset>/g)) {
        expect(body!.match(/type="radio"/g)!.length).toBeGreaterThanOrEqual(Number(right));
        expect(body).toContain('class="quiz-key loesung"');
      }
      for (const [, pdf] of html.matchAll(/arbeitsblaetter\/([^"]+\.pdf)"/g)) expect(() => readFileSync(join(root, 'docs', 'arbeitsblaetter', pdf!)), pdf).not.toThrow();
      expect(html).not.toContain('_mL');
      expect(html).toContain('<script type="application/ld+json" id="kurs-videos">');
    }
    expect(JSON.parse(/<script type="application\/ld\+json" id="kurs-videos">([\s\S]*?)<\/script>/.exec(de)![1]!)).toHaveLength(7);
    const visible = en.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    expect(visible).not.toMatch(/[äöüÄÖÜ]|\b(und|der|die|das|nicht|mit|für)\b/);
    for (let n = 1; n <= 7; n++) for (const l of ['de', 'en']) expect(read(`video/ipv4-${n}.${l}.vtt`).startsWith('WEBVTT')).toBe(true);
    for (const page of ['schulung.html', 'en/schulung.html']) expect(read(page)).toContain('href="kurs-ipv4.html"');
    for (const loc of ['kurs-ipv4.html', 'en/kurs-ipv4.html']) expect(read('sitemap.xml')).toContain(`<loc>https://leyonet.ch/${loc}</loc>`);
  });

  for (const [kurs, slug] of [['WLAN-Kurs', 'wlan'], ['Elektronik-Kurs', 'elektronik']] as const) {
    it(`${kurs}: sechs Einheiten mit Video (Untertitel), Quiz, Lösungen und Labor; de und en gleich aufgebaut`, () => {
      const de = read(`kurs-${slug}.html`);
      const en = read(`en/kurs-${slug}.html`);
      const list = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
      for (const re of [/\sid="([\w-]+)"/g, /<section[^>]*class="([^"]+)"/g, /data-right="(\d)"/g, /\?uebung=([\w-]+)"/g, /arbeitsblaetter\/([^"]+\.pdf)"/g, /data-t="(\d+)"/g])
        expect(list(en, re), String(re)).toEqual(list(de, re));
      for (const [page, html] of [[`kurs-${slug}.html`, de], [`en/kurs-${slug}.html`, en]] as const) {
        expect(html).toContain('<body class="lern-page kurs-page">');
        for (let n = 1; n <= 6; n++) {
          expect(html).toContain(`id="einheit-${n}"`);
          expect(html).toContain(`https://app.leyonet.ch/?uebung=${slug}-gk-${n}"`);
          expect(html).toContain(`id="video-${n}"`);
        }
        for (const [, ref] of html.matchAll(/(?:src|poster)="((?:\.\.\/)?(?:video|img)\/[^"]+)"/g)) expect(() => readFileSync(join(site, page, '..', ref!)), ref).not.toThrow();
        expect(html.match(/<track kind="subtitles"/g)).toHaveLength(12);
        for (const [, chapters] of html.matchAll(/<ol class="lern-chapters">([\s\S]*?)<\/ol>/g)) {
          const times = [...chapters!.matchAll(/data-t="(\d+)"/g)].map((m) => Number(m[1]));
          expect(times[0]).toBe(0);
          expect(times).toEqual([...times].sort((a, b) => a - b));
        }
        for (const [, right, body] of html.matchAll(/<fieldset class="quiz-q" data-right="(\d)">([\s\S]*?)<\/fieldset>/g)) {
          expect(body!.match(/type="radio"/g)!.length).toBeGreaterThanOrEqual(Number(right));
          expect(body).toContain('class="quiz-key loesung"');
        }
        for (const [, pdf] of html.matchAll(/arbeitsblaetter\/([^"]+\.pdf)"/g)) expect(() => readFileSync(join(root, 'docs', 'arbeitsblaetter', pdf!)), pdf).not.toThrow();
        expect(html).not.toContain('_mL');
        expect(html).toContain('<script type="application/ld+json" id="kurs-videos">');
      }
      expect(JSON.parse(/<script type="application\/ld\+json" id="kurs-videos">([\s\S]*?)<\/script>/.exec(de)![1]!)).toHaveLength(6);
      const visible = en.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
      expect(visible).not.toMatch(/[äöüÄÖÜ]|\b(und|der|die|das|nicht|mit|für)\b/);
      for (let n = 1; n <= 6; n++) for (const l of ['de', 'en']) expect(read(`video/${slug}-${n}.${l}.vtt`).startsWith('WEBVTT')).toBe(true);
      for (const page of ['schulung.html', 'en/schulung.html']) expect(read(page)).toContain(`href="kurs-${slug}.html"`);
      for (const loc of [`kurs-${slug}.html`, `en/kurs-${slug}.html`]) expect(read('sitemap.xml')).toContain(`<loc>https://leyonet.ch/${loc}</loc>`);
    });
  }

  it('Telefonie-Kurs: sieben Einheiten mit Video, dazu der Teaser; de und en gleich aufgebaut', () => {
    const de = read('kurs-telefonie.html');
    const en = read('en/kurs-telefonie.html');
    const list = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
    for (const re of [/\sid="([\w-]+)"/g, /\?uebung=([\w-]+)"/g, /data-t="(\d+)"/g])
      expect(list(en, re), String(re)).toEqual(list(de, re));
    for (const [page, html] of [['kurs-telefonie.html', de], ['en/kurs-telefonie.html', en]] as const) {
      expect(html).toContain('<body class="lern-page kurs-page">');
      expect(html).toContain('js/kurs.js');
      expect(html).toContain('id="video-teaser"');
      for (let n = 1; n <= 7; n++) {
        expect(html).toContain(`id="einheit-${n}"`);
        expect(html).toContain(`id="video-${n}"`);
      }
      // Videos, Untertitel und Poster liegen auf dem Server; Kapitel beginnen bei 0 und steigen.
      for (const [, ref] of html.matchAll(/(?:src|poster)="((?:\.\.\/)?(?:video|img)\/[^"]+)"/g)) expect(() => readFileSync(join(site, page, '..', ref!)), ref).not.toThrow();
      expect(html.match(/<track kind="subtitles"/g)).toHaveLength(16);
      for (const [, chapters] of html.matchAll(/<ol class="lern-chapters">([\s\S]*?)<\/ol>/g)) {
        const times = [...chapters!.matchAll(/data-t="(\d+)"/g)].map((m) => Number(m[1]));
        expect(times[0]).toBe(0);
        expect(times).toEqual([...times].sort((a, b) => a - b));
      }
      expect(html).not.toContain('_mL');
      expect(html).toContain('<script type="application/ld+json" id="kurs-videos">');
    }
    expect(JSON.parse(/<script type="application\/ld\+json" id="kurs-videos">([\s\S]*?)<\/script>/.exec(de)![1]!)).toHaveLength(8);
    for (const tag of ['teaser', '1', '2', '3', '4', '5', '6', '7']) for (const l of ['de', 'en']) expect(read(`video/tel-${tag}.${l}.vtt`).startsWith('WEBVTT')).toBe(true);
    for (const page of ['schulung.html', 'en/schulung.html']) expect(read(page)).toContain('href="kurs-telefonie.html"');
    for (const loc of ['kurs-telefonie.html', 'en/kurs-telefonie.html']) expect(read('sitemap.xml')).toContain(`<loc>https://leyonet.ch/${loc}</loc>`);
  });

  it('Bildschirmfotos der Ansichten gibt es hell und dunkel', () => {
    const html = read('index.html');
    for (const [, name, same] of html.matchAll(/data-img="([\w-]+)"( data-dark="same")?/g)) {
      for (const suffix of same ? [''] : ['', '-dark']) for (const size of ['', '-1x']) expect(() => readFileSync(join(site, 'img', `${name}${suffix}${size}.webp`)), `${name}${suffix}${size}`).not.toThrow();
    }
  });

  it('Skripte nur aus eigenen Dateien; einzige Verbindung ist die anonyme Zählung an den eigenen Server', () => {
    const js = readFileSync(join(site, 'js', 'site.js'), 'utf8');
    expect(js).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|EventSource|document\.cookie|localStorage|sessionStorage|indexedDB|innerHTML\s*=/);
    // Genau ein Ziel: app.leyonet.ch/api/hit, per sendBeacon, und nur ohne «Do Not Track»/GPC.
    expect([...js.matchAll(/https:\/\/[a-z.]+\/api\/[a-z]+/g)].map((m) => m[0])).toEqual(['https://app.leyonet.ch/api/hit']);
    expect(js.match(/sendBeacon\(/g)).toHaveLength(1);
    expect(js).toMatch(/globalPrivacyControl/);
    expect(js).toMatch(/doNotTrack/);
    // Keine Gerätemerkmale für Fingerabdrücke (nur grobe Gerätegrösse).
    expect(js).not.toMatch(/userAgent|canvas\.toDataURL|getContext\(|hardwareConcurrency|deviceMemory|plugins/);
    expect(readFileSync(join(site, '.htaccess'), 'utf8')).toMatch(/connect-src https:\/\/app\.leyonet\.ch;/);
  });

  it('Labor: eigene Seite de/en, Skript nur als eigene Datei, Szenarien gibt es, in Sitemap und Datenschutz', () => {
    const ids = SCENARIOS.map((sc) => sc.id);
    const list = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
    for (const page of ['labor.html', 'en/labor.html']) {
      const html = read(page);
      const pre = page.startsWith('en/') ? '../' : '';
      expect(html).toContain(`<script type="module" src="${pre}js/labor.js?v=`);
      for (const css of ['farben', 'aufbau']) expect(html).toContain(`href="${pre}wiki/${css}.css?v=`);
      for (const [, sc] of html.matchAll(/data-labor data-scenario="([\w-]+)"/g)) expect(ids).toContain(sc);
      expect(read('sitemap.xml')).toContain(`<loc>https://leyonet.ch/${page}</loc>`);
    }
    expect(list(read('en/labor.html'), /\sid="([\w-]+)"/g)).toEqual(list(read('labor.html'), /\sid="([\w-]+)"/g));
    // Nur die Labor-Seiten binden das Skript ein; Start-, DC-Seiten laden es erst auf Klick (site.js).
    for (const page of pages) expect(/<script[^>]+labor\.js/.test(read(page)), page).toBe(page === 'labor.html' || page === 'en/labor.html');
    for (const page of ['index.html', 'en/index.html', 'dc.html', 'en/dc.html']) {
      const html = read(page);
      expect(html, page).toContain('data-labor-start');
      for (const [, sc] of html.matchAll(/data-labor-start data-scenario="([\w-]+)"/g)) expect(ids).toContain(sc);
      for (const css of ['farben', 'aufbau']) expect(html, page).toMatch(new RegExp(`href="(\\.\\./)?wiki/${css}\\.css\\?v=`));
    }
    for (const page of ['index.html', 'en/index.html']) expect(read(page)).toContain('href="labor.html"');
    // Gleiche Herkunft und Version wie site.js, keine fremde Adresse.
    expect(read('js/site.js')).toContain("self.getAttribute('src').replace('site.js', 'labor.js')");
    expect(read('datenschutz.vorlage.html')).toContain('labor.html');
  });

  it('Funktionsumfang: de und en mit denselben Karten und Bereichen, jeder Bereich hat einen Filter', () => {
    const cards = (html: string) => [...html.matchAll(/<li class="feat" data-cat="([\w-]+)"( data-new)?>/g)].map((m) => `${m[1]}${m[2] ? '+' : ''}`);
    const de = read('index.html');
    const en = read('en/index.html');
    expect(cards(de).length).toBeGreaterThanOrEqual(25);
    expect(cards(en)).toEqual(cards(de));
    const chips = [...de.matchAll(/data-feat-cat="([\w-]*)"/g)].map((m) => m[1]);
    for (const c of cards(de)) expect(chips).toContain(c.replace('+', ''));
    expect(de).toContain('id="funktionen"');
  });

  it('keine persönlichen Kontaktdaten im Repo: Impressum und Datenschutz als Vorlage mit Platzhaltern, nur info@leyonet.ch', () => {
    expect(pages).toContain('impressum.vorlage.html');
    expect(pages).toContain('datenschutz.vorlage.html');
    for (const page of pages) {
      const html = read(page);
      // Erlaubt ist nur die Projektadresse info@leyonet.ch, keine persönliche Adresse.
      for (const [mail] of html.matchAll(/[\w.-]+(@|\(at\))[\w-]+\.[a-z]{2,}/gi)) expect(mail, page).toMatch(/^info(@|\(at\))leyonet\.ch$/);
      expect(html, page).not.toMatch(/\b\d{4} [A-ZÄÖÜ][a-zäöü]+/);
    }
    // Name und Postadresse bleiben Platzhalter (nur in der echten Datei, nicht im Repo).
    for (const v of ['impressum', 'datenschutz']) expect(read(`${v}.vorlage.html`)).toContain('class="platzhalter"');
  });

  it('Sicherheits-Köpfe in .htaccess', () => {
    const ht = readFileSync(join(site, '.htaccess'), 'utf8');
    expect(ht).toMatch(/Content-Security-Policy "default-src 'none'; script-src 'self'/);
    expect(ht).toContain("frame-ancestors 'none'");
    expect(ht).toContain('Strict-Transport-Security');
    expect(ht).toMatch(/vorlage[\s\S]*Require all denied/);
  });

  it('nur das Wiki darf eingebettet werden, und nur in deep-check', () => {
    const ht = readFileSync(join(site, '.htaccess'), 'utf8');
    const block = /<If "%\{REQUEST_URI\} =~ m#\^\/wiki\/#">([\s\S]*?)<\/If>/.exec(ht);
    expect(block).not.toBeNull();
    expect(block![1]).toContain("frame-ancestors 'self' https://deep-check.ch https://*.deep-check.ch");
    expect(block![1]).toContain('Header always unset X-Frame-Options');
    // Ausserhalb des Blocks bleibt alles gesperrt
    expect(ht.replace(block![0], '')).not.toContain('https://deep-check.ch');
    const js = readFileSync(join(site, 'js', 'site.js'), 'utf8');
    expect(js).toContain("classList.add('eingebettet')");
    expect(js).toMatch(/counting = !optOut && !framed/);
  });

  it('jeder Download hat im Workflow einen festen Dateinamen', () => {
    const files = pages.flatMap((p) => [...read(p).matchAll(/releases\/latest\/download\/([^"]+)"/g)].map((m) => m[1]!));
    expect(files.length).toBeGreaterThanOrEqual(9);
    for (const f of files) expect(workflow, f).toContain(f);
  });
});
