/**
 * Prüfungsdossier für die Ablage: ein ZIP mit allem, was es braucht, um eine Prüfung in Jahren zu
 * verstehen und wieder zu öffnen, auch ohne Server und ohne leyoNET.
 *
 * - 00_Uebersicht.pdf: Eckdaten, Notenskala, Inhalt, Anleitung zum Wiederherstellen
 * - 01_Auftrag.pdf: Auftrag je Variante, wie für die Lernenden (ohne Platz-Code)
 * - 02_Bewertung.pdf: alle Ziele mit Punkten, Prüfbaustein in Worten, Hinweisen und eingebauten Fehlern
 * - 03_Netzplan_*.svg, 04_Konfiguration_*.txt, 05_Adressplan_*.csv: Startnetz je Variante
 * - leyonet/: Prüfungsdatei und Schlüssel (zum Wiedereinlesen) und die Offline-Datei dieser Version
 *
 * Bewusst ohne Abgaben, Platz-Codes und Namen (Personendaten haben eine eigene Aufbewahrungsfrist;
 * dafür gibt es Sicherung und Archiv). Alles entsteht im Browser der Lehrperson.
 */
import { DEVICE_SPECS, pointsOf, serializeExamKey, serializeProject, swissGrade, type ExamKey, type Goal, type TaskSet, type Topology } from '../core';
import { t } from '../i18n';
import { ACCENT, ACCENT_SOFT, INK, MUTED, heading, logo, runs } from './examSheetsPdf';
import { typeLabel } from './labels';
import { configText, networkDocCsv } from './netdoc';
import { A4, PdfDoc } from './pdf';
import { parseRich } from './richText';
import { TAG_HEX } from './tags';
import { zip, type ZipEntry } from './zip';

export interface DossierInput {
  title: string;
  /** Bezeichnung im Cockpit, z.B. «INF24a LB2». */
  label?: string;
  minutes?: number;
  /** Erstellt am (ms). */
  created?: number;
  seats?: number;
  groups?: { name: string; seats: number; factor: number }[];
  /** Prüfungsdatei der Lernenden (Startnetz, Aufträge je Variante, ohne Lösungen). */
  learner: { topology: Topology; tasks: TaskSet };
  key: ExamKey | null;
  /** Offline-Datei `leyonet.html` dieser Version, falls verfügbar. */
  offline?: Uint8Array | null;
  version: string;
  now?: Date;
}

/** Eine Variante: Auftrag und Startnetz aus der Prüfungsdatei, Ziele mit Prüfbausteinen aus dem Schlüssel. */
interface DossierVariant {
  id: string;
  title: string;
  description: string;
  goals: Goal[];
  topology: Topology;
  notes: string[];
}

/** Dateiname aus einem Titel: nur ASCII-Buchstaben, Ziffern, «-» und «_». */
export function asciiName(text: string, fallback = 'Pruefung'): string {
  const s = text
    .replace(/Ä/g, 'Ae')
    .replace(/Ö/g, 'Oe')
    .replace(/Ü/g, 'Ue')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return s || fallback;
}

function variantsOf(input: DossierInput): DossierVariant[] {
  const exam = input.learner.tasks.exam;
  const keyed = new Map((input.key?.variants ?? []).map((v) => [v.id, v]));
  const list = exam?.variants?.length ? exam.variants : [{ id: input.key?.variants[0]?.id ?? '1', title: input.learner.tasks.title, description: input.learner.tasks.description }];
  return list.map((v) => {
    const k = keyed.get(v.id) ?? (keyed.size === 1 ? [...keyed.values()][0] : undefined);
    return {
      id: v.id,
      title: v.title || input.title,
      description: v.description ?? input.learner.tasks.description ?? '',
      goals: k?.tasks.goals ?? ('goals' in v && v.goals ? v.goals : []),
      topology: ('topology' in v && v.topology) || input.learner.topology,
      notes: k?.notes ?? [],
    };
  });
}

