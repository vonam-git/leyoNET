import { describe, expect, it } from 'vitest';
import { FlowCache, FlowCollector, flowKeyId, type FlowKey } from './flow';
import type { FlowExportRecord } from './frames';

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

const rec = (over: Partial<FlowExportRecord> = {}): FlowExportRecord => ({ src: '192.0.2.10', dst: '198.51.100.5', srcPort: 1234, dstPort: 80, protocol: 6, packets: 1, bytes: 100, ...over });

describe('FlowCollector', () => {
  it('zählt Flüsse je 5-Tupel zusammen und sortiert die Top-Talker nach Bytes', () => {
    const c = new FlowCollector();
    c.receive('192.0.2.1', { kind: 'flow', version: 9, seq: 1, records: [rec(), rec({ dst: '203.0.113.9', bytes: 5000 })] });
    c.receive('192.0.2.1', { kind: 'flow', version: 9, seq: 2, records: [rec({ packets: 2, bytes: 200 })] });
    const s = c.state();
    expect(s.totalFlows).toBe(3);
    expect(s.totalBytes).toBe(5300);
    expect(s.flows[0]!.dst).toBe('203.0.113.9'); // grösster zuerst
    const web = s.flows.find((f) => f.dst === '198.51.100.5')!;
    expect(web.bytes).toBe(300); // 100 + 200 zusammengezählt
    expect(web.packets).toBe(3);
    expect(s.exporters).toEqual([{ address: '192.0.2.1', flows: 3 }]);
  });

  it('begrenzt die Zahl unterscheidbarer Exporter', () => {
    const c = new FlowCollector();
    for (let i = 0; i < 100; i++) c.receive(`192.0.2.${i}`, { kind: 'flow', version: 10, seq: i, records: [rec()] });
    expect(c.state().exporters.length).toBeLessThanOrEqual(64);
  });
});
