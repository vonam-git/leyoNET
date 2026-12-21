import { describe, expect, it } from 'vitest';
import { setHostService } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap } from './testing';

function net() {
  const nb = new NetBuilder();
  const a = nb.host('PC', '192.168.1.10', '24');
  const b = nb.host('Exporter', '192.168.1.20', '24');
  const sw = nb.add('switch', 'SW');
  nb.link(a, sw);
  nb.link(b, sw);
  return { nb, a, b };
}

describe('System-Exporter (/metrics)', () => {
  it('liefert Kennzahlen im OpenMetrics-Format über HTTP', () => {
    const { nb, a, b } = net();
    nb.topology = unwrap(setHostService(nb.topology, b, 'metricsExporter', true));
    const sim = new Simulation(nb.topology);
    sim.runUntil(2000);
    sim.browse(a, 'http://192.168.1.20:9100/metrics');
    sim.runUntil(sim.now + 8000);
    const raw = sim.getDeviceState(a).browser?.raw ?? '';
    expect(raw).toContain('# TYPE node_up gauge');
    expect(raw).toContain('node_up 1');
    expect(raw).toContain('node_network_receive_bytes_total');
    expect(raw).toContain('# EOF');
  });

  it('ohne Dienst ist der Metrik-Port geschlossen', () => {
    const { nb, a } = net();
    const sim = new Simulation(nb.topology);
    sim.runUntil(2000);
    sim.browse(a, 'http://192.168.1.20:9100/metrics');
    sim.runUntil(sim.now + 8000);
    expect(sim.getDeviceState(a).browser?.status).not.toBe('done');
  });
});
