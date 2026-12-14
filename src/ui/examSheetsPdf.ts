// Prüfungsblätter als PDF im Aussehen von leyoNET (Logo, Akzentfarbe, Karten wie in der App), Prinzip
// wie die Aufgabenblätter von deep-check: je Platz ein Abschnitt, der auf einer neuen Seite beginnt, mit
// Zugang (Platz-Code, Link, QR-Code), Feld für den Namen, Auftrag, Zielen nach Teilen, Korrekturraster
// und auf Wunsch der Eigenständigkeitserklärung mit Ort, Datum und Unterschrift.
// Alles entsteht im Browser der Lehrperson; Text aus der Prüfungsdatei wird nur als Text gesetzt.

import { t } from '../i18n';
import { A4, PdfDoc, hex, type Color, type Run } from './pdf';
import { qrMatrix } from './qr';
import { parseInline, parseRich, type Inline } from './richText';
import type { SheetSeat } from './seatCards';
import { TAG_HEX } from './tags';

export interface ExamSheetsPdfOptions {
  title: string;
  label: string;
  minutes: number;
  /** Link, der «Prüfung beitreten» öffnet (ohne Platz-Code). */
  link: string;
  /** Nur im Safe Exam Browser: kein Link und kein QR-Code. */
  seb: boolean;
  seats: SheetSeat[];
  /** Text der Eigenständigkeitserklärung; leer = ohne Erklärung. */
  declaration: string;
}

/** Farben von leyoNET (app.css, Logo). */
export const ACCENT = hex('#1d5fd6');
export const ACCENT_DARK = hex('#17489f');
export const ACCENT_SOFT = hex('#eaf1fc');
export const INK = hex('#1f2933');
export const MUTED = hex('#5b6573');
export const LINE = hex('#d5dbe3');
const LOGO_GREY = hex('#8a8f98');
const WHITE: Color = 1;

export const runs = (parts: Inline[]): Run[] =>
  parts.map((p) =>
    // Farbmarke: Farbname fett in dieser Farbe (die Standardschriften kennen kein Farbquadrat).
    p.kind === 'color'
      ? { text: t(`color.${p.color}`), font: 'bold', color: hex(TAG_HEX[p.color]) }
      : { text: p.text, font: p.kind === 'bold' ? 'bold' : p.kind === 'text' ? 'regular' : 'mono', color: p.kind === 'bold' ? ACCENT_DARK : INK },
  );

/** Logo «leyoNET» als Vektorzeichnung (nach branding/leyoNET.svg), linke obere Ecke bei (x, top). */
export function logo(pdf: PdfDoc, x: number, top: number, scale = 0.2) {
  const X = (v: number) => x + (v - 43) * scale;
  const Y = (v: number) => top - (v - 61) * scale;
  const w = 5 * scale;
  const dot = (cx: number, cy: number) => pdf.circle(X(cx), Y(cy), 5 * scale, LOGO_GREY);
  pdf.line(X(48), Y(66), X(48), Y(116), w, LOGO_GREY);
  dot(48, 66);
  dot(48, 116);
  pdf.textAt(X(76), Y(120), 'e', { size: 88 * scale, font: 'mono', color: LOGO_GREY });
  pdf.textAt(X(188), Y(120), 'o', { size: 88 * scale, font: 'mono', color: LOGO_GREY });
  pdf.line(X(140), Y(85), X(158), Y(110), w, LOGO_GREY);
  pdf.line(X(158), Y(110), X(180), Y(85), w, LOGO_GREY);
  pdf.line(X(158), Y(110), X(144), Y(136), w, LOGO_GREY);
  dot(140, 85);
  dot(180, 85);
  dot(144, 136);
  pdf.textAt(X(244), Y(120), 'NET', { size: 112 * scale, font: 'monoBold', color: INK });
}

