/**
 * Kennzahlen im OpenMetrics-Textformat (offene Spezifikation openmetrics.io, hervorgegangen aus
 * dem Prometheus-Expositionsformat). Reine Formatierung ohne Simulation: Ein Exporter stellt seine
 * Kennzahlen als Text bereit, ein Metrik-Server holt sie per HTTP ab (Pull-Modell).
 *
 * Das Format ist eine offene Spezifikation, aber keine Norm (RFC/IEEE/ITU-T); es steht daher
 * bewusst nicht in docs/normen.json. Die Schwellen-/Alarmgrundlage nutzt zusätzlich die normierten
 * SNMP-Mechanismen (RMON RFC 2819, Alarm-MIB RFC 3877).
 *
 * Unterstützt die zwei im Unterricht wichtigen Typen: `gauge` (Momentanwert, kann steigen und
 * fallen, z.B. Auslastung) und `counter` (zählt nur hoch, z.B. übertragene Bytes; der Probenname
 * trägt nach OpenMetrics das Suffix `_total`).
 */

export type MetricType = 'gauge' | 'counter';

/** Eine Messprobe: Wert mit optionalen Labels (name="wert"). */
export interface MetricSample {
  labels?: Record<string, string>;
  value: number;
}

/** Eine Kennzahl (Familie): Name, Typ, Hilfetext, optional Einheit, und ihre Proben. */
export interface MetricFamily {
  name: string;
  type: MetricType;
  help: string;
  unit?: string;
  samples: MetricSample[];
}

/** Inhaltstyp der OpenMetrics-Antwort (Version 1.0.0). */
export const OPENMETRICS_CONTENT_TYPE = 'application/openmetrics-text; version=1.0.0; charset=utf-8';

/**
 * Port des System-Exporters. 9100 ist der verbreitete De-facto-Port für Rechner-Kennzahlen
 * (kein offizieller IANA-Dienst); abrufbar z.B. mit http://ADRESSE:9100/metrics.
 */
export const METRICS_PORT = 9100;

/** Pfad der OpenMetrics-Ausgabe. */
export const METRICS_PATH = '/metrics';

/** Abfrage-Intervall des Metrik-Servers in Sekunden. */
export const SCRAPE_INTERVAL = { min: 5, max: 3600, default: 15 } as const;

/** Höchstzahl der Ziele je Metrik-Server. */
export const MAX_METRICS_TARGETS = 16;

/** Höchstzahl der Alarmregeln je Metrik-Server. */
export const MAX_ALERT_RULES = 24;

/** Haltezeit einer Alarmregel in Sekunden. */
export const ALERT_FOR = { min: 0, max: 3600, default: 0 } as const;

/** Erlaubte Vergleiche und Schweregrade (für Prüfung und Oberfläche). */
export const ALERT_OPS = ['>', '>=', '<', '<='] as const;
export const ALERT_SEVERITIES = ['info', 'warning', 'critical'] as const;

/** Vergleich einer Alarmregel auswerten. */
export function compareAlert(value: number, op: '>' | '>=' | '<' | '<=', threshold: number): boolean {
  switch (op) {
    case '>':
      return value > threshold;
    case '>=':
      return value >= threshold;
    case '<':
      return value < threshold;
    case '<=':
      return value <= threshold;
  }
}

/** Eindeutiger Text für eine Labelmenge (stabil sortiert), zum Zusammenfassen von Proben. */
export function labelKey(labels: Record<string, string>): string {
  return Object.keys(labels)
    .sort()
    .map((k) => `${k}=${labels[k]}`)
    .join(',');
}

/** Metrik- und Labelnamen nach OpenMetrics: Buchstabe/Unterstrich, dann Buchstaben/Ziffern/Unterstrich. */
export const METRIC_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function escapeHelp(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
}

function labelsText(labels?: Record<string, string>): string {
  const keys = labels ? Object.keys(labels) : [];
  if (keys.length === 0) return '';
  return `{${keys.map((k) => `${k}="${escapeLabelValue(labels![k]!)}"`).join(',')}}`;
}

/** Zahl ohne überflüssige Nachkommastellen; nicht endliche Werte nach OpenMetrics (+Inf/-Inf/NaN). */
function valueText(value: number): string {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Infinity) return '+Inf';
  if (value === -Infinity) return '-Inf';
  return String(value);
}

/**
 * Setzt eine Liste von Kennzahl-Familien in das OpenMetrics-Textformat um (endet mit `# EOF`).
 * Counter-Proben bekommen automatisch das Suffix `_total`.
 */
/** Eine eingelesene Probe (für den Metrik-Server): voller Name, Labels, Wert. */
export interface ParsedSample {
  name: string;
  labels: Record<string, string>;
  value: number;
}

function unescapeLabelValue(value: string): string {
  return value.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

/**
 * Liest OpenMetrics-Text in einzelne Proben ein (Metadaten- und Leerzeilen werden übersprungen).
 * Robust gegenüber unbekannten Zeilen: was nicht passt, wird ignoriert.
 */
export function parseOpenMetrics(text: string): ParsedSample[] {
  const out: ParsedSample[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([a-zA-Z_][a-zA-Z0-9_]*)(\{[^}]*\})?\s+(\S+)/.exec(line);
    if (!m) continue;
    const labels: Record<string, string> = {};
    if (m[2]) for (const lm of m[2].slice(1, -1).matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g)) labels[lm[1]!] = unescapeLabelValue(lm[2]!);
    const v = m[3]!;
    const value = v === '+Inf' ? Infinity : v === '-Inf' ? -Infinity : v === 'NaN' ? NaN : Number(v);
    if (!Number.isNaN(value) || v === 'NaN') out.push({ name: m[1]!, labels, value });
  }
  return out;
}

export function formatOpenMetrics(families: MetricFamily[]): string {
  const lines: string[] = [];
  for (const family of families) {
    lines.push(`# TYPE ${family.name} ${family.type}`);
    if (family.unit) lines.push(`# UNIT ${family.name} ${family.unit}`);
    if (family.help) lines.push(`# HELP ${family.name} ${escapeHelp(family.help)}`);
    const suffix = family.type === 'counter' ? '_total' : '';
    for (const sample of family.samples) lines.push(`${family.name}${suffix}${labelsText(sample.labels)} ${valueText(sample.value)}`);
  }
  lines.push('# EOF');
  return `${lines.join('\n')}\n`;
}
