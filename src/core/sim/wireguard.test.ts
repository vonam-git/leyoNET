import { describe as group, expect, it } from 'vitest';
import { setDefaultGateway, setWireguardClient, setWireguardServer } from '../model/topology';
import { wgPublicKey } from '../model/security';
import { Simulation } from './simulation';
import { NetBuilder, unwrap } from './testing';

const replies = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'ping.reply').length;

const GW_PRIV = 'gw-geheim';
const NB_PRIV = 'nb-geheim';

/**
 * WireGuard-Remote-Access: Ein Notebook «über das Internet» wählt sich per öffentlichem Schlüssel
 * beim Gateway ein und erreicht das geschützte Netz dahinter.
 */
function wgNet(serverKnowsClient = true) {
  const net = new NetBuilder();
  const gw = net.router('Gateway', ['203.0.113.1/30', '10.0.0.1/24']);
  const isp = net.internet('Internet', ['198.51.100.2/30', '203.0.113.2/30']);
  const server = net.host('Server', '10.0.0.10', '24', '10.0.0.1');
  const nb = net.host('Notebook', '198.51.100.1', '30', '198.51.100.2');
  net.apply((t) =>
    setWireguardServer(t, gw, {
      name: 'Mitarbeiter',
      privateKey: GW_PRIV,
      network: '10.0.0.0/24',
      // Kennt der Server den Client-Schlüssel nicht, lehnt er die Einwahl ab.
      peers: serverKnowsClient ? [{ publicKey: wgPublicKey(NB_PRIV), address: '10.0.9.5' }] : [{ publicKey: wgPublicKey('wer-anders'), address: '10.0.9.5' }],
    }),
  );
  net.apply((t) =>
    setWireguardClient(t, nb, { name: 'Arbeit', gateway: '203.0.113.1', privateKey: NB_PRIV, peerKey: wgPublicKey(GW_PRIV), address: '10.0.9.5', allowed: '10.0.0.0/24' }),
  );
  net.apply((t) => setDefaultGateway(t, gw, '203.0.113.2'));
  net.link(nb, isp);
  net.link(gw, isp);
  net.link(gw, server);
  return { net, gw, server, nb };
}

group('WireGuard', () => {
  it('verbindet per Schlüssel und erreicht das geschützte Netz', () => {
    const { net, nb, gw } = wgNet();
    const sim = new Simulation(net.topology);
    sim.runUntil(3000);
    expect(sim.getDeviceState(nb).wgClient?.status).toBe('up');
    expect((sim.getDeviceState(gw) as { wgServer?: { peers: { address: string }[] } }).wgServer?.peers).toEqual([{ publicKey: wgPublicKey(NB_PRIV), address: '10.0.9.5', endpoint: '198.51.100.1' }]);
    sim.ping(nb, '10.0.0.10');
    sim.runUntil(9000);
    expect(replies(sim, nb)).toBe(4);
  });

  it('lehnt einen unbekannten Schlüssel ab', () => {
    const { net, nb } = wgNet(false);
    const sim = new Simulation(net.topology);
    sim.runUntil(3000);
    expect(sim.getDeviceState(nb).wgClient?.status).toBe('failed');
    expect(sim.getDeviceState(nb).wgClient?.error).toBe('rejected');
    sim.ping(nb, '10.0.0.10');
    sim.runUntil(9000);
    expect(replies(sim, nb)).toBe(0);
  });
});
