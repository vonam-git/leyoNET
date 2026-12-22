import { describe as group, expect, it } from 'vitest';
import { configureHost, setHostService, setTelemetry } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap as u } from './testing';
import { evaluateGoal } from '../tasks/tasks';
import type { Topology } from '../model/types';
import { frameTelemetry, parseTelemetryFrames, telemetryUpdates, type TelemetryUpdate } from '../net/telemetry';
import type { MetricFamily } from '../net/metrics';

/** Router R1 streamt Telemetrie an den Collector (Server .10), beide an einem Switch. */
function net(config: Parameters<typeof setTelemetry>[2] = { collector: '192.168.1.10', interval: 5 }) {
  const b = new NetBuilder();
  const r1 = b.router('R1', ['192.168.1.1/24']);
  const coll = b.add('server', 'Collector');
  b.topology = u(configureHost(b.topology, coll, { ip: '192.168.1.10', mask: '24', gateway: '192.168.1.1' }));
  b.topology = u(setHostService(b.topology, coll, 'telemetryCollector', true));
  b.topology = u(setTelemetry(b.topology, r1, config));
  const sw = b.add('switch', 'SW');
  b.link(r1, sw);
  b.link(coll, sw);
  return { t: b.topology, r1, coll };
}

const collectorState = (t: Topology, coll: string, until = 30_000) => {
  const sim = new Simulation(t);
  sim.runUntil(until);
  return sim.getDeviceState(coll).telemetryCollector;
};

group('Pfadbildung und Rahmen (reine Logik)', () => {
  const families: MetricFamily[] = [
    { name: 'node_network_receive_bytes', type: 'counter', help: '', samples: [{ labels: { device: 'R1', interface: 'Gi0/0' }, value: 100 }] },
    { name: 'node_network_transmit_bytes', type: 'counter', help: '', samples: [{ labels: { device: 'R1', interface: 'Gi0/0' }, value: 200 }] },
    { name: 'node_time_seconds', type: 'gauge', help: '', samples: [{ value: 42 }] },
  ];

  it('bildet OpenConfig-Pfade je Anschluss und für das System', () => {
    const samples = telemetryUpdates(families);
    expect(samples).toContainEqual({ path: '/interfaces/interface[name=Gi0/0]/state/counters/in-octets', value: 100 });
    expect(samples).toContainEqual({ path: '/interfaces/interface[name=Gi0/0]/state/counters/out-octets', value: 200 });
    expect(samples).toContainEqual({ path: '/system/state/up-time', value: 42 });
  });

  it('beachtet abonnierte Pfade (nur /system)', () => {
    const samples = telemetryUpdates(families, ['/system']);
    expect(samples).toEqual([{ path: '/system/state/up-time', value: 42 }]);
  });

  it('trennt Rahmen aus einem Strom und lässt den Rest stehen', () => {
    const a: TelemetryUpdate = { target: 'R1', timestamp: 1, samples: [{ path: '/system/state/up-time', value: 1 }] };
    const b: TelemetryUpdate = { target: 'R1', timestamp: 2, samples: [{ path: '/system/state/up-time', value: 2 }] };
    const stream = frameTelemetry(a) + frameTelemetry(b);
    const whole = parseTelemetryFrames(stream);
    expect(whole.updates).toHaveLength(2);
    expect(whole.rest).toBe('');
    const partial = parseTelemetryFrames(stream.slice(0, stream.length - 3));
    expect(partial.updates).toHaveLength(1);
    expect(partial.rest.length).toBeGreaterThan(0);
  });
});

group('Streaming-Telemetrie (gNMI-vereinfacht), end to end', () => {
  it('der Router streamt, der Collector sammelt die Werte', () => {
    const { t, coll } = net();
    const state = collectorState(t, coll);
    expect(state?.targets.some((x) => x.target === 'R1')).toBe(true);
    const r1 = state?.targets.find((x) => x.target === 'R1');
    expect(r1?.samples.length).toBeGreaterThan(0);
    expect(r1?.samples.some((s) => s.path.includes('/interfaces/interface'))).toBe(true);
  });

  it('nur das abonnierte Modul wird gestreamt', () => {
    const { t, coll } = net({ collector: '192.168.1.10', interval: 5, paths: ['/system'] });
    const state = collectorState(t, coll);
    const r1 = state?.targets.find((x) => x.target === 'R1');
    expect(r1?.samples.length).toBeGreaterThan(0);
    expect(r1?.samples.every((s) => s.path.startsWith('/system'))).toBe(true);
  });

  it('der Prüfbaustein telemetrySubscribed klappt, wenn Telemetrie ankommt', () => {
    const { t } = net();
    const goal = evaluateGoal(t, { id: 'z', text: '', check: { type: 'telemetrySubscribed', device: 'R1', collector: 'Collector' } });
    expect(goal.passed).toBe(true);
  });

  it('der Prüfbaustein scheitert ohne Collector-Dienst', () => {
    const b = new NetBuilder();
    const r1 = b.router('R1', ['192.168.1.1/24']);
    const coll = b.add('server', 'Collector');
    b.topology = u(configureHost(b.topology, coll, { ip: '192.168.1.10', mask: '24', gateway: '192.168.1.1' }));
    b.topology = u(setTelemetry(b.topology, r1, { collector: '192.168.1.10', interval: 5 }));
    const sw = b.add('switch', 'SW');
    b.link(r1, sw);
    b.link(coll, sw);
    const goal = evaluateGoal(b.topology, { id: 'z', text: '', check: { type: 'telemetrySubscribed', device: 'R1', collector: 'Collector' } });
    expect(goal.passed).toBe(false);
    expect(goal.reason).toEqual({ code: 'notACollector', params: { name: 'Collector' } });
    void r1;
  });
});