/** Prüfbaustein in Worten: Typ und Werte, ohne JSON-Klammern (für das Korrekturraster). */
export function checkSummary(check: Goal['check']): string {
  const parts: string[] = [];
  const value = (v: unknown): string => (Array.isArray(v) ? v.map(value).join(', ') : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k} ${value(x)}`).join(', ') : String(v));
  for (const [k, v] of Object.entries(check)) if (k !== 'type' && v !== undefined && v !== null && v !== '') parts.push(`${k}: ${value(v)}`);
  return `${check.type}${parts.length ? ` · ${parts.join(' · ')}` : ''}`.slice(0, 600);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Netzplan als SVG: Bereiche, Kabel und Geräte an ihren Positionen (Stockwerk 0 bzw. alle). */
export function topologySvg(topology: Topology, title = ''): string {
  const devices = topology.devices;
  const areas = (topology.areas ?? []).filter((a) => a.kind !== 'note');
  const xs = [...devices.map((d) => d.position.x), ...areas.flatMap((a) => [a.x, a.x + a.width])];
  const ys = [...devices.map((d) => d.position.y), ...areas.flatMap((a) => [a.y, a.y + a.height])];
  const pad = 70;
  const minX = (xs.length ? Math.min(...xs) : 0) - pad;
  const minY = (ys.length ? Math.min(...ys) : 0) - pad - (title ? 30 : 0);
  const w = Math.max(200, (xs.length ? Math.max(...xs) : 0) + pad - minX);
  const h = Math.max(150, (ys.length ? Math.max(...ys) : 0) + pad - minY);
  const pos = new Map(devices.map((d) => [d.id, d.position]));
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${w} ${h}" width="${Math.round(w)}" height="${Math.round(h)}" font-family="Helvetica, Arial, sans-serif">`);
  out.push(`<rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="#ffffff"/>`);
  if (title) out.push(`<text x="${minX + 16}" y="${minY + 26}" font-size="18" font-weight="bold" fill="#1f2933">${esc(title)}</text>`);
  for (const a of areas) {
    const c = TAG_HEX[a.color] ?? '#8a8f98';
    out.push(`<rect x="${a.x}" y="${a.y}" width="${a.width}" height="${a.height}" rx="10" fill="${c}" fill-opacity="0.12" stroke="${c}" stroke-width="2"/>`);
    out.push(`<text x="${a.x + 10}" y="${a.y + 20}" font-size="13" font-weight="bold" fill="${c}">${esc(a.title)}${a.network ? ` · ${esc(a.network)}` : ''}${a.vlan ? ` · VLAN ${a.vlan}` : ''}</text>`);
  }
  for (const c of topology.cables) {
    const a = pos.get(c.a.device);
    const b = pos.get(c.b.device);
    if (!a || !b) continue;
    const dash = c.medium === 'wireless' || c.medium === 'cellular' ? ' stroke-dasharray="6 5"' : '';
    const color = c.medium === 'fiber' ? '#d97706' : c.medium === 'serial' ? '#b91c1c' : '#5b6573';
    out.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}" stroke-width="2"${dash}/>`);
  }
  for (const d of devices) {
    const { x, y } = d.position;
    const role = DEVICE_SPECS[d.type].role;
    const fill = role === 'endpoint' ? '#eaf1fc' : role === 'routing' ? '#fde8e8' : '#e8f5ec';
    out.push(`<rect x="${x - 26}" y="${y - 20}" width="52" height="40" rx="8" fill="${fill}" stroke="#1f2933" stroke-width="1.2"/>`);
    out.push(`<text x="${x}" y="${y + 4}" font-size="9" text-anchor="middle" fill="#5b6573">${esc(typeLabel(d.type).replace(/­/g, '').slice(0, 12))}</text>`);
    out.push(`<text x="${x}" y="${y + 36}" font-size="12" font-weight="bold" text-anchor="middle" fill="#1f2933">${esc(d.name)}</text>`);
  }
  out.push('</svg>');
  return out.join('\n') + '\n';
}

const dateText = (d: Date) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;

function header(pdf: PdfDoc, kicker: string, title: string) {
  const top = pdf.y;
  const right = A4.w - pdf.left;
  logo(pdf, pdf.left, top);
  pdf.textAt(pdf.left, top - 36, kicker.toUpperCase(), { size: 8.5, font: 'bold', color: ACCENT });
  pdf.textAt(pdf.left, top - 57, title.slice(0, 70), { size: 18, font: 'bold', color: INK });
  pdf.y = top - 70;
  pdf.line(pdf.left, pdf.y, right, pdf.y, 2, ACCENT);
  pdf.gap(16);
}

/** Auftragstext (leichtes Markdown wie in der App) wie auf dem Prüfungsblatt. */
function description(pdf: PdfDoc, text: string) {
  for (const block of parseRich(text)) {
    if (block.kind === 'page') continue;
    if (block.kind === 'p') pdf.paragraph(runs(block.parts), { size: 10 });
    else block.items.forEach((item, i) => pdf.paragraph(runs(item), { size: 10, indent: 4, bullet: block.kind === 'ol' ? `${i + 1}.` : '•', color: ACCENT }));
    pdf.gap(5);
  }
}

