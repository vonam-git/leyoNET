import { describe, expect, it } from 'vitest';
import { parseExamKey, parseProject, readTasks, type ExamKey, type TaskSet, type Topology } from '../core';
import { setLocale } from '../i18n';
import { cockpitExam } from './examCockpit';
import { asciiName, checkSummary, dossierEntries, examDossier, topologySvg } from './examDossier';
import { safeZipName, zip } from './zip';

setLocale('de');

/** Liest ein ZIP (nur «stored») zurück: Name → Bytes, prüft CRC-Länge und Verzeichnis. */
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let pos = view.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(pos, true)).toBe(0x02014b50);
    const size = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const offset = view.getUint32(pos + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    const localName = view.getUint16(offset + 26, true);
    out.set(name, bytes.subarray(offset + 30 + localName, offset + 30 + localName + size));
    pos += 46 + nameLen;
  }
  return out;
}

async function sample(): Promise<{ learner: { topology: Topology; tasks: TaskSet }; key: ExamKey }> {
  const r = await cockpitExam({ template: 'faults', title: 'LB2 Fehlersuche', seats: 3, minutes: 45, code: 'ABCD12', seed: [5, 6, 7, 8], count: 3 });
  if (!r.ok) throw new Error('exam');
  const parsed = parseProject(JSON.stringify(r.learner));
  if (!parsed.ok || !parsed.tasks) throw new Error('learner');
  const key = parseExamKey(JSON.stringify(r.key), readTasks);
  if (!key.ok) throw new Error('key');
  return { learner: { topology: parsed.topology, tasks: parsed.tasks }, key: key.key };
}

describe('ZIP', () => {
  it('schreibt ein gültiges ZIP mit UTF-8-Namen, sicheren Pfaden und eindeutigen Namen', () => {
    const bytes = zip([
      { name: 'a.txt', data: 'Grüezi' },
      { name: '../böse/../x.txt', data: new Uint8Array([1, 2, 3]) },
      { name: 'a.txt', data: 'zwei' },
    ]);
    const files = unzip(bytes);
    expect([...files.keys()]).toEqual(['a.txt', 'böse/x.txt', 'a (2).txt']);
    expect(new TextDecoder().decode(files.get('a.txt'))).toBe('Grüezi');
    expect(safeZipName('C:\\..\\x')).toBe('C_/x');
  });
});

describe('Prüfungsdossier', () => {
  it('enthält Übersicht, Auftrag, Bewertung, Netzplan, Konfiguration, Adressplan und Dateien zum Wiedereinlesen', async () => {
    const { learner, key } = await sample();
    const offline = new TextEncoder().encode('<!DOCTYPE html><title>leyoNET</title>');
    const entries = dossierEntries({ title: 'LB2 Fehlersuche', label: 'INF24a LB2', minutes: 45, learner, key, offline, version: '1.17.0', now: new Date(2026, 11, 14) });
    const names = entries.map((e) => e.name);
    expect(names.slice(0, 3)).toEqual(['00_Uebersicht.pdf', '01_Auftrag.pdf', '02_Bewertung.pdf']);
    // Fehlersuche: je Platz andere Fehler, also ein Startnetz je Variante.
    expect(names.filter((n) => /^03_Startnetze\/Variante_0\d\/Netzplan\.svg$/.test(n))).toHaveLength(3);
    expect(names).toContain('03_Startnetze/Variante_01/Konfiguration.txt');
    expect(names.filter((n) => n.endsWith('/Adressplan.csv'))).toHaveLength(3);
    expect(names).toEqual(expect.arrayContaining(['leyonet/LB2_Fehlersuche.json', 'leyonet/LB2_Fehlersuche_Schluessel.json', 'leyonet/leyonet.html', 'LIESMICH.txt']));
    for (const n of names) expect(n).toMatch(/^[A-Za-z0-9_./-]+$/);
    // Die Dateien lassen sich wieder einlesen.
    const text = (n: string) => {
      const data = entries.find((e) => e.name === n)!.data;
      return typeof data === 'string' ? data : new TextDecoder().decode(data);
    };
    expect(parseProject(text('leyonet/LB2_Fehlersuche.json')).ok).toBe(true);
    const keyText = text('leyonet/LB2_Fehlersuche_Schluessel.json');
    expect(parseExamKey(keyText, readTasks).ok).toBe(true);
    // Keine Platz-Codes, keine Abgaben: nur die Daten der Prüfung.
    expect(names.some((n) => /abgabe|submission/i.test(n))).toBe(false);
    const pdf = entries[0]!.data as Uint8Array;
    expect(new TextDecoder('latin1').decode(pdf.subarray(0, 5))).toBe('%PDF-');
    const { name, bytes } = examDossier({ title: 'LB2 Fehlersuche', learner, key, version: '1.17.0', now: new Date(2026, 11, 14) });
    expect(name).toBe('LB2_Fehlersuche_2026-12-14_Dossier.zip');
    expect(unzip(bytes).has('leyonet/leyonet.html')).toBe(false);
  });

  it('ohne Schlüssel: keine Bewertung, Auftrag und Netz trotzdem', async () => {
    const { learner } = await sample();
    const names = dossierEntries({ title: 'X', learner, key: null, version: '1.17.0' }).map((e) => e.name);
    expect(names).not.toContain('02_Bewertung.pdf');
    expect(names).not.toContain('leyonet/X_Schluessel.json');
    expect(names).toContain('01_Auftrag.pdf');
  });

  it('ein gemeinsames Startnetz steht oben im Dossier', () => {
    const topology: Topology = { devices: [{ id: 'd1', type: 'pc', name: 'PC 1', position: { x: 0, y: 0 }, interfaces: [{ index: 0, mac: '02:00:00:00:01:00', ip: '192.168.1.10', mask: '255.255.255.0' }] }], cables: [], nextId: 2 };
    const names = dossierEntries({ title: 'Y', learner: { topology, tasks: { title: 'Y', goals: [] } }, key: null, version: '1.17.0' }).map((e) => e.name);
    expect(names).toEqual(expect.arrayContaining(['03_Netzplan_Start.svg', '05_Adressplan_Start.csv']));
  });

  it('Netzplan maskiert Namen, Prüfbaustein und Dateinamen sind lesbar', () => {
    const svg = topologySvg({ devices: [{ id: 'd1', type: 'pc', name: 'PC <1> & "x"', position: { x: 0, y: 0 }, interfaces: [] }], cables: [], nextId: 2 }, 'Plan');
    expect(svg).toContain('PC &lt;1&gt; &amp; &quot;x&quot;');
    expect(svg).not.toContain('<1>');
    expect(checkSummary({ type: 'ping', from: 'PC 1', to: '10.0.0.2' })).toBe('ping · from: PC 1 · to: 10.0.0.2');
    expect(asciiName('Prüfung «Büro» 1/2')).toBe('Pruefung_Buero_1_2');
    expect(asciiName('***')).toBe('Pruefung');
  });
});
