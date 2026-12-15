/**
 * Sprach-Codecs und Gesprächsqualität nach dem E-Modell (ITU-T G.107).
 *
 * Codecs mit statischen RTP-Nutzlasttypen (RFC 3551): G.711 µ-law (PCMU, 0), G.711 A-law
 * (PCMA, 8) und G.729 (18). Alle senden alle 20 ms ein Paket.
 *
 * E-Modell, vereinfacht für den Unterricht:
 *   R = 93.2 − Id − Ie,eff
 *   Id: Beeinträchtigung durch Verzögerung, Näherung der G.107-Kurve für die Laufzeit Ta in
 *       eine Richtung: Id = 0.024·Ta + 0.11·(Ta − 177.3)·H(Ta − 177.3). Ta = gemessene Laufzeit
 *       + 20 ms Paketierung + Verzögerung des Codecs + Jitter-Puffer (doppelter Jitter).
 *   Ie,eff = Ie + (95 − Ie) · Ppl / (Ppl + Bpl): Verlust Ppl in %, zufällig verteilt (BurstR = 1).
 *       Ie und Bpl je Codec aus ITU-T G.113, Anhang I (G.711 mit Verdeckung von Paketverlusten).
 *   MOS = 1 + 0.035·R + R·(R − 60)·(100 − R)·7·10⁻⁶ (G.107, Anhang B).
 * Echo, Lärm und Lautstärke bleiben bei den Standardwerten (deshalb 93.2 als Höchstwert).
 */
export const CODEC_IDS = ['pcmu', 'pcma', 'g729'] as const;
export type Codec = (typeof CODEC_IDS)[number];

export interface CodecInfo {
  /** RTP-Nutzlasttyp (RFC 3551). */
  pt: number;
  /** Name im SDP (a=rtpmap). */
  sdp: string;
  label: string;
  /** Nutzlast je Paket (20 ms) in Bytes. */
  bytes: number;
  /** Bitrate des Codecs in kbit/s. */
  kbps: number;
  /** Beeinträchtigung durch den Codec (Ie) und Robustheit gegen Verlust (Bpl), G.113. */
  ie: number;
  bpl: number;
  /** Verzögerung des Codecs (Rahmen und Vorschau) in ms. */
  delay: number;
  /** Füllbyte für Stille. */
  silence: number;
}

export const CODECS: Record<Codec, CodecInfo> = {
  pcmu: { pt: 0, sdp: 'PCMU', label: 'G.711 µ-law', bytes: 160, kbps: 64, ie: 0, bpl: 25.1, delay: 0, silence: 0xff },
  pcma: { pt: 8, sdp: 'PCMA', label: 'G.711 A-law', bytes: 160, kbps: 64, ie: 0, bpl: 25.1, delay: 0, silence: 0xd5 },
  g729: { pt: 18, sdp: 'G729', label: 'G.729', bytes: 20, kbps: 8, ie: 11, bpl: 19, delay: 15, silence: 0x00 },
};

/** Ohne Einstellung bietet ein Telefon alle Codecs an, G.711 µ-law zuerst. */
export const DEFAULT_CODECS: readonly Codec[] = CODEC_IDS;

export function codecByPt(pt: number | undefined): Codec {
  return CODEC_IDS.find((c) => CODECS[c].pt === (pt ?? 0)) ?? 'pcmu';
}

/** Bandbreite eines Gesprächs in eine Richtung auf IP-Ebene (RTP 12 + UDP 8 + IPv4 20 Bytes, 50 Pakete/s). */
export function ipKbps(codec: Codec): number {
  return ((CODECS[codec].bytes + 40) * 8 * 50) / 1000;
}

/** R-Faktor und MOS aus Laufzeit (ms), Jitter (ms) und Verlust (%). */
export function eModel(s: { delay: number; jitter: number; loss: number }, codec: Codec): { r: number; mos: number } {
  const c = CODECS[codec];
  const ta = s.delay + 20 + c.delay + 2 * s.jitter;
  const id = 0.024 * ta + (ta > 177.3 ? 0.11 * (ta - 177.3) : 0);
  const ieEff = c.ie + ((95 - c.ie) * s.loss) / (s.loss + c.bpl);
  const r = Math.max(0, Math.min(100, 93.2 - id - ieEff));
  const mos = r <= 0 ? 1 : 1 + 0.035 * r + r * (r - 60) * (100 - r) * 7e-6;
  return { r: Math.round(r * 10) / 10, mos: Math.round(Math.min(4.5, Math.max(1, mos)) * 100) / 100 };
}
