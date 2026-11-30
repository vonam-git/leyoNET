/**
 * Kleiner PDF-Erzeuger (PDF 1.4) ohne fremde Pakete, für Prüfungsblätter im Browser der Lehrperson.
 * Standardschriften Helvetica, Helvetica-Bold und Courier (in jedem PDF-Leser vorhanden, nichts
 * eingebettet), Zeichensatz WinAnsi (ä, ö, ü, «», –, € …), A4, Absätze mit Umbruch, Fettdruck und
 * Code im Fliesstext, Linien, Rechtecke, Tabellen und QR-Code. Prinzip wie der PDF-Erzeuger von
 * deep-check (gleicher Autor), hier neu in TypeScript geschrieben.
 */

export const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 50;

// Zeichenbreiten (1/1000 em) für ASCII 32–126 aus den Schriftmetriken (AFM) der PDF-Standardschriften.
const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const HELVB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

/** Unicode → Windows-1252 für Zeichen ausserhalb von Latin-1. */
const CP1252: Record<number, number> = { 0x20ac: 0x80, 0x201a: 0x82, 0x201e: 0x84, 0x2026: 0x85, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97 };
/** Zeichen, die WinAnsi nicht kennt, sinngemäss ersetzen. */
const REPLACE: Record<string, string> = { '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '−': '-', '✓': 'ok', '✔': 'ok', '✗': 'x', '′': "'", '\t': '    ', ' ': ' ' };
/** Breite der Sonderzeichen (Helvetica, 1/1000 em); Umlaute haben die Breite ihres Grundbuchstabens. */
const EXTRA: Record<number, number> = { 0x80: 556, 0x85: 1000, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350, 0x96: 556, 0x97: 1000, 0xab: 556, 0xbb: 556, 0xb7: 278, 0xb0: 400, 0xd7: 584, 0xdf: 611 };

export type Font = 'regular' | 'bold' | 'mono';
const FONT_ID: Record<Font, string> = { regular: 'F1', bold: 'F2', mono: 'F3' };

/** Text in WinAnsi-Bytes; unbekannte Zeichen werden «?». */
export function winAnsi(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const r = REPLACE[ch];
    if (r !== undefined) {
      for (const c of r) out.push(c.codePointAt(0)!);
      continue;
    }
    const c = ch.codePointAt(0)!;
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff)) out.push(c);
    else if (CP1252[c]) out.push(CP1252[c]);
    else out.push(0x3f);
  }
  return out;
}

function charWidth(b: number, font: Font): number {
  if (font === 'mono') return 600;
  const table = font === 'bold' ? HELVB : HELV;
  if (b >= 32 && b <= 126) return table[b - 32]!;
  if (EXTRA[b]) return EXTRA[b]!;
  if (b >= 0xc0) {
    // Buchstabe mit Akzent: Breite des Grundbuchstabens.
    const base = String.fromCharCode(b).normalize('NFD').charCodeAt(0);
    if (base >= 32 && base <= 126) return table[base - 32]!;
  }
  return 556;
}

export function textWidth(bytes: readonly number[], font: Font, size: number): number {
  let w = 0;
  for (const b of bytes) w += charWidth(b, font);
  return (w * size) / 1000;
}

const pdfString = (bytes: readonly number[]) =>
  `(${bytes.map((b) => (b === 0x28 || b === 0x29 || b === 0x5c ? `\\${String.fromCharCode(b)}` : b < 32 || b > 126 ? `\\${b.toString(8).padStart(3, '0')}` : String.fromCharCode(b))).join('')})`;
const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** Ein Stück Fliesstext; Absätze bestehen aus mehreren Stücken (fett, Code). */
export interface Run {
  text: string;
  font?: Font;
}

export interface TextOptions {
  size?: number;
  font?: Font;
  indent?: number;
  /** Grauwert 0 (schwarz) bis 1. */
  gray?: number;
  /** Aufzählungszeichen bzw. Nummer vor der ersten Zeile (hängend eingezogen). */
  bullet?: string;
}

export class PdfDoc {
  private pages: { ops: string[]; footer: string }[] = [];
  private ops: string[] = [];
  /** Aktuelle Höhe (von unten, pt). */
  y = 0;
  readonly left = MARGIN;
  readonly width = A4.w - 2 * MARGIN;

  constructor(private readonly title = '') {
    this.newPage('');
  }

  newPage(footer: string) {
    this.ops = [];
    this.pages.push({ ops: this.ops, footer });
    this.y = A4.h - MARGIN;
  }

