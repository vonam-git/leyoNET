import type { WlanSecurity } from '../model/types';
import type { LinkControl } from './frames';

/**
 * Anmeldung eines WLAN-Clients beim Access Point nach IEEE 802.11-2020:
 * - Probe (der Client sucht die SSID),
 * - Authentisierung: Open System (WPA2/offen) oder SAE-Commit/Confirm (WPA3),
 * - Association,
 * - bei Enterprise ein 802.1X/EAP-Austausch (der Access Point reicht ihn an RADIUS weiter),
 * - der 4-Way-Handshake (EAPOL-Key), der die Sitzungsschlüssel aushandelt (alle ausser offen).
 * Beim Roaming heisst die Anmeldung «Reassociation».
 *
 * Beide Seiten berechnen dieselbe Schrittfolge aus dem Verfahren des Netzes; der Access Point
 * ist massgebend und nennt es in der Probe Response, der Client übernimmt es von dort.
 */
export interface WlanStep {
  from: 'sta' | 'ap';
  message: string;
  fields?: Record<string, string | number>;
}

/** Was ein Access Point an einem Funkplatz anbietet (null = keine Antwort). */
export interface WlanOffer {
  ssid: string;
  security: WlanSecurity;
  /** Personal: gemeinsames Passwort (PSK). */
  key?: string;
  /** Enterprise: Verwaltungsadresse des RADIUS-Servers. */
  radius?: string;
  /** Gäste-Isolation. */
  guest?: boolean;
}

/** Schritte der Anmeldung für ein Verfahren. `security` steht in der Probe Response. */
export function wlanSteps(security: WlanSecurity, reassociation: boolean, ssid: string): WlanStep[] {
  const assoc = reassociation ? 'Reassociation' : 'Association';
  const sae = security === 'wpa3' || security === 'wpa3-enterprise';
  const enterprise = security === 'wpa2-enterprise' || security === 'wpa3-enterprise';
  const steps: WlanStep[] = [
    { from: 'sta', message: 'Probe Request', fields: { ssid } },
    { from: 'ap', message: 'Probe Response', fields: { ssid, security } },
  ];
  if (sae) {
    steps.push(
      { from: 'sta', message: 'Authentication (SAE Commit)', fields: { algorithm: 'SAE' } },
      { from: 'ap', message: 'Authentication (SAE Commit)', fields: { algorithm: 'SAE' } },
      { from: 'sta', message: 'Authentication (SAE Confirm)', fields: { algorithm: 'SAE' } },
      { from: 'ap', message: 'Authentication (SAE Confirm)', fields: { algorithm: 'SAE', status: 'success' } },
    );
  } else {
    steps.push(
      { from: 'sta', message: 'Authentication', fields: { algorithm: 'Open System', seq: 1 } },
      { from: 'ap', message: 'Authentication', fields: { algorithm: 'Open System', seq: 2, status: 'success' } },
    );
  }
  steps.push(
    { from: 'sta', message: `${assoc} Request`, fields: { ssid } },
    { from: 'ap', message: `${assoc} Response`, fields: { status: 'success', aid: 1 } },
  );
  if (enterprise) {
    steps.push(
      { from: 'sta', message: 'EAPOL-Start' },
      { from: 'ap', message: 'EAP Request Identity' },
      { from: 'sta', message: 'EAP Response Identity' },
      { from: 'ap', message: 'EAP Challenge', fields: { via: 'RADIUS' } },
      { from: 'sta', message: 'EAP Response', fields: { via: 'RADIUS' } },
      { from: 'ap', message: 'EAP Success', fields: { via: 'RADIUS' } },
    );
  }
  if (security !== 'open') {
    steps.push(
      { from: 'ap', message: 'EAPOL-Key 1/4', fields: { anonce: 'a3f1…' } },
      { from: 'sta', message: 'EAPOL-Key 2/4', fields: { snonce: '7c02…', mic: 'yes' } },
      { from: 'ap', message: 'EAPOL-Key 3/4', fields: { gtk: 'encrypted', mic: 'yes' } },
      { from: 'sta', message: 'EAPOL-Key 4/4', fields: { mic: 'yes' } },
    );
  }
  return steps;
}

export function wlanStepIndex(steps: WlanStep[], message: LinkControl, from: WlanStep['from']): number {
  return steps.findIndex((s) => s.from === from && s.message === message.message);
}

/** Aufeinanderfolgende Schritte derselben Seite ab `index`. */
export function wlanRun(steps: WlanStep[], index: number, side: WlanStep['from']): WlanStep[] {
  const result: WlanStep[] = [];
  for (let i = index; i < steps.length && steps[i]!.from === side; i++) result.push(steps[i]!);
  return result;
}

export const toLink = (step: WlanStep): LinkControl => ({ kind: 'link', tech: 'wlan', message: step.message, ...(step.fields ? { fields: step.fields } : {}) });
