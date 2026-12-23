import { describe as group, expect, it } from 'vitest';
import { setInterfaceAddress, setReverseProxy } from '../model/topology';
import { Simulation } from './simulation';
import { NetBuilder, unwrap as u } from './testing';
import type { Topology } from '../model/types';

/**
 * PC — SW — Proxy (192.168.1.80) — zwei Webserver dahinter.
 * Regeln: Pfad /shop → Web1 (SHOP), sonst → Web2 (BLOG).
 */
function net({ catchAll = true, web2 = true }: { catchAll?: boolean; web2?: boolean } = {}) {
  const b = new NetBuilder();
  const pc = b.host('PC', '192.168.1.10', '24');
  const sw = b.add('switch', 'SW');
  const proxy = b.add('server', 'Proxy');
  b.topology = u(setInterfaceAddress(b.topology, proxy, 0, '192.168.1.80', '255.255.255.0'));
  const web1 = b.add('server', 'Web1');
  b.topology = u(setInterfaceAddress(b.topology, web1, 0, '192.168.1.101', '255.255.255.0'));
  b.webServer(web1, { '/shop/index.html': '<h1>SHOP</h1>' });
  for (const id of [pc, proxy, web1]) b.link(id, sw);
  let web2Id = '';
  if (web2) {
    web2Id = b.add('server', 'Web2');
    b.topology = u(setInterfaceAddress(b.topology, web2Id, 0, '192.168.1.102', '255.255.255.0'));
    b.webServer(web2Id, { '/index.html': '<h1>BLOG</h1>' });
    b.link(web2Id, sw);
  }
  const rules = [
    { pathPrefix: '/shop', backend: '192.168.1.101' },
    ...(catchAll ? [{ backend: web2 ? '192.168.1.102' : '192.168.1.199' }] : []),
  ];
  b.topology = u(setReverseProxy(b.topology, proxy, { rules }));
  return { t: b.topology, pc };
}

function fetchUrl({ t, pc }: { t: Topology; pc: string }, url: string): { status?: number; body: string } {
  const sim = new Simulation(t);
  sim.browse(pc, url);
  while (sim.now < 15000 && sim.runUntil(15000) > 0);
  const r = sim.getDeviceState(pc).browser?.response;
  return { status: r?.status, body: r?.body ?? '' };
}

group('Reverse Proxy (Schicht 7)', () => {
  it('Pfad /shop wird an Web1 weitergeleitet', () => {
    const r = fetchUrl(net(), 'http://192.168.1.80/shop/index.html');
    expect(r.status).toBe(200);
    expect(r.body).toContain('SHOP');
  });

  it('andere Pfade gehen an den Catch-all-Server (Web2)', () => {
    const r = fetchUrl(net(), 'http://192.168.1.80/index.html');
    expect(r.status).toBe(200);
    expect(r.body).toContain('BLOG');
  });

  it('keine passende Regel: 404', () => {
    const r = fetchUrl(net({ catchAll: false }), 'http://192.168.1.80/index.html');
    expect(r.status).toBe(404);
  });

  it('Ziel nicht erreichbar: 502', () => {
    // Catch-all zeigt auf eine Adresse ohne Webserver.
    const r = fetchUrl(net({ web2: false }), 'http://192.168.1.80/index.html');
    expect(r.status).toBe(502);
  });

  it('Ziel zeigt auf den Proxy selbst: 502 statt Endlosschleife', () => {
    const b = new NetBuilder();
    const pc = b.host('PC', '192.168.1.10', '24');
    const sw = b.add('switch', 'SW');
    const proxy = b.add('server', 'Proxy');
    b.topology = u(setInterfaceAddress(b.topology, proxy, 0, '192.168.1.80', '255.255.255.0'));
    for (const id of [pc, proxy]) b.link(id, sw);
    b.topology = u(setReverseProxy(b.topology, proxy, { rules: [{ backend: '192.168.1.80' }] }));
    const r = fetchUrl({ t: b.topology, pc }, 'http://192.168.1.80/');
    expect(r.status).toBe(502);
  });

  it('Modell: mindestens eine Regel, nur auf Servern', () => {
    const { t } = net();
    const pcId = t.devices.find((d) => d.name === 'PC')!.id;
    const proxyId = t.devices.find((d) => d.name === 'Proxy')!.id;
    expect(setReverseProxy(t, proxyId, { rules: [] })).toMatchObject({ ok: false, error: { code: 'noProxyRule' } });
    expect(setReverseProxy(t, pcId, { rules: [{ backend: '192.168.1.1' }] })).toMatchObject({ ok: false, error: { code: 'reverseProxyUnsupported' } });
  });
});
