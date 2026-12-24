/**
 * Verzeichnisdienst für den Unterricht: zentrale Benutzer und Gruppen mit zwei Anmeldeverfahren.
 *
 * - **LDAP** (RFC 4511): einfache Anmeldung (simple bind) und eine Suche nach den Gruppen eines Benutzers.
 * - **Kerberos** (RFC 4120): der Dienst wirkt als KDC. Die Anmeldung (AS-Austausch) gibt ein
 *   Ticket-Granting Ticket (TGT); damit holt der Client beim TGS ein Service-Ticket, ohne das Passwort
 *   erneut zu senden (Single Sign-on). Der genutzte Dienst könnte das Ticket mit seinem gemeinsamen
 *   Schlüssel prüfen, ohne den KDC erneut zu fragen.
 *
 * Alles ist stark vereinfacht: «Schlüssel» und «Tickets» sind SHA-256-Werte (kein echtes AES, kein ASN.1),
 * und das Passwort reist – wie bei der SIP-Digest- und EAP-Anmeldung – nur zu Lehrzwecken. Nicht für
 * echte Geheimnisse verwenden.
 */
import { sha256Hex } from '../net/sha256';
import type { DirectoryClientConfig, DirectoryServerConfig } from '../model/types';
import type { KerberosMessage, LdapMessage } from './frames';

/** Kurzer Hash für die didaktischen «Schlüssel» und «Tickets». */
const h = (s: string): string => sha256Hex(s).slice(0, 32);

/** Langzeitschlüssel eines Benutzers (aus Realm, Name und Passwort abgeleitet). */
export const userKey = (realm: string, user: string, pass: string): string => h(`k-user:${realm}:${user}:${pass}`);
/** krbtgt-Schlüssel des KDC (aus Realm und Hauptgeheimnis). */
const krbtgtKey = (realm: string, secret: string): string => h(`k-krbtgt:${realm}:${secret}`);
/** Langzeitschlüssel eines Dienstes (beim KDC registriert). */
const serviceKey = (realm: string, secret: string, service: string): string => h(`k-svc:${realm}:${secret}:${service}`);
/** Ticket-Granting Ticket für einen Benutzer (nur der KDC kann es ausstellen). */
export const makeTgt = (realm: string, secret: string, user: string): string => h(`tgt:${krbtgtKey(realm, secret)}:${user}`);
/** Service-Ticket für Benutzer und Dienst (KDC und Dienst teilen den Dienstschlüssel). */
export const makeServiceTicket = (realm: string, secret: string, service: string, user: string): string => h(`st:${serviceKey(realm, secret, service)}:${user}`);
/** Pre-Authentication-Nachweis: belegt, dass der Client das Passwort kennt (PA-ENC-TIMESTAMP, vereinfacht). */
export const preAuth = (realm: string, user: string, pass: string): string => h(`pa:${userKey(realm, user, pass)}`);

/** LDAP-Ergebniscodes (RFC 4511, Abschnitt 4.1.9), nur die hier genutzten. */
export const LDAP_SUCCESS = 0;
export const LDAP_NO_SUCH_OBJECT = 32;
export const LDAP_INVALID_CREDENTIALS = 49;

/** Kerberos-Fehlercodes (RFC 4120, Abschnitt 7.5.9), nur die hier genutzten. */
export const KRB_ERR_C_PRINCIPAL_UNKNOWN = 6;
export const KRB_ERR_S_PRINCIPAL_UNKNOWN = 7;
export const KRB_ERR_PREAUTH_FAILED = 24;

/**
 * LDAP-Server: beantwortet eine einfache Anmeldung (bind) und eine Gruppen-Suche (search).
 * Reiner Rechenschritt ohne Zustand – gut testbar. Gibt null zurück, wenn der Dienst nichts beiträgt.
 */
