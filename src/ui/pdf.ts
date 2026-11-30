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

export type Font = 'regular' | 'bold' | 'mono' | 'monoBold';
const FONT_ID: Record<Font, string> = { regular: 'F1', bold: 'F2', mono: 'F3', monoBold: 'F4' };

/** Farbe: Grauwert 0 (schwarz) bis 1 (weiss) oder RGB mit Werten 0–1. */
export type Color = number | readonly [number, number, number];
/** Farbe aus «#rrggbb». */
export const hex = (h: string): Color => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const fillOp = (c: Color) => (typeof c === 'number' ? `${n(c)} g` : `${n(c[0])} ${n(c[1])} ${n(c[2])} rg`);
const strokeOp = (c: Color) => (typeof c === 'number' ? `${n(c)} G` : `${n(c[0])} ${n(c[1])} ${n(c[2])} RG`);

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
  if (font === 'mono' || font === 'monoBold') return 600;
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
/** Hintergrund für Code im Fliesstext (wie in leyoNET). */
const CODE_BG: Color = [0.945, 0.953, 0.965];

/** Ein Stück Fliesstext; Absätze bestehen aus mehreren Stücken (fett, Code). */
export interface Run {
  text: string;
  font?: Font;
  color?: Color;
}

export interface TextOptions {
  size?: number;
  font?: Font;
  indent?: number;
  color?: Color;
  /** Rechts freigehaltener Platz (z.B. für Punkte). */
  right?: number;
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

