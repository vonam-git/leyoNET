import { describe, expect, it } from 'vitest';
import { setLocale } from '../i18n';
import { examMessage, examSheetsPdf } from './examSheetsPdf';
import { examLink, takeExamLink } from './invite';
import { PdfDoc, textWidth, winAnsi } from './pdf';
import { EXAM_POINTS, buildExamTasks, randomExam } from './exam';

setLocale('de');
const latin1 = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');
/** Text, wie er im Inhaltsstrom steht (WinAnsi, Klammern und Bytes über 126 maskiert). */
const inPdf = (text: string) =>
  winAnsi(text)
    .map((b) => (b === 0x28 || b === 0x29 || b === 0x5c ? `\\${String.fromCharCode(b)}` : b < 32 || b > 126 ? `\\${b.toString(8).padStart(3, '0')}` : String.fromCharCode(b)))
    .join('');

/** Prüft Aufbau und Querverweistabelle: Jeder Eintrag zeigt genau auf «n 0 obj». */
function checkStructure(pdf: string) {
  expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
  expect(pdf.endsWith('%%EOF\n')).toBe(true);
  const xref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)![1]);
  expect(pdf.slice(xref, xref + 4)).toBe('xref');
  const entries = pdf.slice(xref).match(/^\d{10} 00000 n $/gm)!;
  entries.forEach((e, i) => expect(pdf.slice(Number(e.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true));
  for (const m of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) expect(pdf.slice(m.index! + m[0].length + Number(m[1]!), m.index! + m[0].length + Number(m[1]!) + 10)).toBe('\nendstream');
}

describe('PDF-Erzeuger', () => {
  it('WinAnsi: Umlaute, Guillemets, Gedankenstrich, unbekannte Zeichen als ?', () => {
    expect(winAnsi('äöü «x» – €')).toEqual([0xe4, 0xf6, 0xfc, 0x20, 0xab, 0x78, 0xbb, 0x20, 0x96, 0x20, 0x80]);
    expect(winAnsi('→ 🙂')).toEqual([0x2d, 0x3e, 0x20, 0x3f]);
    expect(textWidth(winAnsi('Ä'), 'regular', 10)).toBe(textWidth(winAnsi('A'), 'regular', 10));
  });

  it('gültiger Aufbau, Klammern maskiert, langer Text bricht auf neue Seiten um', () => {
    const doc = new PdfDoc('Test (1)');
    doc.text('Klammer ( und ) und \\ sowie Grösse');
    for (let i = 0; i < 120; i++) doc.text(`Zeile ${i} mit etwas Text, der auch umbrechen darf, wenn er länger wird als eine Zeile auf A4.`);
    const pdf = latin1(doc.bytes());
    checkStructure(pdf);
    expect(pdf).toContain(inPdf('Klammer ( und ) und \\ sowie Grösse'));
    expect(Number(/\/Count (\d+)/.exec(pdf)![1])).toBeGreaterThan(2);
  });
});

describe('Prüfungsblätter als PDF', () => {
  const seats = [
    { id: '01', code: 'ABCD-EFGH', extra: 0, sheet: { title: 'Firma Muster', description: '**Auftrag:** Baue das Netz.\n\n- Router `R1` mit 10.0.0.1/24\n- <script>alert(1)</script>', goals: [{ text: 'PC erreicht R1.', points: 3 }], raster: [{ label: 'Zürich', points: 10 }] } },
    { id: '02', code: 'JKLM-NPQR', extra: 15, sheet: null },
  ];
  const base = { title: 'M117 LB3', label: 'INF22a', minutes: 80, link: 'https://app.leyonet.example/?pruefung', seats };

  it('je Platz eine Seite mit Platz-Code, Link, Zeit, Auftrag und Eigenständigkeitserklärung', () => {
    const pdf = latin1(examSheetsPdf({ ...base, seb: false, declaration: 'Ich habe selbstständig gearbeitet.' }));
    checkStructure(pdf);
    expect(/\/Count (\d+)/.exec(pdf)![1]).toBe('2');
    for (const s of ['ABCD-EFGH', 'JKLM-NPQR', '95 min', 'Auftrag:', 'R1', '10.0.0.1/24', 'https://app.leyonet.example/?pruefung', 'Ich habe selbstst\\344ndig gearbeitet.', 'Ort, Datum', 'Unterschrift', 'Eigenst\\344ndigkeitserkl\\344rung', 'Z\\374rich'])
      expect(pdf, s).toContain(s);
    // Text aus der Prüfungsdatei ist nur Text im PDF; QR-Code als gefüllte Rechtecke.
    expect(pdf).toContain('<script>alert');
    expect(pdf).toMatch(/0 g [\d. ]+ re .* f\n/);
  });

  it('ohne Erklärung keine Unterschrift; mit Safe Exam Browser kein Link und kein QR-Code', () => {
    const pdf = latin1(examSheetsPdf({ ...base, seb: true, declaration: '' }));
    checkStructure(pdf);
    expect(pdf).not.toContain('Unterschrift');
    expect(pdf).not.toContain('?pruefung');
    expect(pdf).toContain('Safe Exam Browser');
  });
});

describe('Text für die Klasse', () => {
  it('kurz: SEB-Datei bzw. Link, Start erst nach Freigabe, Anzahl Monitore, ohne Platz-Code', () => {
    const link = examLink('https://app.leyonet.example/');
    expect(link).toBe('https://app.leyonet.example/?pruefung');
    const text = examMessage({ label: 'INF22a LB3', minutes: 80, link, seb: false, displays: 1 });
    expect(text).toContain('Prüfung «INF22a LB3»');
    expect(text).toContain(link);
    expect(text).toContain('erst, wenn ich sie freigebe');
    expect(text).toContain('Nur 1 Monitor erlaubt');
    const seb = examMessage({ label: 'X', minutes: 10, link, seb: true, displays: 1 });
    expect(seb).not.toContain(link);
    expect(seb).toContain('Hier die SEB-Datei');
    expect(seb.split('\n').filter(Boolean).length).toBeLessThanOrEqual(4);
  });

  it('«?pruefung» wird gelesen und aus der Adresszeile entfernt', () => {
    const replace = (url: string) => history.replaceState(null, '', url);
    if (typeof window === 'undefined' || typeof history === 'undefined') return;
    replace('/?pruefung&x=1');
    expect(takeExamLink()).toBe(true);
    expect(location.search).toBe('?x=1');
    expect(takeExamLink()).toBe(false);
  });
});

describe('Prüfung «Firmennetz»: alles auf zwei Seiten', () => {
  it('mit und ohne QR-Code und Erklärung zwei Seiten; Bewertung passt sich an', () => {
    for (const seed of [5, 17, 99, 1234]) {
      const spec = randomExam(seed, 'A');
      const tasks = buildExamTasks(spec);
      const raster = [...spec.sites.map((s) => ({ label: s.name, points: EXAM_POINTS.site })), { label: 'Transitnetze', points: EXAM_POINTS.transit }, { label: 'Dienste', points: EXAM_POINTS.services }];
      for (const seb of [true, false])
        for (const declaration of ['', 'Ich bestätige, dass ich die Prüfung selbständig gelöst habe.']) {
          const pdf = latin1(
            examSheetsPdf({ title: 'T', label: 'LB3', minutes: 80, link: 'https://app.leyonet.example/', seb, declaration, seats: [{ id: 'A', code: 'ABCD-1234', extra: 0, sheet: { title: tasks.title, description: tasks.description ?? '', goals: tasks.goals.map((g) => ({ text: g.text, points: g.points, section: g.section })), raster } }] }),
          );
          expect(pdf.match(/\/Type \/Page\b/g)?.length, `Variante ${seed}, ${seb ? 'SEB' : 'QR'}, ${declaration ? 'mit' : 'ohne'} Erklärung`).toBe(2);
          expect(pdf).toContain(inPdf('Korrekturraster'));
        }
    }
  });
});

