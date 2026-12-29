import { describe as group, expect, it } from 'vitest';
import { Simulation } from '../sim/simulation';
import { NetBuilder } from '../sim/testing';
import { decodeFrame } from './decode';
import { parseHex, readCapture, toPcapng } from './pcap';

function busy() {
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
  sim.browse(client, 'http://192.168.1.2/index.html');
  sim.runUntil(20_000);
  return { net, sim };
}

group('Mitschnitt lesen (readCapture)', () => {
  it('liest das eigene pcapng wieder ein: so viele Rahmen wie exportiert, Ethernet-Linktyp', () => {
    const { net, sim } = busy();
    const log = sim.getPacketLog().filter((e) => e.frame.payload.kind !== 'link');
    const pcapng = toPcapng(net.topology, sim.getPacketLog());
    const frames = readCapture(pcapng);
    expect(frames.length).toBe(log.length);
    expect(frames.every((f) => f.linkType === 1)).toBe(true);
    // Jeder eingelesene Rahmen lässt sich wieder zerlegen.
    for (const f of frames) {
      const d = decodeFrame(f.bytes, f.linkType);
      expect(d.layers[0]!.start).toBe(0);
    }
  });

  it('erkennt einen eingelesenen HTTP-Rahmen als Ethernet II / IPv4 / TCP', () => {
    const { net, sim } = busy();
    const pcapng = toPcapng(net.topology, sim.getPacketLog());
    const frames = readCapture(pcapng);
    const http = frames.map((f) => decodeFrame(f.bytes, f.linkType)).find((d) => d.layers.some((l) => l.protocol === 'TCP'))!;
    expect(http.layers.map((l) => l.protocol).slice(0, 3)).toEqual(['Ethernet II', 'IPv4', 'TCP']);
  });

  it('klassisches pcap (little-endian) mit einem Rahmen', () => {
    const le32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
    const frame = [0x08, 0x06, 0x07, 0x19, 0x20, 0x00, 0x08, 0x00]; // irgendwelche Bytes
    const header = [0xd4, 0xc3, 0xb2, 0xa1, ...le32(2), ...[0, 0, 0, 0], ...le32(0), ...le32(65535), ...le32(1)]; // Linktyp 1 (Ethernet)
    const record = [...le32(0), ...le32(0), ...le32(frame.length), ...le32(frame.length), ...frame];
    const frames = readCapture(Uint8Array.from([...header, ...record]));
    expect(frames).toHaveLength(1);
    expect(frames[0]!.linkType).toBe(1);
    expect(Array.from(frames[0]!.bytes)).toEqual(frame);
  });

  it('gibt bei Unsinn eine leere Liste zurück', () => {
    expect(readCapture(new Uint8Array([1, 2, 3]))).toEqual([]);
    expect(readCapture(new Uint8Array(0))).toEqual([]);
  });
});

group('Hex einfügen (parseHex)', () => {
  it('fortlaufend, leerzeichen-, doppelpunkt- und 0x-getrennt liefern dieselben Bytes', () => {
    const want = [0x00, 0x1a, 0x2b, 0xff];
    expect(Array.from(parseHex('001a2bff'))).toEqual(want);
    expect(Array.from(parseHex('00 1a 2b ff'))).toEqual(want);
    expect(Array.from(parseHex('00:1a:2b:ff'))).toEqual(want);
    expect(Array.from(parseHex('0x00 0x1a 0x2b 0xff'))).toEqual(want);
    expect(Array.from(parseHex('0011 2233'))).toEqual([0x00, 0x11, 0x22, 0x33]);
  });

  it('entfernt Offset-Spalte und hexdump-Textspalte', () => {
    const wireshark = '0000   00 1a 2b 3c 4d 5e\n0006   6f 70';
    expect(Array.from(parseHex(wireshark))).toEqual([0x00, 0x1a, 0x2b, 0x3c, 0x4d, 0x5e, 0x6f, 0x70]);
    const hexdump = '00000000  48 65 6c 6c 6f 21 00 00  |Hello!..|';
    expect(Array.from(parseHex(hexdump))).toEqual([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0x00, 0x00]);
  });

  it('ungerade Ziffer am Ende wird verworfen (nur ganze Bytes)', () => {
    expect(Array.from(parseHex('001a2'))).toEqual([0x00, 0x1a]);
  });
});
