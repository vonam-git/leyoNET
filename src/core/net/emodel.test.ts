import { describe, expect, it } from 'vitest';
import { CODECS, codecByPt, eModel, ipKbps } from './emodel';

describe('E-Modell (G.107)', () => {
  it('G.711 im LAN: R über 90, MOS um 4.4', () => {
    const q = eModel({ delay: 1, jitter: 0, loss: 0 }, 'pcmu');
    expect(q.r).toBeGreaterThan(90);
    expect(q.mos).toBeGreaterThan(4.3);
    expect(q.mos).toBeLessThanOrEqual(4.5);
  });

  it('G.729 ist schon ohne Störung schlechter (Ie = 11)', () => {
    const g711 = eModel({ delay: 1, jitter: 0, loss: 0 }, 'pcmu');
    const g729 = eModel({ delay: 1, jitter: 0, loss: 0 }, 'g729');
    expect(g729.r).toBeLessThan(g711.r - 10);
    expect(g729.mos).toBeGreaterThan(3.9);
  });

  it('Verlust und lange Laufzeit senken den MOS deutlich', () => {
    expect(eModel({ delay: 1, jitter: 0, loss: 5 }, 'pcmu').mos).toBeLessThan(4);
    expect(eModel({ delay: 1, jitter: 0, loss: 20 }, 'pcmu').mos).toBeLessThan(3);
    expect(eModel({ delay: 400, jitter: 0, loss: 0 }, 'pcmu').mos).toBeLessThan(3.2);
    // Unter 177 ms wirkt die Laufzeit nur schwach.
    expect(eModel({ delay: 100, jitter: 0, loss: 0 }, 'pcmu').mos).toBeGreaterThan(4.2);
  });

  it('Grenzen: MOS bleibt zwischen 1 und 4.5', () => {
    expect(eModel({ delay: 5000, jitter: 500, loss: 100 }, 'g729')).toEqual({ r: 0, mos: 1 });
  });

  it('Bandbreite und Nutzlasttypen (RFC 3551)', () => {
    expect(ipKbps('pcmu')).toBe(80);
    expect(ipKbps('g729')).toBe(24);
    expect([CODECS.pcmu.pt, CODECS.pcma.pt, CODECS.g729.pt]).toEqual([0, 8, 18]);
    expect(codecByPt(18)).toBe('g729');
    expect(codecByPt(undefined)).toBe('pcmu');
    expect(codecByPt(99)).toBe('pcmu');
  });
});