function overviewPdf(input: DossierInput, variants: DossierVariant[], files: string[], now: Date): Uint8Array {
  const pdf = new PdfDoc(t('dossier.overview.title'));
  pdf.setFooter(`${input.label || input.title} · ${t('dossier.footer', { date: dateText(now), version: input.version })}`);
  header(pdf, t('dossier.kicker'), input.title);
  const max = variants[0] ? variants[0].goals.reduce((s, g) => s + pointsOf(g), 0) : 0;
  const facts: [string, string][] = [
    [t('dossier.facts.label'), input.label || input.title],
    [t('dossier.facts.created'), input.created ? dateText(new Date(input.created)) : '–'],
    [t('dossier.facts.exported'), dateText(now)],
    [t('dossier.facts.minutes'), input.minutes ? `${input.minutes} min` : '–'],
    [t('dossier.facts.variants'), String(variants.length)],
    [t('dossier.facts.points'), max ? String(max) : '–'],
    [t('dossier.facts.version'), `leyoNET ${input.version}`],
  ];
  if (input.seats) facts.push([t('dossier.facts.seats'), String(input.seats)]);
  if (input.groups && input.groups.length > 1) facts.push([t('dossier.facts.groups'), input.groups.map((g) => `${g.name} (${g.seats}${g.factor !== 1 ? `, ×${g.factor}` : ''})`).join(', ')]);
  for (const [k, v] of facts) {
    pdf.room(16);
    const first = pdf.paragraph([{ text: v, color: INK }], { size: 10, indent: 150 });
    pdf.textAt(pdf.left, first, k, { size: 10, font: 'bold', color: MUTED });
    pdf.gap(3);
  }
  if (max) {
    heading(pdf, t('dossier.grades.title'));
    pdf.text(t('dossier.grades.formula'), { size: 9.5, color: MUTED });
    pdf.gap(4);
    const steps = [6, 5.5, 5, 4.5, 4, 3.5, 3, 2];
    const cells = steps.map((g) => {
      // kleinste Punktzahl für diese Note (auf halbe Punkte)
      let p = 0;
      while (p <= max && swissGrade(p, max) < g) p += 0.5;
      return p <= max ? t('dossier.grades.cell', { grade: g.toFixed(1), points: p }) : '';
    });
    pdf.text(cells.filter(Boolean).join('   ·   '), { size: 9.5 });
  }
  heading(pdf, t('dossier.contents.title'));
  for (const f of files) pdf.text(f, { size: 9.5, font: 'mono', bullet: '•', indent: 12 });
  heading(pdf, t('dossier.restore.title'));
  const steps = [t('dossier.restore.step1'), t('dossier.restore.step2'), t('dossier.restore.step3'), t('dossier.restore.step4')];
  steps.forEach((s, i) => pdf.text(s, { size: 10, bullet: `${i + 1}.`, indent: 16 }));
  pdf.gap(6);
  pdf.text(t('dossier.privacy'), { size: 9, color: MUTED });
  return pdf.bytes();
}

function taskPdf(input: DossierInput, variants: DossierVariant[]): Uint8Array {
  const pdf = new PdfDoc(t('dossier.task.title'));
  variants.forEach((v, i) => {
    const footer = `${input.label || input.title} · ${t('dossier.variant', { id: v.id })}`;
    if (i > 0) pdf.newPage(footer);
    else pdf.setFooter(footer);
    header(pdf, `${t('dossier.task.title')} · ${t('dossier.variant', { id: v.id })}`, v.title);
    if (input.minutes) pdf.text(`${t('exam.sheet.duration')}: ${input.minutes} min`, { size: 10, font: 'bold' });
    pdf.gap(6);
    if (v.description) description(pdf, v.description);
    heading(pdf, t('dossier.task.goals'));
    v.goals.forEach((g, k) => pdf.paragraph([{ text: g.text }], { size: 10, bullet: `${k + 1}.`, indent: 18, right: 40 }));
  });
  return pdf.bytes();
}

function gradingPdf(input: DossierInput, variants: DossierVariant[]): Uint8Array {
  const pdf = new PdfDoc(t('dossier.grading.title'));
  variants.forEach((v, i) => {
    const footer = `${input.label || input.title} · ${t('dossier.grading.title')} · ${t('dossier.variant', { id: v.id })}`;
    if (i > 0) pdf.newPage(footer);
    else pdf.setFooter(footer);
    header(pdf, `${t('dossier.grading.title')} · ${t('dossier.variant', { id: v.id })}`, v.title);
    const total = v.goals.reduce((s, g) => s + pointsOf(g), 0);
    pdf.text(t('dossier.grading.total', { n: total }), { size: 10, font: 'bold' });
    let section = '';
    v.goals.forEach((g, k) => {
      if (g.section && g.section !== section) {
        section = g.section;
        heading(pdf, section);
      }
      pdf.room(40);
      const first = pdf.paragraph([{ text: g.text, font: 'bold' }], { size: 10, bullet: `${k + 1}.`, indent: 18, right: 50 });
      pdf.textAt(A4.w - pdf.left, first, `${pointsOf(g)} P.`, { size: 10, font: 'bold', align: 'right', color: ACCENT });
      pdf.paragraph([{ text: checkSummary(g.check), font: 'mono', color: MUTED }], { size: 8.5, indent: 18 });
      if (g.hint) pdf.paragraph([{ text: `${t('dossier.grading.hint')}: ${g.hint}`, color: MUTED }], { size: 8.5, indent: 18 });
      pdf.gap(4);
    });
    if (v.notes.length) {
      heading(pdf, t('dossier.grading.notes'));
      for (const n of v.notes) pdf.text(n, { size: 9.5, bullet: '•', indent: 12 });
    }
  });
  if (!variants.some((v) => v.goals.length)) {
    pdf.rect(pdf.left, pdf.y - 40, pdf.width, 40, { fill: ACCENT_SOFT, radius: 8 });
    pdf.textAt(pdf.left + 12, pdf.y - 24, t('dossier.grading.noKey'), { size: 10, color: INK });
  }
  return pdf.bytes();
}