export function handleLdap(config: DirectoryServerConfig, msg: LdapMessage): LdapMessage | null {
  if (config.ldap === false) return null;
  if (msg.op === 'bindRequest') {
    const account = config.users.find((u) => u.user === msg.dn);
    const ok = !!account && account.pass === msg.password;
    // Ob Benutzer unbekannt oder Passwort falsch: immer «invalidCredentials», um nichts zu verraten.
    return { kind: 'ldap', op: 'bindResponse', id: msg.id, dn: msg.dn, result: ok ? LDAP_SUCCESS : LDAP_INVALID_CREDENTIALS };
  }
  if (msg.op === 'searchRequest') {
    const account = config.users.find((u) => u.user === msg.filter);
    if (!account) return { kind: 'ldap', op: 'searchResponse', id: msg.id, filter: msg.filter, result: LDAP_NO_SUCH_OBJECT };
    return { kind: 'ldap', op: 'searchResponse', id: msg.id, filter: msg.filter, result: LDAP_SUCCESS, groups: account.groups ?? [] };
  }
  return null;
}

/**
 * Kerberos-KDC: beantwortet den Anmelde-Austausch (AS) und die Ticket-Ausgabe (TGS).
 * Reiner Rechenschritt ohne Zustand (das TGT trägt alles Nötige). Gibt null zurück, wenn nichts beiträgt.
 */
export function handleKerberos(config: DirectoryServerConfig, msg: KerberosMessage): KerberosMessage | null {
  if (config.kerberos === false) return null;
  const realm = config.realm;
  if (msg.op === 'asRequest') {
    const account = config.users.find((u) => u.user === msg.user);
    if (!account) return { kind: 'kerberos', op: 'error', id: msg.id, user: msg.user, realm, code: KRB_ERR_C_PRINCIPAL_UNKNOWN };
    if (msg.preAuth !== preAuth(realm, account.user, account.pass)) return { kind: 'kerberos', op: 'error', id: msg.id, user: msg.user, realm, code: KRB_ERR_PREAUTH_FAILED };
    return { kind: 'kerberos', op: 'asReply', id: msg.id, user: msg.user, realm, ticket: makeTgt(realm, config.secret, account.user) };
  }
  if (msg.op === 'tgsRequest') {
    const account = config.users.find((u) => u.user === msg.user);
    const valid = !!account && !!msg.user && msg.ticket === makeTgt(realm, config.secret, msg.user);
    if (!valid) return { kind: 'kerberos', op: 'error', id: msg.id, user: msg.user, realm, code: KRB_ERR_PREAUTH_FAILED };
    const service = (msg.service && msg.service.trim()) || msg.user!;
    return { kind: 'kerberos', op: 'tgsReply', id: msg.id, user: msg.user, realm, service, ticket: makeServiceTicket(realm, config.secret, service, msg.user!) };
  }
  return null;
}

/** Phase der zentralen Anmeldung eines Geräts. */
export type DirectoryPhase = 'idle' | 'binding' | 'searching' | 'as' | 'tgs' | 'ok' | 'failed';

/** Momentaufnahme der Verzeichnis-Anmeldung eines Geräts (für Oberfläche und Aufgabenprüfung). */
export interface DirectoryLoginState {
  server: string;
  realm: string;
  method: 'ldap' | 'kerberos';
  user: string;
  phase: DirectoryPhase;
  /** Bei Erfolg: ermittelte Gruppen (LDAP-Suche); bei Kerberos leer, falls nicht abgefragt. */
  groups?: readonly string[];
  /** Kerberos: ausgestelltes Ticket-Granting Ticket (gekürzt für die Anzeige). */
  tgt?: string;
  /** Kerberos: ausgestelltes Service-Ticket. */
  ticket?: string;
  /** Bei Misserfolg: i18n-Schlüssel des Grundes. */
  error?: string;
}