  /** Fusszeile der aktuellen Seite. */
  setFooter(footer: string) {
    this.pages.at(-1)!.footer = footer;
  }

  /** Platz für h pt; sonst neue Seite mit derselben Fusszeile. */
  room(h: number) {
    if (this.y - h < MARGIN + 20) this.newPage(this.pages.at(-1)!.footer);
  }

  gap(h = 6) {
    this.y -= h;
  }

  /** Text an fester Stelle (x, y von unten). */
  textAt(x: number, y: number, text: string, o: { size?: number; font?: Font; align?: 'left' | 'center' | 'right'; gray?: number } = {}) {
    const size = o.size ?? 10;
    const font = o.font ?? 'regular';
    this.bytesAt(x, y, winAnsi(text), { ...o, size, font });
  }

  private bytesAt(x: number, y: number, bytes: readonly number[], o: { size: number; font: Font; align?: 'left' | 'center' | 'right'; gray?: number }) {
    const w = textWidth(bytes, o.font, o.size);
    const xx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
    this.ops.push(`BT ${n(o.gray ?? 0)} g /${FONT_ID[o.font]} ${n(o.size)} Tf ${n(xx)} ${n(y)} Td ${pdfString(bytes)} Tj ET`);
  }

  line(x1: number, y1: number, x2: number, y2: number, width = 0.8, gray = 0) {
    this.ops.push(`${n(gray)} G ${n(width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`);
  }

  /** Rechteck mit linker unterer Ecke (x, y). */
  rect(x: number, y: number, w: number, h: number, o: { fill?: number; stroke?: number; width?: number } = {}) {
    const paint = o.fill !== undefined && o.stroke !== undefined ? 'B' : o.fill !== undefined ? 'f' : 'S';
    this.ops.push(`${n(o.stroke ?? 0)} G ${n(o.fill ?? 1)} g ${n(o.width ?? 1)} w ${n(x)} ${n(y)} ${n(w)} ${n(h)} re ${paint}`);
  }

  /** QR-Code (Matrix aus qr.ts) als schwarze Quadrate, linke obere Ecke (x, yTop). */
  qr(matrix: boolean[][], x: number, yTop: number, size: number) {
    const cell = size / matrix.length;
    const parts: string[] = [];
    matrix.forEach((row, r) => row.forEach((on, c) => on && parts.push(`${n(x + c * cell)} ${n(yTop - (r + 1) * cell)} ${n(cell + 0.05)} ${n(cell + 0.05)} re`)));
    this.ops.push(`0 g ${parts.join(' ')} f`);
  }

  /** Absatz mit Umbruch an Wortgrenzen; Stücke können fett oder Code sein. */
  paragraph(runs: readonly Run[], o: TextOptions = {}) {
    const size = o.size ?? 10;
    const lineH = size * 1.38;
    const x0 = this.left + (o.indent ?? 0);
    const hang = o.bullet ? size * 1.4 : 0;
    const maxW = A4.w - MARGIN - x0 - hang;
    // In Wörter (mit folgendem Leerzeichen) zerlegen, Schrift je Wort behalten.
    const words: { bytes: number[]; font: Font }[] = [];
    for (const run of runs) for (const part of run.text.replace(/\s+/g, ' ').split(/(?<= )/)) if (part) words.push({ bytes: winAnsi(part), font: run.font ?? o.font ?? 'regular' });
    let line: { bytes: number[]; font: Font }[] = [];
    let lineW = 0;
    let first = true;
    const flush = () => {
      this.room(lineH);
      this.y -= lineH;
      if (first && o.bullet) this.textAt(x0, this.y, o.bullet, { size, gray: o.gray ?? 0 });
      let x = x0 + hang;
      // Wörter gleicher Schrift am Stück ausgeben (kleiner, und der Text bleibt durchsuchbar).
      const groups: { bytes: number[]; font: Font }[] = [];
      for (const w of line) {
        const last = groups.at(-1);
        if (last && last.font === w.font) last.bytes.push(...w.bytes);
        else groups.push({ bytes: [...w.bytes], font: w.font });
      }
      const lastGroup = groups.at(-1);
      if (lastGroup?.bytes.at(-1) === 32) lastGroup.bytes.pop();
      for (const g of groups) {
        this.bytesAt(x, this.y, g.bytes, { size, font: g.font, gray: o.gray ?? 0 });
        x += textWidth(g.bytes, g.font, size);
      }
      line = [];
      lineW = 0;
      first = false;
    };
    for (const word of words) {
      const w = textWidth(word.bytes, word.font, size);
      const visible = textWidth(word.bytes.at(-1) === 32 ? word.bytes.slice(0, -1) : word.bytes, word.font, size);
      if (line.length && lineW + visible > maxW) flush();
      if (!line.length && visible > maxW) {
        // Sehr langes Wort (z.B. Adresse): hart umbrechen.
        let chunk: number[] = [];
        for (const b of word.bytes) {
          if (chunk.length && textWidth([...chunk, b], word.font, size) > maxW) {
            line = [{ bytes: chunk, font: word.font }];
            flush();
            chunk = [];
          }
          chunk.push(b);
        }
        line = [{ bytes: chunk, font: word.font }];
        lineW = textWidth(chunk, word.font, size);
        continue;
      }
      line.push(word);
      lineW += w;
    }
    if (line.length || first) flush();
  }

