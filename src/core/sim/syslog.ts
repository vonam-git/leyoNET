/**
 * Syslog nach RFC 5424 (Format) über UDP nach RFC 5426 (Port 514). Geräte mit IP-Stack schicken
 * sicherheitsrelevante Ereignisse an den eingetragenen Syslog-Server; ein Rechner mit dem Dienst
 * «Syslog-Server» sammelt sie. So lässt sich später nachweisen, was wann wo geschah (STRIDE:
 * Repudiation, «Abstreiten»).
 *
 * Die Meldung trägt eine kurze MSGID (z.B. «PORTSEC») und strukturierte Daten
 * `[leyonet@32473 …]`; 32473 ist die Enterprise-Nummer für Dokumentation und Beispiele (RFC 5612).
 * Die Oberfläche übersetzt anhand der MSGID, auf der Leitung steht der englische Text.
 */

export const SYSLOG_PORT = 514;
/** Syslog über TLS (RFC 5425): eigener Port 6514. Über TCP ohne TLS gilt derselbe Port 514 (RFC 6587). */
export const SYSLOG_TLS_PORT = 6514;
/** Höchstens so viele Meldungen hält der Server (älteste fallen weg). */
export const MAX_SYSLOG = 200;
/** Facility 4: «security/authorization messages» (RFC 5424, Tabelle 1). */
export const SYSLOG_FACILITY = 4;
/** Schweregrade (RFC 5424, Tabelle 2). */
export const SYSLOG_SEVERITY = { emergency: 0, alert: 1, critical: 2, error: 3, warning: 4, notice: 5, informational: 6, debug: 7 } as const;
export const SYSLOG_SD_ID = 'leyonet@32473';

export interface SyslogMessage {
  kind: 'syslog';
  facility: number;
  severity: number;
  /** HOSTNAME: Name des Geräts (ohne Leerzeichen auf der Leitung). */
  host: string;
  /** MSGID, z.B. «PORTSEC», «DHCPSNOOP», «SSHFAIL». */
  msgid: string;
  /** MSG: kurzer englischer Text. */
  text: string;
  /** Strukturierte Daten (SD-PARAMs). */
  params: Record<string, string>;
  /** TIMESTAMP nach RFC 3339 (UTC), nur wenn die Uhr des Geräts per NTP gestellt ist. */
  time?: string;
}

/** Empfangene Meldung beim Syslog-Server. */
export interface SyslogEntry extends SyslogMessage {
  from: string;
  received: number;
}

/** MSGID je Warnung des Wächters auf Endgeräten. */
export const ALERT_MSGID: Record<'arpChange' | 'arpBlocked' | 'arpFlood' | 'arpRejected' | 'synFlood' | 'portScan', string> = {
  arpChange: 'ARPCHANGE',
  arpBlocked: 'ARPBLOCK',
  arpFlood: 'ARPSPOOF',
  arpRejected: 'ARPSPOOF',
  synFlood: 'SYNFLOOD',
  portScan: 'PORTSCAN',
};

/** Welche MSGIDs zu welchem Angriff gehören (für den Prüfbaustein «logged»). */
export const ATTACK_MSGIDS: Record<string, readonly string[]> = {
  arpSpoof: ['ARPSPOOF', 'ARPCHANGE', 'ARPBLOCK'],
  synFlood: ['SYNFLOOD'],
  portScan: ['PORTSCAN'],
  sshGuess: ['SSHFAIL', 'SSHLOGIN'],
  dhcpRogue: ['DHCPSNOOP', 'PORTSEC'],
  macFlood: ['MACFULL', 'PORTSEC'],
  sipFraud: ['SIPFAIL'],
};

/** RFC 5424: PARAM-VALUE maskiert «"», «\» und «]». */
const sdValue = (v: string) => v.replace(/["\\\]]/g, (c) => `\\${c}`);
/** RFC 5424: HOSTNAME, MSGID nur druckbares US-ASCII ohne Leerzeichen; NILVALUE «-», wenn leer. */
const token = (v: string, max: number) => v.replace(/[^\x21-\x7e]/g, '_').slice(0, max) || '-';

/** Meldung als Text auf der Leitung, z.B. «<36>1 - R1 leyonet - PORTSEC [leyonet@32473 port="3"] violation». */
export function formatSyslog(m: SyslogMessage): string {
  const pri = m.facility * 8 + m.severity;
  const params = Object.entries(m.params);
  const sd = params.length ? `[${SYSLOG_SD_ID}${params.map(([k, v]) => ` ${token(k, 32)}="${sdValue(v)}"`).join('')}]` : '-';
  // TIMESTAMP: Ohne gestellte Uhr (NTP) NILVALUE «-», denn eine falsche Zeit wäre schlimmer als keine.
  return `<${pri}>1 ${m.time ?? '-'} ${token(m.host, 255)} leyonet - ${token(m.msgid, 32)} ${sd} ${m.text}`;
}

/** Octet-Framing (RFC 6587, Abschnitt 3.4.1) für Syslog über TCP/TLS: «MSG-LEN SP SYSLOG-MSG». */
export function frameSyslog(m: SyslogMessage): string {
  const line = formatSyslog(m);
  return `${line.length} ${line}`;
}

/** Strukturierte Daten `[leyonet@32473 k="v" …]` in ein Objekt zurücklesen (RFC 5424, Abschnitt 6.3). */
function parseSd(sd: string): Record<string, string> {
  const params: Record<string, string> = {};
  const re = /([^ =\]]+)="((?:\\.|[^"\\])*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sd))) params[m[1]!] = m[2]!.replace(/\\(.)/g, '$1');
  return params;
}

/** Gegenstück zu {@link formatSyslog}: eine RFC-5424-Zeile in eine Meldung zurücklesen, oder null. */
export function parseSyslog(line: string): SyslogMessage | null {
  // HEADER: <PRI>1 TIMESTAMP HOSTNAME APP-NAME PROCID MSGID (alle leerzeichenfrei), dann SD und MSG.
  const head = /^<(\d+)>1 (\S+) (\S+) (\S+) (\S+) (\S+) /.exec(line);
  if (!head) return null;
  const pri = Number(head[1]);
  if (!Number.isInteger(pri) || pri > 191) return null;
  const time = head[2] === '-' ? undefined : head[2];
  const host = head[3] === '-' ? '' : head[3]!;
  const msgid = head[6] === '-' ? '' : head[6]!;
  let rest = line.slice(head[0].length);
  const params: Record<string, string> = {};
  if (rest.startsWith('-')) {
    rest = rest.slice(rest.startsWith('- ') ? 2 : 1);
  } else if (rest.startsWith('[')) {
    // Ende des SD-Elements: das erste nicht maskierte «]» (Werte maskieren «]» als «\]»).
    let end = -1;
    for (let j = 1; j < rest.length; j++) {
      if (rest[j] === '\\') j++;
      else if (rest[j] === ']') { end = j; break; }
    }
    if (end < 0) return null;
    Object.assign(params, parseSd(rest.slice(0, end + 1)));
    rest = rest.slice(end + 1);
    if (rest.startsWith(' ')) rest = rest.slice(1);
  } else return null;
  return { kind: 'syslog', facility: Math.floor(pri / 8), severity: pri % 8, host, msgid, text: rest, params, ...(time ? { time } : {}) };
}