/** Abschnittstitel: farbiger Balken, Titel, feine Linie. */
export function heading(pdf: PdfDoc, text: string) {
  pdf.room(48);
  pdf.gap(12);
  pdf.rect(pdf.left, pdf.y - 12, 4, 13, { fill: ACCENT, radius: 1 });
  pdf.textAt(pdf.left + 11, pdf.y - 10.5, text, { size: 12.5, font: 'bold', color: INK });
  pdf.gap(17);
  pdf.line(pdf.left, pdf.y, A4.w - pdf.left, pdf.y, 0.5, LINE);
  pdf.gap(3);
}

export function examSheetsPdf(o: ExamSheetsPdfOptions): Uint8Array {
  const pdf = new PdfDoc(t('examSheets.title', { label: o.label }));
  const qr = o.seb ? null : qrMatrix(o.link);
  const right = A4.w - pdf.left;
  o.seats.forEach((seat, index) => {
    const footer = `${o.label} · ${t('exam.seatWord')} ${seat.id}`;
    if (index > 0) pdf.newPage(footer);
    else pdf.setFooter(footer);
    const sheet = seat.sheet;
    const total = sheet ? (sheet.raster.length ? sheet.raster.reduce((a, r) => a + r.points, 0) : sheet.goals.reduce((a, g) => a + (g.points ?? 1), 0)) : 0;
    // Auftrag mit Seitenumbruch (Prüfung «Firmennetz»): alles auf zwei Seiten. Die Bewertung kommt
    // in den Rest der zweiten Seite, so gross wie möglich (Schrift kleiner, zwei Spalten, zuletzt nur
    // das Korrekturraster), die Erklärung etwas enger darunter;
    // der Auftrag ist etwas kleiner gesetzt.
    const twoPages = !!sheet?.description && parseRich(sheet.description).some((b) => b.kind === 'page');
    const textSize = twoPages ? 9.5 : 10;

    // --- Kopf: Logo, Bezeichnung, Titel, Platz ---------------------------------------
    const top = pdf.y;
    logo(pdf, pdf.left, top);
    pdf.textAt(pdf.left, top - 36, o.label.toUpperCase(), { size: 8.5, font: 'bold', color: ACCENT });
    pdf.textAt(pdf.left, top - 57, sheet?.title || o.title, { size: 18, font: 'bold', color: INK });
    pdf.rect(right - 64, top - 58, 64, 58, { fill: ACCENT, radius: 9 });
    pdf.textAt(right - 32, top - 17, t('exam.seatWord').toUpperCase(), { size: 7.5, font: 'bold', align: 'center', color: hex('#cfe0fb') });
    pdf.textAt(right - 32, top - 46, seat.id, { size: 24, font: 'bold', align: 'center', color: WHITE });
    pdf.y = top - 70;
    pdf.line(pdf.left, pdf.y, right, pdf.y, 2, ACCENT);
    pdf.gap(14);

    // --- Zugang: Karte mit Platz-Code, Schritten und QR-Code ----------------------------
    const cardTop = pdf.y;
    const pad = 14;
    const cardH = qr ? 108 : 84;
    pdf.rect(pdf.left, cardTop - cardH, pdf.width, cardH, { fill: ACCENT_SOFT, radius: 10 });
    pdf.textAt(pdf.left + pad, cardTop - 20, t('examSheets.code').toUpperCase(), { size: 7.5, font: 'bold', color: MUTED });
    pdf.rect(pdf.left + pad, cardTop - 64, 140, 36, { fill: WHITE, stroke: ACCENT, width: 1.2, radius: 6 });
    pdf.textAt(pdf.left + pad + 70, cardTop - 52, seat.code, { size: 17, font: 'monoBold', align: 'center', color: INK });
    const sx = pdf.left + pad + 162;
    pdf.textAt(sx, cardTop - 20, t('examSheets.start').toUpperCase(), { size: 7.5, font: 'bold', color: MUTED });
    const steps = [o.seb ? t('examSheets.pdf.sebStep1') : t('examSheets.pdf.step1'), t('examSheets.pdf.step2'), t('examSheets.pdf.step3')];
    steps.forEach((s, i) => {
      const y = cardTop - 37 - i * 16;
      pdf.circle(sx + 6, y + 3, 6.2, ACCENT);
      pdf.textAt(sx + 6, y, String(i + 1), { size: 8, font: 'bold', align: 'center', color: WHITE });
      pdf.textAt(sx + 18, y, s, { size: 9.5, color: INK });
    });
    if (qr) {
      const q = 70;
      pdf.rect(right - pad - q - 6, cardTop - pad - q - 2, q + 12, q + 12, { fill: WHITE, radius: 6 });
      pdf.qr(qr, right - pad - q, cardTop - pad + 4, q);
      pdf.textAt(pdf.left + pad, cardTop - cardH + 13, `${t('examSheets.pdf.link')} ${o.link}`, { size: 8.5, font: 'mono', color: ACCENT_DARK });
    }
    pdf.y = cardTop - cardH - 18;

    // --- Name, Dauer, Punkte ----------------------------------------------------------
    const fy = pdf.y;
    pdf.textAt(pdf.left, fy, t('examSheets.pdf.name').replace(/:$/, '').toUpperCase(), { size: 7.5, font: 'bold', color: MUTED });
    pdf.line(pdf.left, fy - 24, pdf.left + 250, fy - 24, 0.8, MUTED);
    const facts: [string, string][] = [[t('exam.sheet.duration'), `${o.minutes + seat.extra} min`]];
    if (total) facts.push([t('exam.sheet.points'), String(total)]);
    facts.forEach(([k, v], i) => {
      const x = pdf.left + 290 + i * 110;
      pdf.textAt(x, fy, k.toUpperCase(), { size: 7.5, font: 'bold', color: MUTED });
      pdf.textAt(x, fy - 19, v, { size: 14, font: 'bold', color: INK });
    });
    if (seat.extra) pdf.textAt(pdf.left + 290, fy - 31, t('examSheets.extra', { min: seat.extra }), { size: 7.5, color: MUTED });
    pdf.y = fy - 40;
    pdf.paragraph([{ text: `${t('examSheets.rules')}: `, font: 'bold', color: MUTED }, { text: `${t('examSheets.rulesText')} ${t('examSheets.pdf.paper')}`, color: MUTED }], { size: 8.5 });

    // --- Auftrag ------------------------------------------------------------------------
    if (sheet?.description) {
      heading(pdf, t('examSheets.task'));
      for (const block of parseRich(sheet.description)) {
        if (block.kind === 'page') {
          pdf.newPage(footer);
          continue;
        }
        if (block.kind === 'p') pdf.paragraph(runs(block.parts), { size: textSize });
        else block.items.forEach((item, i) => pdf.paragraph(runs(item), { size: textSize, indent: 4, bullet: block.kind === 'ol' ? `${i + 1}.` : '•', color: ACCENT }));
        pdf.gap(twoPages ? 4 : 5);
      }
    }

    // --- Bewertung: Ziele nach Teilen (Punkte rechtsbündig) und Korrekturraster ------------
    if (sheet) {
      const reserve = declarationHeight(pdf, o.declaration, twoPages);
      const fit = twoPages ? EVALUATION_LAYOUTS.find((layout) => fitsOnPage(pdf, (dry) => evaluation(dry, sheet, total, layout), reserve)) : undefined;
      // Passt nichts (z.B. mit langer Erklärung): die kleinste Form, die Erklärung folgt danach.
      evaluation(pdf, sheet, total, fit ?? (twoPages ? EVALUATION_LAYOUTS.at(-1)! : EVALUATION_LAYOUTS[0]!));
    }

    // --- Eigenständigkeitserklärung mit Ort, Datum und Unterschrift ------------------------
    const declaration = o.declaration.trim();
    if (declaration) {
      // Grob geschätzte Höhe, damit Kasten und Unterschrift auf derselben Seite bleiben.
      pdf.room(declarationHeight(pdf, declaration, twoPages));
      const c = twoPages ? 0.65 : 1;
      pdf.gap(16 * c);
      const page = pdf.pageCount;
      const boxTop = pdf.y;
      pdf.gap(8);
      pdf.textAt(pdf.left + 16, pdf.y - 10, t('examSheets.pdf.declarationTitle'), { size: twoPages ? 10.5 : 11.5, font: 'bold', color: INK });
      pdf.gap(twoPages ? 12 : 15);
      for (const para of declaration.split('\n')) pdf.paragraph([{ text: para, color: INK }], { size: twoPages ? 8.5 : 9.5, indent: 16, right: 16 });
      pdf.gap(38 * c);
      pdf.line(pdf.left + 16, pdf.y, pdf.left + 215, pdf.y, 0.8, MUTED);
      pdf.line(pdf.left + 255, pdf.y, right - 16, pdf.y, 0.8, MUTED);
      pdf.textAt(pdf.left + 16, pdf.y - 11, t('examSheets.pdf.placeDate'), { size: 8, color: MUTED });
      pdf.textAt(pdf.left + 255, pdf.y - 11, t('examSheets.pdf.signature'), { size: 8, color: MUTED });
      pdf.gap(22 * c);
      // Rahmen erst jetzt, wenn die Höhe bekannt ist (nur ohne Seitenwechsel dazwischen).
      if (pdf.pageCount === page) {
        pdf.rect(pdf.left, pdf.y, pdf.width, boxTop - pdf.y, { stroke: LINE, width: 1, radius: 10 });
        pdf.rect(pdf.left, pdf.y + 10, 3.5, boxTop - pdf.y - 20, { fill: ACCENT, radius: 1.5 });
      }
    }
  });
  return pdf.bytes();
}

