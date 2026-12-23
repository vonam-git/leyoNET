/**
 * Symbole der Geräte als Daten: dieselben Zeichnungen in der App (DeviceIcon.svelte) und im Wiki
 * (src/wiki/build.ts). Eigene, schlichte Symbole (keine fremden Grafiken, siehe docs/herkunft.md).
 * Koordinaten um den Mittelpunkt, Platz etwa −28…28 × −24…24.
 * Klasse «line»: nur Kontur; «fill»: ausgefüllt in der Farbe der Rolle; «warn»: oranges Warnzeichen,
 * «mark»: helles Zeichen darauf; sonst Fläche mit Rand.
 */
import type { DeviceType } from '../core';

export interface IconShape {
  tag: 'rect' | 'circle' | 'path';
  cls?: 'line' | 'fill' | 'warn' | 'mark';
  attrs: Record<string, string | number>;
}

const rect = (x: number, y: number, width: number, height: number, rx: number): IconShape => ({ tag: 'rect', attrs: { x, y, width, height, rx } });
const circle = (cx: number, cy: number, r: number, cls?: 'fill'): IconShape => ({ tag: 'circle', ...(cls ? { cls } : {}), attrs: { cx, cy, r } });
const path = (d: string): IconShape => ({ tag: 'path', attrs: { d } });
const line = (d: string): IconShape => ({ tag: 'path', cls: 'line', attrs: { d } });

