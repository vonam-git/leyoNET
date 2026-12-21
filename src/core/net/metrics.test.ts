import { describe, expect, it } from 'vitest';
import { formatOpenMetrics, type MetricFamily } from './metrics';

describe('formatOpenMetrics', () => {
  it('schreibt Gauge und Counter mit Metadaten im OpenMetrics-Format', () => {
    const families: MetricFamily[] = [
      { name: 'node_cpu_usage', type: 'gauge', help: 'Auslastung 0..1', samples: [{ value: 0.42 }] },
      { name: 'node_network_bytes', type: 'counter', help: 'Bytes je Anschluss', unit: 'bytes', samples: [{ labels: { iface: 'eth0', dir: 'rx' }, value: 1200 }] },
    ];
    const text = formatOpenMetrics(families);
    expect(text).toContain('# TYPE node_cpu_usage gauge');
    expect(text).toContain('# HELP node_cpu_usage Auslastung 0..1');
    expect(text).toContain('node_cpu_usage 0.42');
    expect(text).toContain('# TYPE node_network_bytes counter');
    expect(text).toContain('# UNIT node_network_bytes bytes');
    // Counter: Suffix _total und Labels in Reihenfolge.
    expect(text).toContain('node_network_bytes_total{iface="eth0",dir="rx"} 1200');
    // Endet mit # EOF und Zeilenumbruch.
    expect(text.endsWith('# EOF\n')).toBe(true);
  });

  it('maskiert Anführungszeichen, Backslash und Zeilenumbruch in Labelwerten', () => {
    const text = formatOpenMetrics([{ name: 'probe_info', type: 'gauge', help: 'x', samples: [{ labels: { note: 'a"b\\c\nd' }, value: 1 }] }]);
    expect(text).toContain('probe_info{note="a\\"b\\\\c\\nd"} 1');
  });

  it('gibt nicht endliche Werte nach OpenMetrics aus', () => {
    const text = formatOpenMetrics([{ name: 'm', type: 'gauge', help: '', samples: [{ value: Infinity }, { value: -Infinity }, { value: NaN }] }]);
    expect(text).toContain('m +Inf');
    expect(text).toContain('m -Inf');
    expect(text).toContain('m NaN');
    // Ohne Hilfetext keine HELP-Zeile.
    expect(text).not.toContain('# HELP m');
  });
});