/** Grob geschätzte Höhe der Eigenständigkeitserklärung, damit Kasten und Unterschrift zusammenbleiben. */
function declarationHeight(pdf: PdfDoc, declaration: string, compact = false): number {
  const text = declaration.trim();
  if (!text) return 0;
  const lines = text.split('\n').reduce((a, p) => a + Math.max(1, Math.ceil((p.length * (compact ? 4.2 : 4.7)) / (pdf.width - 28))), 0);
  return compact ? 80 + lines * 12 : 110 + lines * 13.5;
}

/** Schriftgrösse und Spalten der Bewertung, vom grössten zum kleinsten. */
interface EvaluationLayout {
  size: number;
  columns: 1 | 2;
  /** Nur das Korrekturraster mit Hinweis (die Ziele stehen in leyoNET unter «Aufgabe»). */
  rasterOnly?: boolean;
}
const EVALUATION_LAYOUTS: EvaluationLayout[] = [
  { size: 10, columns: 1 },
  { size: 9, columns: 1 },
  { size: 8.5, columns: 2 },
  { size: 8, columns: 2 },
  { size: 7.5, columns: 2 },
  { size: 7, columns: 2 },
  { size: 6.5, columns: 2 },
  { size: 9, columns: 1, rasterOnly: true },
  { size: 8, columns: 1, rasterOnly: true },
];