/** Was der Verzeichnis-Client vom Gerät braucht. */
export interface DirectoryClientHost {
  /** LDAP- bzw. Kerberos-Meldung an den Verzeichnisdienst schicken. */
  send(msg: LdapMessage | KerberosMessage): void;
  /** Anmeldung abgeschlossen (für Protokoll/Anzeige). */
  done?(state: DirectoryLoginState): void;
}

/** i18n-Schlüssel zu den Fehlercodes. */
function ldapError(result: number): string {
  return result === LDAP_NO_SUCH_OBJECT ? 'directory.err.noUser' : 'directory.err.credentials';
}
function kerberosError(code: number | undefined): string {
  if (code === KRB_ERR_C_PRINCIPAL_UNKNOWN) return 'directory.err.noUser';
  if (code === KRB_ERR_S_PRINCIPAL_UNKNOWN) return 'directory.err.noService';
  return 'directory.err.preauth';
}

/**
 * Verzeichnis-Client auf einem Endgerät: führt beim Start die zentrale Anmeldung durch
 * (LDAP: bind → search; Kerberos: AS → TGS) und hält das Ergebnis.
 */
export class DirectoryClient {
  #state: DirectoryLoginState;
  #id = 1;

  constructor(private config: DirectoryClientConfig, private host: DirectoryClientHost) {
    this.#state = { server: config.server, realm: config.realm, method: config.method ?? 'ldap', user: config.user, phase: 'idle' };
  }

  state(): DirectoryLoginState {
    return { ...this.#state, ...(this.#state.groups ? { groups: [...this.#state.groups] } : {}) };
  }

  /** Anmeldung beginnen. */
  start(): void {
    this.#state = { ...this.#state, phase: this.#state.method === 'kerberos' ? 'as' : 'binding' };
    if (this.#state.method === 'kerberos') {
      this.host.send({ kind: 'kerberos', op: 'asRequest', id: this.#id, user: this.config.user, realm: this.config.realm, preAuth: preAuth(this.config.realm, this.config.user, this.config.pass) });
    } else {
      this.host.send({ kind: 'ldap', op: 'bindRequest', id: this.#id, dn: this.config.user, password: this.config.pass });
    }
  }

  /** LDAP-Antwort verarbeiten. */
  onLdap(msg: LdapMessage): void {
    if (msg.op === 'bindResponse' && this.#state.phase === 'binding') {
      if (msg.result !== LDAP_SUCCESS) return this.#fail(ldapError(msg.result ?? LDAP_INVALID_CREDENTIALS));
      this.#state = { ...this.#state, phase: 'searching' };
      this.host.send({ kind: 'ldap', op: 'searchRequest', id: ++this.#id, filter: this.config.user });
      return;
    }
    if (msg.op === 'searchResponse' && this.#state.phase === 'searching') {
      if (msg.result !== LDAP_SUCCESS) return this.#fail(ldapError(msg.result ?? LDAP_NO_SUCH_OBJECT));
      this.#finish({ ...this.#state, phase: 'ok', groups: msg.groups ?? [] });
    }
  }

  /** Kerberos-Antwort verarbeiten. */
  onKerberos(msg: KerberosMessage): void {
    if (msg.op === 'error') return this.#fail(kerberosError(msg.code));
    if (msg.op === 'asReply' && this.#state.phase === 'as') {
      this.#state = { ...this.#state, phase: 'tgs', tgt: msg.ticket };
      this.host.send({ kind: 'kerberos', op: 'tgsRequest', id: ++this.#id, user: this.config.user, realm: this.config.realm, service: this.config.user, ticket: msg.ticket });
      return;
    }
    if (msg.op === 'tgsReply' && this.#state.phase === 'tgs') {
      this.#finish({ ...this.#state, phase: 'ok', ticket: msg.ticket });
    }
  }

  #fail(error: string): void {
    this.#finish({ ...this.#state, phase: 'failed', error });
  }

  #finish(state: DirectoryLoginState): void {
    this.#state = state;
    this.host.done?.(this.state());
  }
}
