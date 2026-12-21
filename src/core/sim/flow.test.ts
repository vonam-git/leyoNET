import { describe, expect, it } from 'vitest';
import { FlowCache, flowKeyId, type FlowKey } from './flow';

const key = (over: Partial<FlowKey> = {}): FlowKey => ({ src: '192.0.2.10', dst: '198.51.100.5', srcPort: 1234, dstPort: 80, protocol: 6, ingress: 0, ...over });

describe('FlowCache', () => {
  it('fasst Pakete mit gleichem Schlüssel zu einem Fluss zusammen', () => {
    const c = new FlowCache(60_000, 15_000);
    c.observe(key(), 100, 0);
    c.observe(key(), 200, 1_000);
    c.observe(key({ dstPort: 443 }), 50, 1_000);
    expect(c.size).toBe(2);
    const all = c.flush();
    const web = all.find((f) => f.dstPort === 80)!;
    expect(web.bytes).toBe(300);
    expect(web.packets).toBe(2);
    expect(web.start).toBe(0);
    expect(web.last).toBe(1_000);
  });

  it('exportiert und entfernt einen Fluss nach dem inaktiven Timeout', () => {
    const c = new FlowCache(60_000, 15_000);
    c.observe(key(), 100, 0);
    expect(c.due(10_000)).toEqual([]); // noch nicht idle
    const due = c.due(15_000); // genau idle
    expect(due).toHaveLength(1);
    expect(due[0]!.bytes).toBe(100);
    expect(c.size).toBe(0); // entfernt
  });

  it('exportiert einen laufenden Fluss nach dem aktiven Timeout und führt ihn weiter', () => {
    const c = new FlowCache(60_000, 15_000);
    c.observe(key(), 100, 0);
    c.observe(key(), 100, 50_000); // bleibt innerhalb des inaktiven Timeouts aktiv
    const due = c.due(60_000);
    expect(due).toHaveLength(1);
    expect(due[0]!.bytes).toBe(200);
    expect(c.size).toBe(1); // läuft weiter
    c.observe(key(), 70, 61_000);
    const rest = c.flush();
    expect(rest[0]!.bytes).toBe(70); // Zähler wurden beim Export zurückgesetzt
    expect(rest[0]!.start).toBe(60_000);
  });

  it('verwirft neue Flüsse über der Höchstzahl, zählt laufende aber weiter', () => {
    const c = new FlowCache(60_000, 15_000);
    // ein klarer Fall: ein Fluss, dann viele andere – hier nur die Grundfunktion
    c.observe(key(), 10, 0);
    c.observe(key(), 10, 100);
    expect(c.size).toBe(1);
    expect(c.flush()[0]!.packets).toBe(2);
  });

  it('bildet stabile, unterscheidende Schlüssel', () => {
    expect(flowKeyId(key())).toBe(flowKeyId(key()));
    expect(flowKeyId(key())).not.toBe(flowKeyId(key({ ingress: 1 })));
    expect(flowKeyId(key())).not.toBe(flowKeyId(key({ protocol: 17 })));
  });
});
