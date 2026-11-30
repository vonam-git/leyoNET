// Prüfungsblätter als PDF (wie die Aufgabenblätter von deep-check): je Platz ein Abschnitt, der auf
// einer neuen Seite beginnt, mit Zugang (Platz-Code, Link, QR-Code), Feld für den Namen, Auftrag,
// Zielen, Korrekturraster und auf Wunsch der Eigenständigkeitserklärung mit Ort, Datum und Unterschrift.
// Alles entsteht im Browser der Lehrperson; Text aus der Prüfungsdatei wird nur als Text gesetzt.

import { t } from '../i18n';
import { A4, PdfDoc, type Run } from './pdf';
import { qrMatrix } from './qr';
import { parseInline, parseRich, type Inline } from './richText';
import type { SheetSeat } from './seatCards';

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

const runs = (parts: Inline[]): Run[] => parts.map((p) => ({ text: p.text, font: p.kind === 'bold' ? 'bold' : p.kind === 'text' ? 'regular' : 'mono' }));

export function examSheetsPdf(o: ExamSheetsPdfOptions): Uint8Array {
  const pdf = new PdfDoc(t('examSheets.title', { label: o.label }));
  const qr = o.seb ? null : qrMatrix(o.link);
  o.seats.forEach((seat, index) => {
    const footer = `${o.label} · ${t('exam.seatWord')} ${seat.id}`;
    if (index > 0) pdf.newPage(footer);
    else pdf.setFooter(footer);
    const sheet = seat.sheet;
    const total = sheet ? (sheet.raster.length ? sheet.raster.reduce((a, r) => a + r.points, 0) : sheet.goals.reduce((a, g) => a + (g.points ?? 1), 0)) : 0;
    const right = A4.w - pdf.left;

    // Kopf: Bezeichnung, Titel, Platz-Nummer im Kasten.
    const top = pdf.y;
    pdf.textAt(pdf.left, top - 9, o.label.toUpperCase(), { size: 8.5, gray: 0.4 });
    pdf.textAt(pdf.left, top - 28, sheet?.title || o.title, { size: 16, font: 'bold' });
    pdf.rect(right - 70, top - 44, 70, 44, { stroke: 0, width: 1.5 });
    pdf.textAt(right - 35, top - 13, t('exam.seatWord'), { size: 8.5, align: 'center', gray: 0.35 });
    pdf.textAt(right - 35, top - 36, seat.id, { size: 20, font: 'bold', align: 'center' });
    pdf.y = top - 52;
    pdf.line(pdf.left, pdf.y, right, pdf.y, 1.5);
    pdf.gap(10);

    // Zugang: Platz-Code, Schritte, QR-Code zum Link.
    const boxTop = pdf.y;
    const boxH = 92;
    pdf.rect(pdf.left, boxTop - 62, 150, 62, { stroke: 0, width: 1.5 });
    pdf.textAt(pdf.left + 75, boxTop - 16, t('examSheets.code'), { size: 9, align: 'center', gray: 0.35 });
    pdf.textAt(pdf.left + 75, boxTop - 44, seat.code, { size: 17, font: 'mono', align: 'center' });
    const sx = pdf.left + 166;
    pdf.textAt(sx, boxTop - 12, t('examSheets.start'), { size: 10, font: 'bold' });
    const steps = o.seb ? [t('examSheets.pdf.sebStep1'), t('examSheets.pdf.step2'), t('examSheets.pdf.step3')] : [t('examSheets.pdf.step1'), t('examSheets.pdf.step2'), t('examSheets.pdf.step3')];
    steps.forEach((s, i) => pdf.textAt(sx, boxTop - 28 - i * 14, `${i + 1}. ${s}`, { size: 9 }));
    if (qr) {
      pdf.qr(qr, right - 72, boxTop, 72);
      pdf.textAt(pdf.left, boxTop - 80, `${t('examSheets.pdf.link')} ${o.link}`, { size: 9, font: 'mono' });
    }
    pdf.y = boxTop - boxH;

    // Name, Zeit, Punkte.
    pdf.gap(10);
    pdf.textAt(pdf.left, pdf.y, `${t('examSheets.pdf.name')}`, { size: 10 });
    pdf.line(pdf.left + 92, pdf.y - 2, pdf.left + 270, pdf.y - 2);
    const facts = [`${t('exam.sheet.duration')}: ${o.minutes + seat.extra} min${seat.extra ? ` (${t('examSheets.extra', { min: seat.extra })})` : ''}`, total ? `${t('exam.sheet.points')}: ${total}` : ''].filter(Boolean);
    facts.forEach((f, i) => pdf.textAt(right, pdf.y - i * 13, f, { size: 9, align: 'right' }));
    pdf.gap(Math.max(18, facts.length * 13 + 4));
    pdf.text(`${t('examSheets.rules')}: ${t('examSheets.rulesText')} ${t('examSheets.pdf.paper')}`, { size: 8.5, gray: 0.25 });
    pdf.rule();

    // Auftrag (Absätze, Listen, fett, Befehle), Ziele, Raster.
    if (sheet?.description) {
      pdf.text(t('examSheets.task'), { size: 11.5, font: 'bold' });
      pdf.gap(2);
      for (const block of parseRich(sheet.description)) {
        if (block.kind === 'p') pdf.paragraph(runs(block.parts), { size: 10 });
        else block.items.forEach((item, i) => pdf.paragraph(runs(item), { size: 10, indent: 6, bullet: block.kind === 'ol' ? `${i + 1}.` : '•' }));
        pdf.gap(3);
      }
    }
    if (sheet?.goals.length) {
      pdf.gap(4);
      pdf.text(t('examSheets.goals'), { size: 11.5, font: 'bold' });
      pdf.gap(2);
      sheet.goals.forEach((g, i) =>
        pdf.paragraph([...runs(parseInline(g.text)), ...(g.points !== undefined ? [{ text: ` (${g.points} ${t('examSheets.pointsShort')})` }] : [])], { size: 10, indent: 6, bullet: `${i + 1}.` }),
      );
    }
    if (sheet?.raster.length) {
      pdf.gap(8);
      pdf.text(t('exam.sheet.raster'), { size: 11.5, font: 'bold' });
      pdf.gap(4);
      pdf.table(
        [{ title: t('exam.sheet.part'), share: 4 }, { title: t('exam.sheet.possible'), share: 1.4, align: 'right' }, { title: t('exam.sheet.reached'), share: 1.4, align: 'right' }],
        [...sheet.raster.map((r) => [r.label, String(r.points), '']), ['Total', String(total), '']],
        { boldLast: true },
      );
    }

    // Eigenständigkeitserklärung mit Ort, Datum und Unterschrift.
    if (o.declaration.trim()) {
      pdf.room(150);
      pdf.gap(6);
      pdf.rule(0.4);
      pdf.text(t('examSheets.pdf.declarationTitle'), { size: 11.5, font: 'bold' });
      pdf.gap(2);
      pdf.text(o.declaration.trim(), { size: 9.5 });
      pdf.gap(34);
      pdf.line(pdf.left, pdf.y, pdf.left + 200, pdf.y);
      pdf.line(pdf.left + 250, pdf.y, right, pdf.y);
      pdf.textAt(pdf.left, pdf.y - 11, t('examSheets.pdf.placeDate'), { size: 8, gray: 0.35 });
      pdf.textAt(pdf.left + 250, pdf.y - 11, t('examSheets.pdf.signature'), { size: 8, gray: 0.35 });
      pdf.gap(16);
    }
  });
  return pdf.bytes();
}

/** Text für Teams o.ä.: Link zur Prüfung und kurze Begründung, ohne Platz-Codes. */
export function examMessage(o: { label: string; minutes: number; link: string; seb: boolean }): string {
  return t(o.seb ? 'examMessage.seb' : 'examMessage.text', { label: o.label, min: o.minutes, link: o.link });
}