const ICONS: Record<string, IconShape[]> = {
  notebook: [rect(-17, -18, 34, 23, 2), path('M-24 8 H24 L20 15 H-20 Z')],
  // Angreifer: blaues Notebook mit orangem Warndreieck auf dem Bildschirm.
  'notebook:attacker': [rect(-17, -18, 34, 23, 2), path('M-24 8 H24 L20 15 H-20 Z'), { tag: 'path', cls: 'warn', attrs: { d: 'M0 -16 L11 3 H-11 Z' } }, { tag: 'path', cls: 'mark', attrs: { d: 'M0 -9 V-4 M0 -0.5 V0' } }],
  pc: [rect(-24, -18, 30, 22, 2), line('M-9 4 V10 M-15 11 H-3'), rect(11, -18, 13, 30, 2), line('M14 -12 H21 M14 -7 H21')],
  'server:rack': [rect(-24, -13, 48, 11, 2), rect(-24, 1, 48, 11, 2), line('M-18 -7.5 H-6 M-18 6.5 H-6'), circle(17, -7.5, 1.8, 'fill'), circle(17, 6.5, 1.8, 'fill')],
  // Load Balancer: flaches Gehäuse, von einem Eingang verzweigen drei Wege.
  'server:loadbalancer': [rect(-24, -16, 48, 32, 3), circle(-13, 0, 3, 'fill'), line('M-10 0 H-2 M-2 0 L12 -9 M-2 0 H12 M-2 0 L12 9'), circle(15, -9, 2.2, 'fill'), circle(15, 0, 2.2, 'fill'), circle(15, 9, 2.2, 'fill')],
  server: [rect(-13, -20, 26, 40, 3), line('M-8 -13 H8 M-8 -7 H8 M-8 -1 H8'), circle(0, 12, 2.2, 'fill')],

  // NAS: Mehrschacht-Gehäuse mit drei Laufwerksschächten und je einer Aktivitäts-LED.
  nas: [rect(-15, -17, 30, 34, 3), rect(-10, -12, 20, 7, 1), rect(-10, -3, 20, 7, 1), rect(-10, 6, 20, 7, 1), circle(6, -8.5, 1.3, 'fill'), circle(6, 0.5, 1.3, 'fill'), circle(6, 9.5, 1.3, 'fill')],
  // IP-Telefon: Hörer links, Gehäuse mit Anzeige und Tasten.
  ipphone: [path('M-24 -13 Q-24 -18 -19 -18 H-14 Q-9 -18 -9 -13 V11 Q-9 16 -14 16 H-19 Q-24 16 -24 11 Z'), rect(-4, -15, 28, 31, 3), rect(1, -11, 18, 7, 1), circle(4, 3, 1.5, 'fill'), circle(10, 3, 1.5, 'fill'), circle(16, 3, 1.5, 'fill'), circle(4, 9, 1.5, 'fill'), circle(10, 9, 1.5, 'fill'), circle(16, 9, 1.5, 'fill')],
  // IP-Kamera: Gehäuse mit Objektiv, Halterung an der Wand.
  camera: [rect(-20, -14, 34, 17, 4), circle(14, -5.5, 6), circle(14, -5.5, 2.4, 'fill'), line('M-6 3 V11 M-16 15 H4 M-6 11 L-12 15 M-6 11 L0 15'), line('M-15 -8 H-5')],
  // Schwenkbare Kamera: Kuppel unter der Deckenhalterung.
  'camera:ptz': [rect(-20, -16, 40, 9, 3), path('M-15 -7 H15 A15 15 0 0 1 -15 -7 Z'), circle(0, 1, 4, 'fill'), line('M-6 13 Q0 16 6 13')],
  // Drucker: Papier oben hinein, Gehäuse mit Anzeige, bedrucktes Blatt vorne heraus.
  printer: [rect(-13, -21, 26, 9, 1), rect(-20, -12, 40, 18, 3), circle(14, -3, 1.8, 'fill'), line('M-15 -7 H6'), rect(-13, 6, 26, 13, 1), line('M-8 11 H8 M-8 15 H8')],
  // Smartphone/Tablet: flaches Gerät mit grossem Bildschirm, Hörerschlitz oben, Taste unten.
  smartphone: [rect(-11, -20, 22, 40, 4), rect(-8, -15, 16, 26, 1), line('M-3 -17 H3'), circle(0, 15, 2, 'fill')],
  // Fernseher/Display: breiter Bildschirm auf einem Fuss.
  display: [rect(-22, -15, 44, 26, 2), rect(-18, -11, 36, 18, 1), line('M0 11 V17 M-11 18 H11')],
  sensor: [rect(-12, -4, 20, 22, 3), circle(-2, 7, 3, 'fill'), path('M6 -6 A12 12 0 0 1 14 2'), path('M9 -10 A18 18 0 0 1 20 1')],
  clientgroup: [rect(-8, -20, 26, 18, 2), rect(-16, -12, 26, 18, 2), rect(-24, -4, 26, 18, 2), line('M-11 14 V19 M-17 19 H-5')],
  switch: [rect(-25, -12, 50, 24, 4), line('M-14 -5 H14 M9 -8 L14 -5 L9 -2 M14 5 H-14 M-9 2 L-14 5 L-9 8')],
  l3switch: [rect(-25, -12, 50, 24, 4), line('M-14 -5 H6 M1 -8 L6 -5 L1 -2 M6 5 H-14 M-9 2 L-14 5 L-9 8'), circle(16, 0, 6), line('M13 0 H19 M16 -3 V3')],
  accesspoint: [rect(-20, 2, 40, 13, 4), line('M-11 -7 Q0 -17 11 -7 M-6.5 -3 Q0 -9 6.5 -3'), circle(0, 1, 2, 'fill'), line('M-12 9 H-10 M-6 9 H-4')],
  // WLAN-Controller: flaches Rackgerät mit Funkbögen und drei Verbindungen zu Access Points.
  wlc: [rect(-24, 0, 48, 14, 3), line('M-11 -9 Q0 -19 11 -9 M-6 -5 Q0 -11 6 -5'), circle(0, -2, 2, 'fill'), line('M-16 7 H-12 M-8 7 H-4 M8 7 H16')],
  router: [circle(0, 0, 20), line('M-5 -5 L-12 -12 M-12 -7 V-12 H-7 M5 5 L12 12 M12 7 V12 H7 M5 -5 L12 -12 M7 -12 H12 V-7 M-5 5 L-12 12 M-7 12 H-12 V7')],
  // Firewall: Mauer aus versetzten Ziegeln.
  firewall: [rect(-21, -16, 42, 32, 3), line('M-21 -5.3 H21 M-21 5.3 H21 M-7 -16 V-5.3 M7 -16 V-5.3 M-14 -5.3 V5.3 M0 -5.3 V5.3 M14 -5.3 V5.3 M-7 5.3 V16 M7 5.3 V16')],
  // Internet-Box: Gehäuse in Hausform (Heimanschluss), Zugang oben, vier LAN-Buchsen unten.
  cpe: [path('M-22 13 V-3 L0 -17 L22 -3 V13 Z'), line('M0 -17 V-23 M-4 -21 Q0 -25 4 -21'), line('M-14 7 H-10 M-5 7 H-1 M4 7 H8 M13 7 H17'), circle(0, -3, 2.4, 'fill')],
  internet: [path('M-16 12 H16 A10 10 0 0 0 15 -7 A13 13 0 0 0 -9 -11 A11 11 0 0 0 -16 12 Z'), line('M-9 3 H9 M0 -6 V12 M-6 -3 Q0 3 -6 9 M6 -3 Q0 3 6 9')],
  cloud: [path('M-16 12 H16 A9 9 0 0 0 14 -5 A11 11 0 0 0 -3 -11 A10 10 0 0 0 -17 -1 A8 8 0 0 0 -16 12 Z'), rect(-5, 1, 10, 9, 1.5), path('M-2.6 1 V-1.6 A2.6 2.6 0 0 1 2.6 -1.6 V1'), circle(0, 5, 1.1, 'fill')],
  // Alles Übrige (Modem): flaches Gehäuse mit Signal.
  other: [rect(-23, -6, 46, 18, 4), line('M-9 -12 Q0 -20 9 -12 M-5 -10 Q0 -14 5 -10'), line('M-14 3 H-12 M-7 3 H-5 M0 3 H2')],
};

/** Formen eines Symbols (Variante «rack» nur beim Server). */
export function iconShapes(type: DeviceType | string, variant?: string): IconShape[] {
  return ICONS[variant ? `${type}:${variant}` : type] ?? ICONS[type] ?? ICONS.other!;
}

const esc = (s: string | number) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Symbol als eigenständiges SVG (Wiki). Farben über die Klasse role-… aus farben.css. */
export function iconSvg(type: DeviceType | string, role: string, size = 48, variant?: string): string {
  const shapes = iconShapes(type, variant)
    .map((s) => `<${s.tag}${s.cls ? ` class="${s.cls}"` : ''}${Object.entries(s.attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}/>`)
    .join('');
  return `<svg class="dev-icon role-${esc(role)}" viewBox="-28 -24 56 48" width="${size}" height="${Math.round((size * 48) / 56)}" aria-hidden="true" focusable="false">${shapes}</svg>`;
}
