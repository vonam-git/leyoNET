/**
 * Vereinfachtes, lesbares Datenmodell nach Art von OpenConfig (YANG, RFC 7950). Es beschreibt die
 * Pfade, unter denen ein Gerät seinen Zustand bereitstellt - für die Telemetrie (gNMI-vereinfacht,
 * Abo/Push) und später für die API-Konfiguration (NETCONF/RESTCONF). Jedes Blatt verweist auf eine
 * echte Kennzahl aus der Simulation (`deviceMetricFamilies`), damit nur reale Werte gesendet werden.
 *
 * Die Pfadvorlage enthält bei schnittstellenbezogenen Blättern den Platzhalter `{if}` für den
 * Namen des Anschlusses. Der Schema-Pfad (für die Modell-Ansicht) lässt den Namensschlüssel weg.
 */

/** Ein Blatt des Datenmodells (ein abfragbarer Zustandswert). */
export interface YangLeaf {
  /** Pfadvorlage; `{if}` wird bei der Ausgabe durch den Anschlussnamen ersetzt. */
  template: string;
  /** Kennzahl-Familie aus `deviceMetricFamilies`, aus der der Wert stammt. */
  metric: string;
  /** Art des Werts: Zähler (counter), Momentanwert (gauge) oder Status (0/1). */
  type: 'counter' | 'gauge' | 'status';
  /** i18n-Schlüssel der Beschreibung (die Oberfläche übersetzt). */
  descKey: string;
}

/** Ein Modul des Datenmodells, für die Gruppierung in der Modell-Ansicht. */
export interface YangModule {
  /** Modulname (wie in OpenConfig). */
  name: string;
  /** i18n-Schlüssel der Beschreibung. */
  descKey: string;
  /** Pfadanfang(e), die zu diesem Modul gehören. */
  root: string;
}

/** Die Blätter des Modells (nur Zustand, read-only; Konfiguration kommt mit NETCONF später dazu). */
export const OPENCONFIG_LEAVES: readonly YangLeaf[] = [
  { template: '/interfaces/interface[name={if}]/state/counters/in-octets', metric: 'node_network_receive_bytes', type: 'counter', descKey: 'yang.leaf.inOctets' },
  { template: '/interfaces/interface[name={if}]/state/counters/out-octets', metric: 'node_network_transmit_bytes', type: 'counter', descKey: 'yang.leaf.outOctets' },
  { template: '/interfaces/interface[name={if}]/state/oper-status', metric: 'node_interface_up', type: 'status', descKey: 'yang.leaf.operStatus' },
  { template: '/system/state/up-time', metric: 'node_time_seconds', type: 'gauge', descKey: 'yang.leaf.upTime' },
];

/** Ein schreibbares Konfig-Blatt des Modells (für NETCONF/RESTCONF edit-config). */
export interface YangConfigLeaf {
  /** Pfadvorlage; `{if}` wird durch den Anschlussnamen ersetzt. */
  template: string;
  /** Art des Werts: Text oder Wahrheitswert (true/false). */
  type: 'string' | 'boolean';
  /** Welche Konfiguration das Blatt setzt (Zuordnung zur Topologie-Operation). */
  op: 'hostname' | 'description' | 'enabled';
  /** i18n-Schlüssel der Beschreibung. */
  descKey: string;
}

/**
 * Die schreibbaren Konfig-Blätter (klein und klar): Hostname, Anschluss-Beschreibung und
 * Anschluss an/aus. Jedes Blatt wird beim `edit-config` auf eine echte Topologie-Operation
 * abgebildet (siehe `net/netconf.ts`), damit die Änderung wie jede andere Konfiguration gilt.
 */
export const OPENCONFIG_CONFIG_LEAVES: readonly YangConfigLeaf[] = [
  { template: '/system/config/hostname', type: 'string', op: 'hostname', descKey: 'yang.leaf.hostname' },
  { template: '/interfaces/interface[name={if}]/config/description', type: 'string', op: 'description', descKey: 'yang.leaf.description' },
  { template: '/interfaces/interface[name={if}]/config/enabled', type: 'boolean', op: 'enabled', descKey: 'yang.leaf.enabled' },
];

/** Ein Konfig-Blatt ist schnittstellenbezogen, wenn seine Vorlage den Platzhalter enthält. */
export function perInterfaceConfig(leaf: YangConfigLeaf): boolean {
  return leaf.template.includes('{if}');
}

/** Schema-Pfad eines Konfig-Blatts (ohne Namensschlüssel) für die Modell-Ansicht. */
export function configSchemaPath(leaf: YangConfigLeaf): string {
  return leaf.template.replace('[name={if}]', '');
}

/** Die Module des Modells, in der Reihenfolge der Anzeige. */
export const OPENCONFIG_MODULES: readonly YangModule[] = [
  { name: 'openconfig-interfaces', descKey: 'yang.module.interfaces', root: '/interfaces' },
  { name: 'openconfig-system', descKey: 'yang.module.system', root: '/system' },
];

/** Ein Blatt ist schnittstellenbezogen, wenn seine Vorlage den Platzhalter enthält. */
export function perInterface(leaf: YangLeaf): boolean {
  return leaf.template.includes('{if}');
}

/** Schema-Pfad (ohne Namensschlüssel) für die Modell-Ansicht. */
export function schemaPath(leaf: YangLeaf): string {
  return leaf.template.replace('[name={if}]', '');
}

/** Konkreter Pfad für einen bestimmten Anschluss (oder der Schema-Pfad, wenn nicht schnittstellenbezogen). */
export function instancePath(leaf: YangLeaf, iface?: string): string {
  return iface !== undefined ? leaf.template.replace('{if}', iface) : schemaPath(leaf);
}

/** Alle gültigen Abo-Pfadanfänge (für die Prüfung einer Telemetrie-Konfiguration). */
export const TELEMETRY_ROOTS: readonly string[] = OPENCONFIG_MODULES.map((m) => m.root);
