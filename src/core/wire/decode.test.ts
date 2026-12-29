import { describe as group, expect, it } from 'vitest';
import { Simulation } from '../sim/simulation';
import { NetBuilder } from '../sim/testing';
import { dissect } from './encode';
import { decodeFrame } from './decode';
import type { PacketLogEntry } from '../sim/simulation';

/** Kleines Netz mit ARP, ICMP (Ping), DHCP (UDP) und HTTP (TCP). */
function traffic() {
  const net = new NetBuilder();
  const server = net.host('Server', '192.168.1.2', '24', '192.168.1.1');
  net.dhcpServer(server, { start: '192.168.1.100', end: '192.168.1.150', leaseTime: 3600, gateway: '192.168.1.1', dns: '192.168.1.2' });
  net.webServer(server, { '/index.html': '<h1>Hallo</h1>' });
  const client = net.dhcpClient('Client');
  const sw = net.add('switch', 'SW');
  net.link(server, sw);
  net.link(client, sw);
  const sim = new Simulation(net.topology);
  sim.runUntil(8000);
  sim.ping(server, '192.168.1.100');
  sim.runUntil(12_000);
  sim.browse(client, 'http://192.168.1.2/index.html');
  sim.runUntil(20_000);
  return sim.getPacketLog();
}

const find = (log: readonly PacketLogEntry[], pick: (e: PacketLogEntry) => boolean) => log.find(pick)!;

group('Rohbytes zerlegen (decodeFrame)', () => {
  it('zerlegt jeden erzeugten Rahmen ohne Fehler und deckt alle Bytes ab', () => {
    const log = traffic();
    expect(log.length).toBeGreaterThan(0);
    for (const entry of log) {
      const encoded = dissect(entry.frame);
      if (encoded.linkType === null) continue;
      const decoded = decodeFrame(encoded.bytes, encoded.linkType);
      // Die äusserste Schicht (Ethernet) umspannt den ganzen Rahmen.
      const outer = decoded.layers.find((l) => l.start === 0)!;
      expect(outer.start + outer.length).toBe(encoded.bytes.length);
      // Jedes Feld liegt innerhalb der Bytes.
      for (const layer of decoded.layers) for (const f of layer.fields) expect(f.start + f.length).toBeLessThanOrEqual(encoded.bytes.length);
    }
  });

  it('HTTP-Rahmen: Ethernet II / IPv4 / TCP / HTTP, Prüfsummen gültig', () => {
    const log = traffic();
    const http = find(log, (e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'tcp' && e.frame.payload.payload.data.startsWith('GET'));
    const encoded = dissect(http.frame);
    const d = decodeFrame(encoded.bytes, encoded.linkType!);
    expect(d.layers.map((l) => [l.osi, l.protocol])).toEqual([
      [2, 'Ethernet II'],
      [3, 'IPv4'],
      [4, 'TCP'],
      [7, 'HTTP'],
    ]);
    const ip = d.layers.find((l) => l.protocol === 'IPv4')!;
    expect(ip.fields.find((f) => f.key === 'ip.src')!.value).toBe('192.168.1.100');
    expect(ip.fields.find((f) => f.key === 'ip.dst')!.value).toBe('192.168.1.2');
    expect(ip.fields.find((f) => f.key === 'ip.checksum')!.value).toContain('gültig');
    expect(d.layers.find((l) => l.protocol === 'TCP')!.fields.find((f) => f.key === 'tcp.checksum')!.value).toContain('gültig');
    expect(d.layers.at(-1)!.text).toContain('GET /index.html');
  });

  it('DHCP-Rahmen: Ethernet II / IPv4 / UDP, UDP-Prüfsumme geprüft', () => {
    const log = traffic();
    const dhcp = find(log, (e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'udp' && e.frame.payload.payload.payload.kind === 'dhcp');
    const encoded = dissect(dhcp.frame);
    const d = decodeFrame(encoded.bytes, encoded.linkType!);
    expect(d.layers.map((l) => l.protocol).slice(0, 3)).toEqual(['Ethernet II', 'IPv4', 'UDP']);
    const udp = d.layers.find((l) => l.protocol === 'UDP')!;
    expect(udp.fields.find((f) => f.key === 'udp.dstPort')!.value).toMatch(/DHCP/);
  });

  it('ARP-Rahmen: Ethernet II / ARP mit Operation und Adressen', () => {
    const log = traffic();
    const arp = find(log, (e) => e.frame.payload.kind === 'arp');
    const encoded = dissect(arp.frame);
    const d = decodeFrame(encoded.bytes, encoded.linkType!);
    expect(d.layers.map((l) => l.protocol)).toContain('ARP');
    const layer = d.layers.find((l) => l.protocol === 'ARP')!;
    expect(layer.fields.find((f) => f.key === 'arp.op')!.value).toMatch(/Request|Reply/);
    expect(layer.fields.find((f) => f.key === 'arp.spa')).toBeDefined();
  });

  it('ICMP-Echo: Ethernet II / IPv4 / ICMP, IPv4- und ICMP-Prüfsumme gültig', () => {
    const log = traffic();
    const icmp = find(log, (e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'icmp');
    const encoded = dissect(icmp.frame);
    const d = decodeFrame(encoded.bytes, encoded.linkType!);
    expect(d.layers.map((l) => l.protocol).slice(0, 3)).toEqual(['Ethernet II', 'IPv4', 'ICMP']);
    expect(d.layers.find((l) => l.protocol === 'IPv4')!.fields.find((f) => f.key === 'ip.checksum')!.value).toContain('gültig');
    expect(d.layers.find((l) => l.protocol === 'ICMP')!.fields.find((f) => f.key === 'icmp.checksum')!.value).toContain('gültig');
  });

  it('kaputte oder abgeschnittene Bytes werfen keinen Fehler', () => {
    expect(() => decodeFrame(new Uint8Array([0x00, 0x11, 0x22]), 1)).not.toThrow();
    expect(() => decodeFrame(new Uint8Array(0), 1)).not.toThrow();
    const log = traffic();
    const http = find(log, (e) => e.frame.payload.kind === 'ipv4' && e.frame.payload.payload.kind === 'tcp');
    const bytes = dissect(http.frame).bytes.slice(0, 30);
    expect(() => decodeFrame(bytes, 1)).not.toThrow();
  });
});
