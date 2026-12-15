/**
 * 802.1X (IEEE 802.1X-2020): portbasierte Netzzugangskontrolle. Der Supplicant (Endgerät) meldet
 * sich per EAP (RFC 3748) beim Authenticator (Switch-Port) an; der Authenticator trägt die EAP-Meldungen
 * per RADIUS (RFC 2865) zum Authentifizierungsserver und öffnet den Port erst bei «Access-Accept».
 *
 * Die EAP-Methode ist MD5-Challenge (EAP-MD5, RFC 1994). Wie die SIP-Digest-Anmeldung rechnet die
 * Simulation den Wert mit SHA-256 statt echtem MD5 – nur für den Unterricht, nicht für echte Geheimnisse.
 */
import { sha256Hex } from '../net/sha256';
import type { RadiusServerConfig } from '../model/types';
import type { EapMessage, EapolPdu, RadiusMessage } from './frames';

/** EAP-MD5-Antwort (RFC 1994): Hash aus EAP-Id, Passwort und Challenge. */
export function eapResponse(id: number, pass: string, challenge: string): string {
  return sha256Hex(`${id}:${pass}:${challenge}`).slice(0, 32);
}

/** RADIUS-Server: prüft die EAP-Anmeldungen der Authenticators und merkt sich offene Challenges. */
export class RadiusServer {
  #pending = new Map<string, { user: string; challenge: string }>();
  #seq = 0;

  handle(config: RadiusServerConfig, req: RadiusMessage): RadiusMessage | null {
    if (req.code !== 'accessRequest' || !req.eap || req.eap.code !== 'response') return null;
    const eap = req.eap;
    if (eap.type === 'identity') {
      const user = eap.identity ?? '';
      const state = sha256Hex(`radius-state:${user}:${++this.#seq}`).slice(0, 16);
      const challenge = sha256Hex(`radius-challenge:${state}`).slice(0, 32);
      this.#pending.set(state, { user, challenge });
      const next: EapMessage = { code: 'request', id: (eap.id + 1) & 0xff, type: 'md5', challenge };
      return { kind: 'radius', code: 'accessChallenge', id: req.id, user, state, eap: next };
    }
    if (eap.type === 'md5') {
      const open = req.state ? this.#pending.get(req.state) : undefined;
      if (req.state) this.#pending.delete(req.state);
      const account = open && config.users.find((u) => u.user === open.user);
      const ok = !!open && !!account && eap.response === eapResponse(eap.id, account.pass, open.challenge);
      const code = ok ? 'accessAccept' : 'accessReject';
      const result: EapMessage = { code: ok ? 'success' : 'failure', id: eap.id };
      return { kind: 'radius', code, id: req.id, user: open?.user, ...(ok && account && account.vlan ? { vlan: account.vlan } : {}), eap: result };
    }
    return null;
  }
}

export interface AuthenticatorHooks {
  /** Adresse des RADIUS-Servers (aus `Device.radius`); fehlt = Port kann nicht anmelden. */
  server(): string | null;
  /** EAPOL an den Supplicant an diesem Port schicken. */
  toSupplicant(port: number, mac: string, pdu: EapolPdu): void;
  /** RADIUS-Meldung an den Server schicken. */
  toServer(msg: RadiusMessage): void;
  /** Port für diese MAC-Adresse öffnen (optional in ein zugewiesenes VLAN). */
  onAuthorized(port: number, mac: string, user: string, vlan: number | undefined): void;
  /** Anmeldung abgelehnt (für Syslog). */
  onRejected(port: number, mac: string, user: string): void;
}

interface PortSession {
  mac: string;
  user?: string;
  state?: string;
  authorized: boolean;
  vlan?: number;
}

/**
 * Authenticator (Switch): je Port eine Sitzung. Der Port bleibt gesperrt (nur EAPOL erlaubt), bis der
 * Server «Access-Accept» schickt. Danach ist er für die angemeldete MAC-Adresse offen, ggf. im VLAN aus RADIUS.
 */
export class Dot1xAuthenticator {
  #ports = new Map<number, PortSession>();
  #radiusToPort = new Map<number, number>();
  #id = 0;

  constructor(private readonly hooks: AuthenticatorHooks) {}

  isAuthorized(port: number, mac: string): boolean {
    const s = this.#ports.get(port);
    return !!s && s.authorized && s.mac === mac;
  }

