import { describe as group, expect, it } from 'vitest';
import { setDefaultGateway, setVpnClient, setVpnServer } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap } from './testing';

const replies = (sim: Simulation, id: string) => sim.getDeviceState(id).console.filter((l) => l.code === 'ping.reply').length;

/**
 * Remote-Access-VPN (IKEv2/EAP): Ein Notebook «über das Internet» wählt sich beim Gateway ein,
 * bekommt eine Adresse aus dem Bereich und erreicht das geschützte Netz dahinter.
 */
function ravpnNet(user = 'mika', pass = 'geheim') {
  const net = new NetBuilder();
  const gw = net.router('Gateway', ['203.0.113.1/30', '10.0.0.1/24']); // öffentlich + geschützt
  const isp = net.internet('Internet', ['198.51.100.2/30', '203.0.113.2/30']);
  const server = net.host('Server', '10.0.0.10', '24', '10.0.0.1');
  const nb = net.host('Notebook', '198.51.100.1', '30', '198.51.100.2'); // «im Internet», hinter dem Provider
  net.apply((t) => setVpnServer(t, gw, { name: 'Mitarbeiter', pool: '10.0.9.0/24', network: '10.0.0.0/24', users: [{ user: 'mika', pass: 'geheim' }] }));
  net.apply((t) => setVpnClient(t, nb, { name: 'Arbeit', gateway: '203.0.113.1', user, pass }));
  net.apply((t) => setDefaultGateway(t, gw, '203.0.113.2')); // Rückweg der Tunnelpakete ins Internet
  net.link(nb, isp); // Notebook ↔ Provider: nb0 – isp0 (198.51.100.0/30)
  net.link(gw, isp); // Gateway öffentlich ↔ Provider: gw0 – isp1 (203.0.113.0/30)
  net.link(gw, server); // Gateway geschützt ↔ Server: gw1 – server0
  return { net, gw, server, nb };
}

group('Remote-Access-VPN', () => {
  it('wählt sich ein, bekommt eine Adresse und erreicht das geschützte Netz', () => {
    const { net, nb, gw, server } = ravpnNet();
    const sim = new Simulation(net.topology);
    sim.runUntil(3000);
    // Tunnel steht, der Client hat eine Adresse aus dem Bereich.
    expect(sim.getDeviceState(nb).raClient?.status).toBe('up');
    expect(sim.getDeviceState(nb).raClient?.address).toBe('10.0.9.1');
    // Der Gateway führt den Client.
    expect((sim.getDeviceState(gw) as { raServer?: { clients: { user: string; address: string; peer: string }[] } }).raServer?.clients).toEqual([{ user: 'mika', address: '10.0.9.1', peer: '198.51.100.1' }]);
    // Der Server im geschützten Netz ist durch den Tunnel erreichbar.
    sim.ping(nb, '10.0.0.10');
    sim.runUntil(9000);
    expect(replies(sim, nb)).toBe(4);
    void server;
  });

  it('weist falsche Zugangsdaten ab', () => {
    const { net, nb } = ravpnNet('mika', 'falsch');
    const sim = new Simulation(net.topology);
    sim.runUntil(3000);
    expect(sim.getDeviceState(nb).raClient?.status).toBe('failed');
    expect(sim.getDeviceState(nb).raClient?.error).toBe('authFailed');
    // Ohne Tunnel ist das geschützte Netz nicht erreichbar.
    sim.ping(nb, '10.0.0.10');
    sim.runUntil(9000);
    expect(replies(sim, nb)).toBe(0);
  });
});