  text(text: string, o: TextOptions = {}) {
    for (const para of text.split('\n')) this.paragraph([{ text: para }], o);
  }

  /** Waagrechte Trennlinie über die Breite. */
  rule(gray = 0.75) {
    this.room(10);
    this.y -= 4;
    this.line(this.left, this.y, A4.w - MARGIN, this.y, 0.6, gray);
    this.y -= 6;
  }

  /** Tabelle mit Rahmen; Spaltenbreiten als Anteile, Zellen einzeilig (zu lange werden mit … gekürzt). */
  table(columns: { title: string; share?: number; align?: 'left' | 'right' }[], rows: string[][], o: { size?: number; boldLast?: boolean } = {}) {
    const size = o.size ?? 9;
    const total = columns.reduce((a, c) => a + (c.share ?? 1), 0);
    const widths = columns.map((c) => ((c.share ?? 1) / total) * this.width);
    const h = size * 1.9;
    const row = (cells: string[], bold: boolean, shade: boolean) => {
      this.room(h);
      let x = this.left;
      cells.forEach((cell, i) => {
        const w = widths[i]!;
        this.rect(x, this.y - h, w, h, shade ? { fill: 0.94, stroke: 0.6, width: 0.5 } : { stroke: 0.6, width: 0.5 });
        const font: Font = bold ? 'bold' : 'regular';
        let bytes = winAnsi(cell);
        if (textWidth(bytes, font, size) > w - 8) {
          while (bytes.length && textWidth([...bytes, 0x85], font, size) > w - 8) bytes = bytes.slice(0, -1);
          bytes = [...bytes, 0x85];
        }
        const right = columns[i]!.align === 'right';
        this.bytesAt(right ? x + w - 4 : x + 4, this.y - h + size * 0.65, bytes, { size, font, align: right ? 'right' : 'left' });
        x += w;
      });
      this.y -= h;
    };
    row(columns.map((c) => c.title), true, true);
    rows.forEach((r, i) => row(r, !!o.boldLast && i === rows.length - 1, !!o.boldLast && i === rows.length - 1));
    this.y -= 4;
  }

  /** Fertige Datei. */
  bytes(): Uint8Array {
    const objects: string[] = [];
    const add = (s: string) => objects.push(s);
    add(''); // 1: Katalog (unten gesetzt)
    add(''); // 2: Seitenbaum
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    this.pages.forEach((page, i) => {
      const foot = winAnsi(`${page.footer}${page.footer ? '   ·   ' : ''}${i + 1} / ${this.pages.length}`);
      const content = [...page.ops, `BT 0.45 g /F1 8 Tf ${MARGIN} 28 Td ${pdfString(foot)} Tj ET`].join('\n');
      add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      const stream = objects.length;
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${stream} 0 R >>`);
      kids.push(objects.length);
    });
    objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    // Metadaten als UTF-16BE (Hex), damit Umlaute und Gedankenstriche im Leser richtig erscheinen.
    const utf16 = [...this.title.slice(0, 200)].flatMap((ch) => { const c = ch.codePointAt(0)!; return c > 0xffff ? [0xfffd] : [c]; }).map((c) => c.toString(16).padStart(4, '0')).join('');
    add(`<< /Title <FEFF${utf16}> /Producer (leyoNET) >>`);
    const info = objects.length;
    // Alles ist Latin-1 (ein Zeichen = ein Byte), Längen und Versätze darum in Zeichen.
    let out = '%PDF-1.4\n%âãÏÓ\n';
    const offsets: number[] = [];
    objects.forEach((o, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