/** Probelauf auf einem leeren Blatt ab derselben Höhe: passt `draw` (plus `reserve`) auf die Seite? */
function fitsOnPage(pdf: PdfDoc, draw: (dry: PdfDoc) => void, reserve: number): boolean {
  const dry = new PdfDoc();
  const bottom = dry.y; // Oberkante einer neuen Seite
  dry.y = pdf.y;
  draw(dry);
  // Unterer Rand wie PdfDoc.room: Seitenhöhe minus Oberkante plus 20 pt.
  return dry.pageCount === 1 && dry.y - reserve >= A4.h - bottom + 20;
}

/** Ziele (eine oder zwei Spalten) und Korrekturraster. */
function evaluation(pdf: PdfDoc, sheet: NonNullable<SheetSeat['sheet']>, total: number, layout: EvaluationLayout) {
  const { size, columns } = layout;
  const small = size < 10;
  if (layout.rasterOnly && sheet.raster.length) {
    heading(pdf, t('exam.sheet.raster'));
    pdf.paragraph([{ text: t('examSheets.goalsInApp', { n: sheet.goals.length }), color: MUTED }], { size: Math.min(9, size) });
    pdf.gap(4);
  } else if (sheet.goals.length) {
    heading(pdf, t('examSheets.goals'));
    const gutter = 14;
    const colW = columns === 2 ? (pdf.width - gutter) / 2 : pdf.width;
    const pointsW = size * 3.4;
    // Zwei Spalten: etwa gleich viele Ziele links und rechts; ein Teil-Titel wandert mit.
    const split = columns === 2 ? Math.ceil(sheet.goals.length / 2) : sheet.goals.length;
    const top = pdf.y;
    let lowest = pdf.y;
    let section: string | undefined;
    sheet.goals.forEach((g, i) => {
      const col = i < split ? 0 : 1;
      if (col === 1 && i === split) {
        lowest = Math.min(lowest, pdf.y);
        pdf.y = top;
        section = undefined;
      }
      const x = col * (colW + gutter);
      const colRight = pdf.left + x + colW;
      if (g.section && g.section !== section) {
        section = g.section;
        if (columns === 1) pdf.room(34);
        pdf.gap(small ? 3 : 6);
        pdf.textAt(pdf.left + x, pdf.y - size * 0.9, g.section.toUpperCase(), { size: Math.min(7.5, size * 0.85), font: 'bold', color: ACCENT });
        pdf.gap(size * 1.1);
      }
      const y = pdf.paragraph(runs(parseInline(g.text)), { size, indent: x + 2, bullet: `${i + 1}.`, color: ACCENT, right: A4.w - pdf.left - colRight + pointsW });
      if (g.points !== undefined) pdf.textAt(colRight, y, `${g.points} ${t('examSheets.pointsShort')}`, { size: size * 0.9, font: 'bold', align: 'right', color: MUTED });
      pdf.gap(small ? 0.5 : 2);
    });
    pdf.y = Math.min(lowest, pdf.y);
  }
  if (sheet.raster.length) {
    const rowH = Math.min(9, size) * 2;
    if (!layout.rasterOnly) {
      // Titel und Tabelle zusammenhalten.
      pdf.room(52 + rowH * (sheet.raster.length + 2));
      heading(pdf, t('exam.sheet.raster'));
      pdf.gap(2);
    }
    pdf.table(
      [{ title: t('exam.sheet.part'), share: 4 }, { title: t('exam.sheet.possible'), share: 1.4, align: 'right' }, { title: t('exam.sheet.reached'), share: 1.4, align: 'right' }],
      [...sheet.raster.map((r) => [r.label, String(r.points), '']), ['Total', String(total), '']],
      { size: Math.min(9, size), boldLast: true, head: ACCENT_SOFT, headText: ACCENT_DARK, line: LINE, zebra: hex('#f7f9fc') },
    );
  }
}

/** Text für Teams o.ä.: kurz, ohne Platz-Codes. Mit SEB: Datei öffnen; sonst Link. */
export function examMessage(o: { label: string; minutes: number; link: string; seb: boolean; displays: number; startPassword?: string }): string {
  const text = t(o.seb ? 'examMessage.seb' : 'examMessage.text', { label: o.label, min: o.minutes, link: o.link, n: o.displays });
  // Startpasswort der SEB-Datei (Konfigurationspasswort): SEB fragt beim Öffnen danach.
  const pw = o.seb ? o.startPassword?.trim() : '';
  return pw ? `${text}\n\n${t('examMessage.startPassword', { pw })}` : text;
}
