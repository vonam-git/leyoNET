/**
 * Themen der Hilfe (F1). Titel und Text stehen in den Sprachdateien unter
 * help.<thema>.title und help.<thema>.body. Im Text gilt eine kleine Auszeichnung:
 * Leerzeile = neuer Absatz, «- » = Aufzählung, **fett**, [[thema]] = Verweis.
 */
export const HELP_GROUPS: { id: string; topics: string[] }[] = [
  { id: 'start', topics: ['overview', 'modes', 'shop', 'selection', 'simulation', 'advanced', 'demos', 'shortcuts', 'features', 'tasks', 'examAi', 'webExam', 'adminConsole', 'classLive', 'verbund', 'embed', 'hostConsole', 'costs'] },
  {
    id: 'devices',
    topics: [
      'device.notebook',
      'device.pc',
      'device.server',
      'device.nas',
      'device.ipphone',
      'device.camera',
      'device.printer',
      'device.smartphone',
      'device.display',
      'device.sensor',
      'device.clientgroup',
      'device.switch',
      'device.l3switch',
      'device.router',
      'device.firewall',
      'device.accesspoint',
      'device.wlc',
      'device.modem',
      'device.cpe',
      'device.internet',
    ],
  },
  { id: 'links', topics: ['cables', 'poe', 'sfp', 'serial', 'wlan', 'roaming', 'wlc', 'bluetooth', 'ble', 'access'] },
  { id: 'addressing', topics: ['ip', 'duplicates', 'subnetting', 'ipv6', 'dhcpv6pd', 'nat64', 'ipcalc', 'scopes', 'dhcp', 'dns', 'encdns'] },
  { id: 'switching', topics: ['switching', 'vlan', 'trunk', 'stp', 'rstp', 'lag', 'qos', 'vxlan', 'routerOnAStick'] },
  { id: 'routing', topics: ['routing', 'autoRouting', 'ospf', 'rip', 'bgp', 'ospf6', 'ripng', 'vrf', 'loopback', 'ecmp', 'sdwan', 'vrrp'] },
  { id: 'nat', topics: ['nat', 'staticNat', 'portForward', 'cgnat', 'dsLite'] },
  { id: 'security', topics: ['firewall', 'acl', 'l2security', 'dot1x', 'directory', 'syslog', 'vpn', 'ravpn', 'wireguard', 'cloud', 'attacks', 'response'] },
  { id: 'operations', topics: ['ntp', 'snmp', 'flow', 'metrics', 'lldp', 'span', 'sla', 'telemetry', 'monitoring', 'netconf', 'tftp', 'backup'] },
  { id: 'services', topics: ['web', 'loadbalancer', 'reverseproxy', 'containers', 'certs', 'fileshare', 'mail', 'voip', 'pbx', 'cli', 'ssh'] },
  { id: 'analysis', topics: ['sniffer', 'osi', 'osiStep', 'filter', 'pcap', 'dissect', 'scanner'] },
  { id: 'electronics', topics: ['signal'] },
  { id: 'documentation', topics: ['areas', 'racks', 'floors', 'snapshots', 'netdoc'] },
];

export const HELP_TOPICS = HELP_GROUPS.flatMap((g) => g.topics);

/**
 * Hilfethemen, die im schlanken Einbett-Modus nicht gelten, weil sie ausgeblendete
 * Menüs oder gesperrte Funktionen beschreiben (Menüleiste, Befehlssuche, Demos,
 * Profile, Prüfungen, Admin, IP-Rechner, Rack/Stockwerk/Snapshots). Im schlanken
 * Modus zeigt die Hilfe stattdessen den Einstieg «leanStart».
 */
export const LEAN_HELP_HIDDEN = new Set<string>([
  'overview',
  'demos',
  'shortcuts',
  'features',
  'tasks',
  'examAi',
  'webExam',
  'adminConsole',
  'classLive',
  'verbund',
  'embed',
  'hostConsole',
  'costs',
  'ipcalc',
  'racks',
  'floors',
  'snapshots',
  'netdoc',
]);

/** Hilfegruppen ohne die im schlanken Modus ausgeblendeten Themen (leere Gruppen fallen weg). */
export function leanHelpGroups(): { id: string; topics: string[] }[] {
  return HELP_GROUPS.map((g) => ({ id: g.id, topics: g.topics.filter((id) => !LEAN_HELP_HIDDEN.has(id)) })).filter((g) => g.topics.length > 0);
}

export type HelpBlock = { kind: 'p'; parts: HelpPart[] } | { kind: 'ul'; items: HelpPart[][] };
export type HelpPart = { kind: 'text'; text: string } | { kind: 'bold'; text: string } | { kind: 'link'; topic: string } | { kind: 'code'; text: string };

function inline(text: string): HelpPart[] {
  const parts: HelpPart[] = [];
  const re = /\*\*(.+?)\*\*|\[\[([\w.]+)\]\]|`([^`]+)`/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) parts.push({ kind: 'text', text: text.slice(last, m.index) });
    if (m[1] !== undefined) parts.push({ kind: 'bold', text: m[1] });
    else if (m[2] !== undefined) parts.push({ kind: 'link', topic: m[2] });
    else parts.push({ kind: 'code', text: m[3]! });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}

/** Text in Absätze und Aufzählungen zerlegen (ohne HTML, also sicher anzuzeigen). */
export function parseHelp(body: string): HelpBlock[] {
  return body
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk): HelpBlock => {
      const lines = chunk.split('\n');
      if (lines.every((l) => l.trim().startsWith('- '))) return { kind: 'ul', items: lines.map((l) => inline(l.trim().slice(2))) };
      return { kind: 'p', parts: inline(lines.join(' ')) };
    });
}
