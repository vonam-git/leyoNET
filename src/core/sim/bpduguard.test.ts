import { describe as group, expect, it } from 'vitest';
import { setBpduGuard, setInterfaceShutdown, setStp } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import { Simulation } from './simulation';
import { NetBuilder, unwrap } from './testing';

/** S1 (STP) mit einem PC an Port 0 und S2 an Port 1; BPDU Guard am Port Richtung S2. */
function guarded() {
  const net = new NetBuilder();
  const pc1 = net.host('PC1', '10.0.0.1');
  const s1 = net.add('switch', 'S1');
  const s2 = net.add('switch', 'S2');
  net.topology = unwrap(setStp(net.topology, s1, true));
  net.topology = unwrap(setStp(net.topology, s2, true));
  net.link(pc1, s1); // S1 Port 0
  net.link(s1, s2); // S1 Port 1 <-> S2
  net.topology = unwrap(setBpduGuard(net.topology, s1, 1, true));
  return { net, pc1, s1, s2 };
}

group('BPDU Guard', () => {
  it('legt einen Zugangsport mit BPDU Guard still, sobald er ein BPDU empfängt', () => {
    const { net, s1 } = guarded();
    const sim = new Simulation(net.topology);
    sim.runUntil(3000);
    const st = sim.getDeviceState(s1);
    // Portnummer 2 (1-basiert) ist err-disabled.
    expect(st.errDisabled).toContain(2);
    expect(st.console.map((l) => l.code)).toContain('switch.bpduGuard');
    // Der stillgelegte Port leitet nicht weiter.
    expect(st.stp?.ports.find((p) => p.port === 1)?.state).toBe('blocking');
  });

  it('ohne BPDU Guard bleibt der Port normal', () => {
    const net = new NetBuilder();
    const s1 = net.add('switch', 'S1');
    const s2 = net.add('switch', 'S2');
    net.topology = unwrap(setStp(net.topology, s1, true));
    net.topology = unwrap(setStp(net.topology, s2, true));
    net.link(s1, s2);
    const sim = new Simulation(net.topology);
    sim.runUntil(3000);
    expect(sim.getDeviceState(s1).errDisabled).toBeUndefined();
  });

  it('gibt den Port nach Aus- und Einschalten wieder frei', () => {
    const { net, s1 } = guarded();
    let topo = net.topology;
    const sim = new Simulation(topo);
    sim.runUntil(3000);
    expect(sim.getDeviceState(s1).errDisabled).toContain(2);
    // Port aus- und wieder einschalten: err-disable wird zurückgesetzt.
    topo = unwrap(setInterfaceShutdown(topo, s1, 1, true));
    sim.updateTopology(topo);
    sim.runUntil(5000);
    topo = unwrap(setInterfaceShutdown(topo, s1, 1, false));
    sim.updateTopology(topo);
    sim.runUntil(5200);
    // Direkt nach dem Einschalten ist der Port wieder frei (bis das nächste BPDU kommt).
    expect(sim.getDeviceState(s1).errDisabled ?? []).not.toContain(2);
  });

  it('bleibt beim Speichern und Laden erhalten', () => {
    const { net } = guarded();
    const back = parseProject(serializeProject(net.topology));
    expect(back.ok).toBe(true);
    const sw = back.ok ? back.topology.devices.find((d) => d.name === 'S1') : undefined;
    expect(sw?.interfaces[1]?.bpduGuard).toBe(true);
  });
});