  /** Zugewiesenes VLAN eines offenen Ports (RFC 3580); sonst undefined. */
  assignedVlan(port: number): number | undefined {
    const s = this.#ports.get(port);
    return s?.authorized ? s.vlan : undefined;
  }

  /** Port zurücksetzen (Kabel gezogen, Port aus). */
  reset(port: number): void {
    this.#ports.delete(port);
  }

  onEapol(port: number, srcMac: string, pdu: EapolPdu): void {
    if (pdu.type === 'logoff') {
      this.#ports.delete(port);
      return;
    }
    if (pdu.type === 'start') {
      this.#ports.set(port, { mac: srcMac, authorized: false });
      this.hooks.toSupplicant(port, srcMac, { kind: 'eapol', type: 'eap', eap: { code: 'request', id: 1, type: 'identity' } });
      return;
    }
    const eap = pdu.eap;
    if (!eap || eap.code !== 'response') return;
    if (!this.hooks.server()) return;
    const session = this.#ports.get(port) ?? { mac: srcMac, authorized: false };
    session.mac = srcMac;
    if (eap.type === 'identity') session.user = eap.identity;
    this.#ports.set(port, session);
    const id = (this.#id = (this.#id + 1) & 0xff);
    this.#radiusToPort.set(id, port);
    this.hooks.toServer({ kind: 'radius', code: 'accessRequest', id, user: session.user, eap, ...(session.state ? { state: session.state } : {}) });
  }

  onRadius(msg: RadiusMessage): void {
    const port = this.#radiusToPort.get(msg.id);
    if (port === undefined) return;
    this.#radiusToPort.delete(msg.id);
    const session = this.#ports.get(port);
    if (!session) return;
    if (msg.code === 'accessChallenge') {
      session.state = msg.state;
      this.#ports.set(port, session);
      if (msg.eap) this.hooks.toSupplicant(port, session.mac, { kind: 'eapol', type: 'eap', eap: msg.eap });
      return;
    }
    if (msg.code === 'accessAccept') {
      session.authorized = true;
      session.vlan = msg.vlan;
      this.#ports.set(port, session);
      if (msg.eap) this.hooks.toSupplicant(port, session.mac, { kind: 'eapol', type: 'eap', eap: msg.eap });
      this.hooks.onAuthorized(port, session.mac, session.user ?? '', msg.vlan);
      return;
    }
    if (msg.code === 'accessReject') {
      session.authorized = false;
      this.#ports.set(port, session);
      if (msg.eap) this.hooks.toSupplicant(port, session.mac, { kind: 'eapol', type: 'eap', eap: msg.eap });
      this.hooks.onRejected(port, session.mac, session.user ?? '');
    }
  }

  /** Für «show authentication sessions» und den Gerätezustand. */
  sessions(): { port: number; mac: string; user?: string; authorized: boolean; vlan?: number }[] {
    return [...this.#ports.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([port, s]) => ({ port, mac: s.mac, ...(s.user ? { user: s.user } : {}), authorized: s.authorized, ...(s.vlan ? { vlan: s.vlan } : {}) }));
  }
}

/**
 * Supplicant (Endgerät): antwortet auf EAP-Requests des Authenticators. Gibt die nächste EAPOL-Meldung
 * zurück oder null (Success/Failure, nichts mehr zu senden). `authenticated` meldet den Abschluss.
 */
export function supplicantReply(user: string, pass: string, pdu: EapolPdu): { pdu: EapolPdu | null; result?: 'success' | 'failure' } {
  if (pdu.type !== 'eap' || !pdu.eap) return { pdu: null };
  const eap = pdu.eap;
  if (eap.code === 'success') return { pdu: null, result: 'success' };
  if (eap.code === 'failure') return { pdu: null, result: 'failure' };
  if (eap.code !== 'request') return { pdu: null };
  if (eap.type === 'identity') return { pdu: { kind: 'eapol', type: 'eap', eap: { code: 'response', id: eap.id, type: 'identity', identity: user } } };
  if (eap.type === 'md5') return { pdu: { kind: 'eapol', type: 'eap', eap: { code: 'response', id: eap.id, type: 'md5', response: eapResponse(eap.id, pass, eap.challenge ?? '') } } };
  return { pdu: null };
}
