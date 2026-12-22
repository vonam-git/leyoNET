import { describe, expect, it } from 'vitest';
import { setCableLength } from '../model/topology';
import { LENGTH_DELAY_PER_M, Simulation } from './simulation';
import { NetBuilder } from './testing';

/** Laufzeit (arrives − sent) des ersten Rahmens auf dem Kabel, bei gegebener Länge in Metern. */
function firstSpan(length: number): number {
  const net = new NetBuilder();
  const a = net.host('PC 1', '192.168.0.1');
  const b = net.host('PC 2', '192.168.0.2');
  const cable = net.link(a, b);
  if (length > 0) net.apply((t) => setCableLength(t, cable, length));
  const sim = new Simulation(net.topology);
  sim.runCommand(a, 'ping 192.168.0.2');
  sim.runUntilIdle();
  const first = sim.getPacketLog()[0]!;
  return first.arrives - first.sent;
}

describe('Kabellänge in der Simulation', () => {
  it('verlängert die Laufzeit um die Länge', () => {
    const ohne = firstSpan(0);
    const mit = firstSpan(100);
    expect(mit).toBeGreaterThan(ohne);
    // Die Differenz ist genau Länge × Verzögerung je Meter.
    expect(mit - ohne).toBeCloseTo(100 * LENGTH_DELAY_PER_M, 6);
  });

  it('ohne Länge bleibt die Laufzeit unverändert', () => {
    expect(firstSpan(0)).toBe(firstSpan(0));
  });
});