  /** Anzahl Seiten bisher. */
  get pageCount(): number {
    return this.pages.length;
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
  textAt(x: number, y: number, text: string, o: { size?: number; font?: Font; align?: 'left' | 'center' | 'right'; color?: Color } = {}) {
    const size = o.size ?? 10;
    const font = o.font ?? 'regular';
    this.bytesAt(x, y, winAnsi(text), { ...o, size, font });
  }

  private bytesAt(x: number, y: number, bytes: readonly number[], o: { size: number; font: Font; align?: 'left' | 'center' | 'right'; color?: Color }) {
    const w = textWidth(bytes, o.font, o.size);
    const xx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
    this.ops.push(`BT ${fillOp(o.color ?? 0)} /${FONT_ID[o.font]} ${n(o.size)} Tf ${n(xx)} ${n(y)} Td ${pdfString(bytes)} Tj ET`);
  }

  line(x1: number, y1: number, x2: number, y2: number, width = 0.8, color: Color = 0) {
    this.ops.push(`${strokeOp(color)} ${n(width)} w 1 J ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S 0 J`);
  }

  /** Rechteck mit linker unterer Ecke (x, y), auf Wunsch mit runden Ecken (radius). */
  rect(x: number, y: number, w: number, h: number, o: { fill?: Color; stroke?: Color; width?: number; radius?: number } = {}) {
    const paint = o.fill !== undefined && o.stroke !== undefined ? 'B' : o.fill !== undefined ? 'f' : 'S';
    const r = Math.min(o.radius ?? 0, w / 2, h / 2);
    let path = `${n(x)} ${n(y)} ${n(w)} ${n(h)} re`;
    if (r > 0) {
      const k = 0.5523 * r;
      const [x1, y1, x2, y2] = [x, y, x + w, y + h];
      path = [
        `${n(x1 + r)} ${n(y1)} m`,
        `${n(x2 - r)} ${n(y1)} l ${n(x2 - r + k)} ${n(y1)} ${n(x2)} ${n(y1 + r - k)} ${n(x2)} ${n(y1 + r)} c`,
        `${n(x2)} ${n(y2 - r)} l ${n(x2)} ${n(y2 - r + k)} ${n(x2 - r + k)} ${n(y2)} ${n(x2 - r)} ${n(y2)} c`,
        `${n(x1 + r)} ${n(y2)} l ${n(x1 + r - k)} ${n(y2)} ${n(x1)} ${n(y2 - r + k)} ${n(x1)} ${n(y2 - r)} c`,
        `${n(x1)} ${n(y1 + r)} l ${n(x1)} ${n(y1 + r - k)} ${n(x1 + r - k)} ${n(y1)} ${n(x1 + r)} ${n(y1)} c h`,
      ].join(' ');
    }
    this.ops.push(`${strokeOp(o.stroke ?? 0)} ${fillOp(o.fill ?? 1)} ${n(o.width ?? 1)} w ${path} ${paint}`);
  }

  /** Gefüllter Kreis (Mittelpunkt cx, cy). */
  circle(cx: number, cy: number, r: number, fill: Color) {
    this.rect(cx - r, cy - r, 2 * r, 2 * r, { fill, radius: r });
  }

  /** QR-Code (Matrix aus qr.ts) als schwarze Quadrate, linke obere Ecke (x, yTop). */
  qr(matrix: boolean[][], x: number, yTop: number, size: number) {
    const cell = size / matrix.length;
    const parts: string[] = [];
    matrix.forEach((row, r) => row.forEach((on, c) => on && parts.push(`${n(x + c * cell)} ${n(yTop - (r + 1) * cell)} ${n(cell + 0.05)} ${n(cell + 0.05)} re`)));
    this.ops.push(`0 g ${parts.join(' ')} f`);
  }

  /**
   * Absatz mit Umbruch an Wortgrenzen; Stücke können fett, Code oder farbig sein. Code erhält einen
   * hellen Hintergrund wie in leyoNET. Gibt die Grundlinie der ersten Zeile zurück.
   */
  paragraph(runs: readonly Run[], o: TextOptions = {}): number {
    const size = o.size ?? 10;
    const lineH = size * 1.42;
    const x0 = this.left + (o.indent ?? 0);
    const hang = o.bullet ? size * 1.5 : 0;
    const maxW = A4.w - MARGIN - x0 - hang - (o.right ?? 0);
    type Word = { bytes: number[]; font: Font; color: Color };
    // In Wörter (mit folgendem Leerzeichen) zerlegen, Schrift und Farbe je Wort behalten.
    const words: Word[] = [];
    for (const run of runs)
      for (const part of run.text.replace(/\s+/g, ' ').split(/(?<= )/)) if (part) words.push({ bytes: winAnsi(part), font: run.font ?? o.font ?? 'regular', color: run.color ?? o.color ?? 0 });
    let line: Word[] = [];
    let lineW = 0;
    let firstY: number | null = null;
    const flush = () => {
      this.room(lineH);
      this.y -= lineH;
      if (firstY === null) {
        firstY = this.y;
        if (o.bullet) this.textAt(x0, this.y, o.bullet, { size, font: 'bold', color: o.color ?? 0 });
      }
      let x = x0 + hang;
      // Wörter gleicher Schrift und Farbe am Stück ausgeben (kleiner, und der Text bleibt durchsuchbar).
      const groups: Word[] = [];
      for (const w of line) {
        const last = groups.at(-1);
        if (last && last.font === w.font && last.color === w.color) last.bytes.push(...w.bytes);
        else groups.push({ ...w, bytes: [...w.bytes] });
      }
      for (const g of groups) {
        const isMono = g.font === 'mono' || g.font === 'monoBold';
        // Leerzeichen am Ende eines Code-Stücks nicht hinterlegen.
        const trail = isMono && g.bytes.at(-1) === 32 ? 1 : 0;
        const w = textWidth(g.bytes, g.font, size);
        if (isMono) this.rect(x - 1.5, this.y - size * 0.28, w - (trail ? textWidth([32], g.font, size) : 0) + 3, size * 1.12, { fill: CODE_BG, radius: 2 });
        this.bytesAt(x, this.y, g.bytes, { size, font: g.font, color: g.color });
        x += w;
      }
      line = [];
      lineW = 0;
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
            line = [{ ...word, bytes: chunk }];
            flush();
            chunk = [];
          }
          chunk.push(b);
        }
        line = [{ ...word, bytes: chunk }];
        lineW = textWidth(chunk, word.font, size);
        continue;
      }
      line.push(word);
      lineW += w;
    }
    if (line.length || firstY === null) flush();
    return firstY ?? this.y;
  }

  text(text: string, o: TextOptions = {}) {
    for (const para of text.split('\n')) this.paragraph([{ text: para }], o);
  }

  /** Waagrechte Trennlinie über die Breite. */
  rule(color: Color = 0.8) {
    this.room(10);
    this.y -= 4;
    this.line(this.left, this.y, A4.w - MARGIN, this.y, 0.6, color);
    this.y -= 6;
  }

  /** Tabelle; Spaltenbreiten als Anteile, Zellen einzeilig (zu lange werden mit … gekürzt). */
  table(
    columns: { title: string; share?: number; align?: 'left' | 'right' }[],
    rows: string[][],
    o: { size?: number; boldLast?: boolean; head?: Color; headText?: Color; line?: Color; zebra?: Color } = {},
  ) {
    const size = o.size ?? 9;
    const total = columns.reduce((a, c) => a + (c.share ?? 1), 0);
    const widths = columns.map((c) => ((c.share ?? 1) / total) * this.width);
    const h = size * 2;
    // Kurze Tabellen bleiben auf einer Seite.
    const all = h * (rows.length + 1) + 4;
    if (all < A4.h - 2 * MARGIN - 40) this.room(all);
    const row = (cells: string[], kind: 'head' | 'body' | 'total', index: number) => {
      this.room(h);
      const fill = kind === 'head' ? (o.head ?? 0.94) : kind === 'total' ? (o.zebra ?? 0.96) : index % 2 && o.zebra !== undefined ? o.zebra : undefined;
      if (fill !== undefined) this.rect(this.left, this.y - h, this.width, h, { fill });
      this.line(this.left, this.y - h, this.left + this.width, this.y - h, kind === 'head' ? 0.9 : 0.5, o.line ?? 0.75);
      let x = this.left;
      cells.forEach((cell, i) => {
        const w = widths[i]!;
        const font: Font = kind === 'body' ? 'regular' : 'bold';
        let bytes = winAnsi(cell);
        if (textWidth(bytes, font, size) > w - 10) {
          while (bytes.length && textWidth([...bytes, 0x85], font, size) > w - 10) bytes = bytes.slice(0, -1);
          bytes = [...bytes, 0x85];
        }
        const right = columns[i]!.align === 'right';
        this.bytesAt(right ? x + w - 6 : x + 6, this.y - h + size * 0.7, bytes, { size, font, align: right ? 'right' : 'left', color: kind === 'head' ? (o.headText ?? 0) : 0 });
        x += w;
      });
      this.y -= h;
    };
    row(columns.map((c) => c.title), 'head', 0);
    rows.forEach((r, i) => row(r, o.boldLast && i === rows.length - 1 ? 'total' : 'body', i));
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
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    this.pages.forEach((page, i) => {
      const foot = winAnsi(`${page.footer}${page.footer ? '   ·   ' : ''}${i + 1} / ${this.pages.length}`);
      const content = [...page.ops, `0.84 G 0.5 w ${MARGIN} 40 m ${n(A4.w - MARGIN)} 40 l S`, `BT 0.45 g /F1 8 Tf ${MARGIN} 28 Td ${pdfString(foot)} Tj ET`].join('\n');
      add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      const stream = objects.length;
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents ${stream} 0 R >>`);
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