/** Alle Dateien des Dossiers (Name und Inhalt), in der Reihenfolge im ZIP. */
export function dossierEntries(input: DossierInput): ZipEntry[] {
  const now = input.now ?? new Date();
  const variants = variantsOf(input);
  const base = asciiName(input.title);
  // Gleiche Startnetze (z.B. «alle dieselbe Aufgabe») nur einmal.
  const nets = new Map<string, { ids: string[]; topology: Topology }>();
  for (const v of variants) {
    const k = JSON.stringify(v.topology);
    const hit = nets.get(k);
    if (hit) hit.ids.push(v.id);
    else nets.set(k, { ids: [v.id], topology: v.topology });
  }
  const netFiles: ZipEntry[] = [];
  for (const { ids, topology } of nets.values()) {
    // Ein Startnetz: oben im Dossier. Mehrere (Fehlersuche: je Platz andere Fehler): Ordner je Variante.
    const one = nets.size === 1;
    const name = (n: string, file: string) => (one ? `${n}_${file}_Start` : `03_Startnetze/Variante_${asciiName(ids[0]!, 'x')}/${file}`);
    const label = one ? t('dossier.netStart') : `${t('dossier.netStart')} · ${t('dossier.variant', { id: ids.join(', ') })}`;
    if (topology.devices.length) {
      netFiles.push({ name: `${name('03', 'Netzplan')}.svg`, data: topologySvg(topology, label) });
      const config = configText(topology);
      if (config) netFiles.push({ name: `${name('04', 'Konfiguration')}.txt`, data: config });
      // BOM, damit Excel die Umlaute richtig liest.
      netFiles.push({ name: `${name('05', 'Adressplan')}.csv`, data: '\ufeff' + networkDocCsv(topology) });
    }
  }
  const tail: ZipEntry[] = [{ name: `leyonet/${base}.json`, data: serializeProject(input.learner.topology, input.learner.tasks) }];
  if (input.key) tail.push({ name: `leyonet/${base}_Schluessel.json`, data: serializeExamKey(input.key) });
  if (input.offline?.length) tail.push({ name: 'leyonet/leyonet.html', data: input.offline });
  tail.push({ name: 'LIESMICH.txt', data: readme(input, now) });
  const names = ['00_Uebersicht.pdf', '01_Auftrag.pdf', ...(input.key ? ['02_Bewertung.pdf'] : []), ...netFiles.map((f) => f.name), ...tail.map((f) => f.name)];
  return [
    { name: '00_Uebersicht.pdf', data: overviewPdf(input, variants, names, now) },
    { name: '01_Auftrag.pdf', data: taskPdf(input, variants) },
    ...(input.key ? [{ name: '02_Bewertung.pdf', data: gradingPdf(input, variants) }] : []),
    ...netFiles,
    ...tail,
  ];
}

function readme(input: DossierInput, now: Date): string {
  return [
    `${input.title}${input.label && input.label !== input.title ? ` (${input.label})` : ''}`,
    t('dossier.footer', { date: dateText(now), version: input.version }),
    '',
    t('dossier.restore.title'),
    `1. ${t('dossier.restore.step1')}`,
    `2. ${t('dossier.restore.step2')}`,
    `3. ${t('dossier.restore.step3')}`,
    `4. ${t('dossier.restore.step4')}`,
    '',
    t('dossier.privacy'),
    '',
  ].join('\r\n');
}

/** Das Dossier als ZIP und sein Dateiname «Titel_Datum_Dossier.zip». */
export function examDossier(input: DossierInput): { name: string; bytes: Uint8Array } {
  const now = input.now ?? new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return { name: `${asciiName(input.title)}_${date}_Dossier.zip`, bytes: zip(dossierEntries(input), now) };
}
