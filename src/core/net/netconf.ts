/**
 * Modellbasierte Konfiguration über eine API (NETCONF, RFC 6241, über SSH Port 830; RESTCONF,
 * RFC 8040, über HTTPS). Vereinfacht: get-config liest die aktuelle Konfiguration als Modellpfade
 * (dasselbe YANG-Modell wie die Telemetrie, RFC 7950), edit-config setzt ein schreibbares Blatt.
 *
 * Diese Datei enthält nur die reine Logik (ohne Netz/Transport): die aktuelle Konfiguration je
 * Blatt und die Abbildung eines Pfads auf eine echte Topologie-Operation. Jede Änderung geht so
 * denselben Weg wie die Befehlszeile oder ein Formular und gilt als normale Konfiguration.
 */
import { cliIfaceName } from '../cli/names';
import type { Device, NetInterface, Topology } from '../model/types';
import { getDevice, renameDevice, setInterfaceDescription, setInterfaceShutdown, type Result } from '../model/topology';
import { OPENCONFIG_CONFIG_LEAVES, perInterfaceConfig, type YangConfigLeaf } from './yang';

/** NETCONF läuft als SSH-Subsystem auf Port 830 (RFC 6242). */
export const NETCONF_PORT = 830;
/** RESTCONF läuft über HTTPS (RFC 8040); hier auf dem Standard-HTTPS-Port. */
export const RESTCONF_PORT = 443;
/** Längstens zulässiger Wert bei edit-config (Schutz gegen übergrosse Eingaben). */
export const MAX_CONFIG_VALUE = 128;

/** Ein Pfad des Modells mit seinem aktuellen Wert. */
export interface ConfigItem {
  path: string;
  value: string;
}

/** Nur physische Anschlüsse bekommen Konfig-Blätter (kein SVI/Loopback/Subinterface). */
function physical(name: string): boolean {
  return /^(?:eth\d+|port\d+|sfp\d+|serial\d+)$/.test(name);
}

/** Aktueller Wert eines Konfig-Blatts am Gerät (bzw. an einem Anschluss). */
function currentValue(device: Device, leaf: YangConfigLeaf, iface?: NetInterface): string {
  switch (leaf.op) {
    case 'hostname':
      return device.name;
    case 'description':
      return iface?.description ?? '';
    case 'enabled':
      return iface?.shutdown ? 'false' : 'true';
  }
}

/** Aktuelle Konfiguration als Liste von Modellpfad und Wert (für get-config). */
export function configModel(device: Device): ConfigItem[] {
  const items: ConfigItem[] = [];
  for (const leaf of OPENCONFIG_CONFIG_LEAVES) {
    if (perInterfaceConfig(leaf)) {
      for (const iface of device.interfaces) {
        const name = cliIfaceName(device, iface.index);
        if (!physical(name)) continue;
        items.push({ path: leaf.template.replace('{if}', name), value: currentValue(device, leaf, iface) });
      }
    } else {
      items.push({ path: leaf.template, value: currentValue(device, leaf) });
    }
  }
  return items;
}

/** Ein zu einem konkreten Pfad passendes Konfig-Blatt samt Anschluss (falls schnittstellenbezogen). */
export function matchConfig(device: Device, path: string): { leaf: YangConfigLeaf; iface?: NetInterface } | null {
  for (const leaf of OPENCONFIG_CONFIG_LEAVES) {
    if (perInterfaceConfig(leaf)) {
      for (const iface of device.interfaces) {
        const name = cliIfaceName(device, iface.index);
        if (physical(name) && leaf.template.replace('{if}', name) === path) return { leaf, iface };
      }
    } else if (leaf.template === path) {
      return { leaf };
    }
  }
  return null;
}

const fail = (code: 'unknownDevice' | 'unknownConfigPath' | 'invalidConfigValue'): Result<Topology> => ({ ok: false, error: { code } });

/**
 * Ein Konfig-Blatt per edit-config setzen. Prüft Pfad und Wert und leitet an die passende
 * Topologie-Operation weiter (deren eigene Fehler werden durchgereicht).
 */
export function applyConfigPath(t: Topology, deviceId: string, path: string, value: string): Result<Topology> {
  const device = getDevice(t, deviceId);
  if (!device) return fail('unknownDevice');
  const hit = matchConfig(device, path);
  if (!hit) return fail('unknownConfigPath');
  if (value.length > MAX_CONFIG_VALUE) return fail('invalidConfigValue');
  if (hit.leaf.type === 'boolean' && value !== 'true' && value !== 'false') return fail('invalidConfigValue');
  switch (hit.leaf.op) {
    case 'hostname':
      return renameDevice(t, deviceId, value);
    case 'description':
      return setInterfaceDescription(t, deviceId, hit.iface!.index, value);
    case 'enabled':
      return setInterfaceShutdown(t, deviceId, hit.iface!.index, value === 'false');
  }
}
