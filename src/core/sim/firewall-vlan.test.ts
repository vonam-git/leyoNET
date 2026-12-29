import { describe, expect, it } from 'vitest';
import { getDevice, setFirewall, setSubinterface } from '../model/topology';
import { parseProject, serializeProject } from '../io/project';
import { subifId } from '../net/routing';
import { MAX_FIREWALL_RULES } from '../model/security';
import { NetBuilder, unwrap } from './testing';

/** Router mit einem VLAN-Subinterface (eth1.10) als möglichem Firewall-Eingang. */
function router() {
  const net = new NetBuilder();
  const r = net.router('R', ['203.0.113.1/24', '192.168.1.1/24']);
  net.topology = unwrap(setSubinterface(net.topology, r, 1, 10, '192.168.10.1', '24'));
  return { net, r };
}

describe('Firewall: VLAN-Subinterface als Eingang', () => {
  it('nimmt eine Regel mit einem Subinterface als Eingang an', () => {
    const { net, r } = router();
    const res = setFirewall(net.topology, r, {
      defaultAction: 'deny',
      rules: [{ action: 'allow', protocol: 'any', src: 'any', dst: 'any', iface: subifId(1, 10) }],
    });
    expect(res.ok).toBe(true);
  });

  it('lehnt ein Subinterface ab, das es nicht gibt', () => {
    const { net, r } = router();
    const res = setFirewall(net.topology, r, {
      defaultAction: 'deny',
      rules: [{ action: 'allow', protocol: 'any', src: 'any', dst: 'any', iface: subifId(1, 99) }],
    });
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error.field).toBe('iface');
  });

  it('bleibt beim Speichern und Laden erhalten', () => {
    const { net, r } = router();
    net.topology = unwrap(
      setFirewall(net.topology, r, { defaultAction: 'deny', rules: [{ action: 'deny', protocol: 'any', src: 'any', dst: 'any', iface: subifId(1, 10) }] }),
    );
    const parsed = parseProject(serializeProject(net.topology));
    expect(parsed.ok).toBe(true);
    const rules = parsed.ok ? getDevice(parsed.topology, r)!.firewall!.rules : [];
    expect(rules[0]!.iface).toBe(subifId(1, 10));
  });

  it('erlaubt bis zu 64 Regeln, lehnt 65 ab', () => {
    const { net, r } = router();
    const rule = { action: 'allow' as const, protocol: 'any' as const, src: 'any', dst: 'any' };
    expect(MAX_FIREWALL_RULES).toBe(64);
    expect(setFirewall(net.topology, r, { defaultAction: 'deny', rules: Array.from({ length: 64 }, () => rule) }).ok).toBe(true);
    const tooMany = setFirewall(net.topology, r, { defaultAction: 'deny', rules: Array.from({ length: 65 }, () => rule) });
    expect(tooMany.ok).toBe(false);
  });
});
