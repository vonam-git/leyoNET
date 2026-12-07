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
const ACCENT = hex('#1d5fd6');
const ACCENT_DARK = hex('#17489f');
const ACCENT_SOFT = hex('#eaf1fc');
const INK = hex('#1f2933');
const MUTED = hex('#5b6573');
const LINE = hex('#d5dbe3');
const LOGO_GREY = hex('#8a8f98');
const WHITE: Color = 1;

const runs = (parts: Inline[]): Run[] =>
  parts.map((p) =>
    // Farbmarke: Farbname fett in dieser Farbe (die Standardschriften kennen kein Farbquadrat).
    p.kind === 'color'
      ? { text: t(`color.${p.color}`), font: 'bold', color: hex(TAG_HEX[p.color]) }
      : { text: p.text, font: p.kind === 'bold' ? 'bold' : p.kind === 'text' ? 'regular' : 'mono', color: p.kind === 'bold' ? ACCENT_DARK : INK },
  );

/** Logo «leyoNET» als Vektorzeichnung (nach branding/leyoNET.svg), linke obere Ecke bei (x, top). */
function logo(pdf: PdfDoc, x: number, top: number, scale = 0.2) {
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
function heading(pdf: PdfDoc, text: string) {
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
        if (block.kind === 'p') pdf.paragraph(runs(block.parts), { size: 10 });
        else block.items.forEach((item, i) => pdf.paragraph(runs(item), { size: 10, indent: 4, bullet: block.kind === 'ol' ? `${i + 1}.` : '•', color: ACCENT }));
        pdf.gap(5);
      }
    }

    // --- Ziele nach Teilen, Punkte rechtsbündig -------------------------------------------
    if (sheet?.goals.length) {
      // Auftrag mit Seitenumbruch (zwei Auftragsseiten): Ziele auf einer eigenen Seite.
      if (sheet.description && parseRich(sheet.description).some((b) => b.kind === 'page')) pdf.newPage(footer);
      heading(pdf, t('examSheets.goals'));
      let section: string | undefined;
      sheet.goals.forEach((g, i) => {
        if (g.section && g.section !== section) {
          section = g.section;
          pdf.room(34);
          pdf.gap(6);
          pdf.textAt(pdf.left, pdf.y - 9, g.section.toUpperCase(), { size: 7.5, font: 'bold', color: ACCENT });
          pdf.gap(11);
        }
        const y = pdf.paragraph(runs(parseInline(g.text)), { size: 10, indent: 4, bullet: `${i + 1}.`, color: ACCENT, right: 52 });
        if (g.points !== undefined) pdf.textAt(right, y, `${g.points} ${t('examSheets.pointsShort')}`, { size: 9, font: 'bold', align: 'right', color: MUTED });
        pdf.gap(2);
      });
    }

    // --- Korrekturraster ------------------------------------------------------------------
    if (sheet?.raster.length) {
      // Titel und Tabelle zusammenhalten.
      pdf.room(52 + 18 * (sheet.raster.length + 2));
      heading(pdf, t('exam.sheet.raster'));
      pdf.gap(2);
      pdf.table(
        [{ title: t('exam.sheet.part'), share: 4 }, { title: t('exam.sheet.possible'), share: 1.4, align: 'right' }, { title: t('exam.sheet.reached'), share: 1.4, align: 'right' }],
        [...sheet.raster.map((r) => [r.label, String(r.points), '']), ['Total', String(total), '']],
        { boldLast: true, head: ACCENT_SOFT, headText: ACCENT_DARK, line: LINE, zebra: hex('#f7f9fc') },
      );
    }

    // --- Eigenständigkeitserklärung mit Ort, Datum und Unterschrift ------------------------
    const declaration = o.declaration.trim();
    if (declaration) {
      // Grob geschätzte Höhe, damit Kasten und Unterschrift auf derselben Seite bleiben.
      const lines = declaration.split('\n').reduce((a, p) => a + Math.max(1, Math.ceil((p.length * 4.7) / (pdf.width - 28))), 0);
      pdf.room(110 + lines * 13.5);
      pdf.gap(16);
      const page = pdf.pageCount;
      const boxTop = pdf.y;
      pdf.gap(8);
      pdf.textAt(pdf.left + 16, pdf.y - 10, t('examSheets.pdf.declarationTitle'), { size: 11.5, font: 'bold', color: INK });
      pdf.gap(15);
      for (const para of declaration.split('\n')) pdf.paragraph([{ text: para, color: INK }], { size: 9.5, indent: 16, right: 16 });
      pdf.gap(38);
      pdf.line(pdf.left + 16, pdf.y, pdf.left + 215, pdf.y, 0.8, MUTED);
      pdf.line(pdf.left + 255, pdf.y, right - 16, pdf.y, 0.8, MUTED);
      pdf.textAt(pdf.left + 16, pdf.y - 11, t('examSheets.pdf.placeDate'), { size: 8, color: MUTED });
      pdf.textAt(pdf.left + 255, pdf.y - 11, t('examSheets.pdf.signature'), { size: 8, color: MUTED });
      pdf.gap(22);
      // Rahmen erst jetzt, wenn die Höhe bekannt ist (nur ohne Seitenwechsel dazwischen).
      if (pdf.pageCount === page) {
        pdf.rect(pdf.left, pdf.y, pdf.width, boxTop - pdf.y, { stroke: LINE, width: 1, radius: 10 });
        pdf.rect(pdf.left, pdf.y + 10, 3.5, boxTop - pdf.y - 20, { fill: ACCENT, radius: 1.5 });
      }
    }
  });
  return pdf.bytes();
}

/** Text für Teams o.ä.: kurz, ohne Platz-Codes. Mit SEB: Datei öffnen; sonst Link. */
export function examMessage(o: { label: string; minutes: number; link: string; seb: boolean; displays: number; startPassword?: string }): string {
  const text = t(o.seb ? 'examMessage.seb' : 'examMessage.text', { label: o.label, min: o.minutes, link: o.link, n: o.displays });
  // Startpasswort der SEB-Datei (Konfigurationspasswort): SEB fragt beim Öffnen danach.
  const pw = o.seb ? o.startPassword?.trim() : '';
  return pw ? `${text}\n\n${t('examMessage.startPassword', { pw })}` : text;
}
