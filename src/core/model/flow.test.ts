import { describe, expect, it } from 'vitest';
import { addDevice, emptyTopology, setFlowExport, setHostService } from './topology';
import { parseProject, serializeProject } from '../io/project';

function withDevice(type: 'router' | 'pc' | 'switch') {
  const r = addDevice(emptyTopology(), type, type, { x: 100, y: 100 });
  if (!r.ok) throw new Error('addDevice fehlgeschlagen');
  return { t: r.value.topology, id: r.value.id };
}

describe('Flussdaten-Konfiguration', () => {
  it('richtet Export auf einem Router ein und prüft die Felder', () => {
    const { t, id } = withDevice('router');
    const bad = setFlowExport(t, id, { collector: 'keine-ip', protocol: 'ipfix' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe('invalidIp');

    const badTimeout = setFlowExport(t, id, { collector: '192.0.2.10', protocol: 'ipfix', activeTimeout: 0 });
    expect(badTimeout.ok).toBe(false);
    if (!badTimeout.ok) expect(badTimeout.error.code).toBe('invalidTimeout');

    const ok = setFlowExport(t, id, { collector: '192.0.2.10', protocol: 'ipfix', activeTimeout: 120 });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.devices[0]!.flowExport).toEqual({ collector: '192.0.2.10', protocol: 'ipfix', activeTimeout: 120 });
    }
  });

  it('lehnt Export auf einem gewöhnlichen Switch ab', () => {
    const { t, id } = withDevice('switch');
    const r = setFlowExport(t, id, { collector: '192.0.2.10', protocol: 'netflow9' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('notAFlowExporter');
  });

  it('schaltet den Collector nur auf Rechnern ein', () => {
    const pc = withDevice('pc');
    const on = setHostService(pc.t, pc.id, 'flowCollector', true);
    expect(on.ok).toBe(true);
    if (on.ok) expect(on.value.devices[0]!.flowCollector).toBe(true);

    const router = withDevice('router');
    const bad = setHostService(router.t, router.id, 'flowCollector', true);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe('notAComputer');
  });

  it('speichert und liest flowExport und flowCollector (abwärtskompatibel)', () => {
    const router = withDevice('router');
    const e = setFlowExport(router.t, router.id, { collector: '198.51.100.5', protocol: 'netflow9', idleTimeout: 30 });
    expect(e.ok).toBe(true);
    if (!e.ok) return;
    const pc = addDevice(e.value, 'pc', 'Collector', { x: 300, y: 100 });
    if (!pc.ok) throw new Error('pc');
    const c = setHostService(pc.value.topology, pc.value.id, 'flowCollector', true);
    expect(c.ok).toBe(true);
    if (!c.ok) return;

    const again = parseProject(serializeProject(c.value, null, []));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    const routerDev = again.topology.devices.find((d) => d.type === 'router')!;
    const pcDev = again.topology.devices.find((d) => d.type === 'pc')!;
    expect(routerDev.flowExport).toEqual({ collector: '198.51.100.5', protocol: 'netflow9', idleTimeout: 30 });
    expect(pcDev.flowCollector).toBe(true);
  });
});
