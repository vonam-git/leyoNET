import { describe, it, expect } from 'vitest';
import { addDevice, addVpnTunnel, emptyTopology, hasRoutingTable, isRouterLike, parseProject, serializeProject } from '../index';

describe('Cloud-Knoten', () => {
  it('ist router-ähnlich und hat eine Routingtabelle', () => {
    expect(isRouterLike('cloud')).toBe(true);
    expect(hasRoutingTable('cloud')).toBe(true);
  });

  it('nimmt einen VPN-Tunnel an und überlebt Speichern/Laden', () => {
    const added = addDevice(emptyTopology(), 'cloud', 'Cloud', { x: 0, y: 0 });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const id = added.value.id;
    const tun = addVpnTunnel(added.value.topology, id, { name: 'Cloud – Firma', peer: '198.51.100.1', local: '10.0.0.0/24', remote: '192.168.1.0/24', key: 'Schulnetz2026' });
    expect(tun.ok).toBe(true);
    if (!tun.ok) return;
    const parsed = parseProject(serializeProject(tun.value));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const cloud = parsed.topology.devices.find((d) => d.id === id);
    expect(cloud?.type).toBe('cloud');
    expect(cloud?.vpn?.[0]?.key).toBe('Schulnetz2026');
  });

  it('lehnt VPN-Felder an einem PC ab', () => {
    const added = addDevice(emptyTopology(), 'pc', 'PC', { x: 0, y: 0 });
    if (!added.ok) throw new Error('add');
    const json = JSON.parse(serializeProject(added.value.topology));
    json.topology.devices[0].vpn = [{ name: 'x', peer: '198.51.100.1', local: '10.0.0.0/24', remote: '192.168.1.0/24', key: 'Schulnetz2026' }];
    expect(parseProject(JSON.stringify(json)).ok).toBe(false);
  });
});
