<script lang="ts">
  import type { Device } from '../../core';
  import { t } from '../../i18n';
  import { simStore } from '../state/sim.svelte';

  /**
   * Monitoring-Dashboard: aggregierte Übersicht einer Überwachungsstation über die Dienste, die sie
   * schon betreibt (SNMP-Manager, Metrik-Server, Flussdaten-Collector, Telemetrie-Collector). Zeigt
   * Kennzahlen, eine Verfügbarkeits-Zeitleiste je Metrik-Ziel und die aktiven Alarme. Reine Live-Ansicht.
   */
  let { device }: { device: Device } = $props();

  const state = $derived((simStore.tick, simStore.sim?.getDeviceState(device.id)));
  const snmp = $derived(state?.snmpManager);
  const metrics = $derived(state?.metricsServer);
  const flow = $derived(state?.flowCollector);
  const telemetry = $derived(state?.telemetryCollector);

  const snmpUp = $derived(snmp?.devices.filter((d) => d.status === 'ok').length ?? 0);
  const snmpDown = $derived(snmp?.devices.filter((d) => d.status === 'timeout' || d.status === 'unreachable') ?? []);
  const metricsUp = $derived(metrics?.targets.filter((x) => x.up).length ?? 0);
  const metricsDown = $derived(metrics?.targets.filter((x) => !x.up && x.when > 0) ?? []);

  /** Alle Alarme: die Regeln des Metrik-Servers plus abgeleitete Alarme für nicht erreichbare Ziele. */
  const alarms = $derived.by(() => {
    const list: { severity: 'info' | 'warning' | 'critical'; text: string }[] = [];
    for (const a of metrics?.alerts ?? []) list.push({ severity: a.severity, text: t('monitoring.alarm.rule', { rule: a.rule, target: a.target, metric: a.metric, value: String(Math.round(a.value)), state: t(`monitoring.alarmState.${a.state}`) }) });
    for (const d of snmpDown) list.push({ severity: 'critical', text: t('monitoring.alarm.snmpDown', { target: d.name || d.target, status: t(`snmpManager.status.${d.status}`) }) });
    for (const x of metricsDown) list.push({ severity: 'warning', text: t('monitoring.alarm.targetDown', { target: x.address }) });
    const rank = { critical: 0, warning: 1, info: 2 };
    return list.sort((a, b) => rank[a.severity] - rank[b.severity]);
  });

  const hasAny = $derived(!!(snmp || metrics || flow || telemetry));
  const bytes = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} kB` : `${n} B`);
</script>

{#if !hasAny}
  <p class="muted">{t('monitoring.none')}</p>
{:else}
  <div class="head">
    <h3>{t('monitoring.title')}</h3>
    <span class="overall" class:problem={alarms.length > 0}>{alarms.length ? t('monitoring.statusProblem', { n: alarms.length }) : t('monitoring.statusOk')}</span>
  </div>

  <div class="tiles">
    {#if snmp}
      <div class="tile" class:warn={snmpDown.length > 0}>
        <div class="num">{snmpUp}<span class="of">/{snmp.devices.length}</span></div>
        <div class="lbl">{t('monitoring.kpi.snmp')}</div>
      </div>
    {/if}
    {#if metrics}
      <div class="tile" class:warn={metricsDown.length > 0}>
        <div class="num">{metricsUp}<span class="of">/{metrics.targets.length}</span></div>
        <div class="lbl">{t('monitoring.kpi.metrics')}</div>
      </div>
    {/if}
    {#if flow}
      <div class="tile">
        <div class="num">{flow.totalFlows}</div>
        <div class="lbl">{t('monitoring.kpi.flow')} · {bytes(flow.totalBytes)}</div>
      </div>
    {/if}
    {#if telemetry}
      <div class="tile">
        <div class="num">{telemetry.totalUpdates}<span class="of"> · {telemetry.targets.length}</span></div>
        <div class="lbl">{t('monitoring.kpi.telemetry')}</div>
      </div>
    {/if}
  </div>

  {#if metrics && metrics.targets.length}
    <h4>{t('monitoring.availability')}</h4>
    <table class="avail">
      <tbody>
        {#each metrics.targets as target (target.address)}
          <tr>
            <td class="addr">{target.address}</td>
            <td class="spark">
              {#each target.history.slice(-24) as point (point.when)}
                <span class="bar" class:up={point.up} class:down={!point.up} title={point.up ? t('monitoring.up') : t('monitoring.down')}></span>
              {/each}
              {#if !target.history.length}<span class="muted">–</span>{/if}
            </td>
            <td class="now"><span class="state" class:up={target.up} class:down={!target.up && target.when > 0}>{target.when === 0 ? t('monitoring.waiting') : target.up ? t('monitoring.up') : t('monitoring.down')}</span></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}

  <h4>{t('monitoring.alarms')} {#if alarms.length}<span class="count">{alarms.length}</span>{/if}</h4>
  {#if alarms.length}
    <ul class="alarms">
      {#each alarms as a, i (i)}
        <li class="sev-{a.severity}"><span class="sev">{t(`monitoring.sev.${a.severity}`)}</span> {a.text}</li>
      {/each}
    </ul>
  {:else}
    <p class="muted">{t('monitoring.noAlarms')}</p>
  {/if}
  <p class="hint">{t('monitoring.hint')}</p>
{/if}

<style>
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  h3 {
    margin: 0;
  }
  h4 {
    margin: 14px 0 4px;
    font-size: 0.85rem;
  }
  .overall {
    font-size: 0.8rem;
    padding: 2px 8px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--ok, #2e7d32) 20%, transparent);
    color: var(--ok, #2e7d32);
  }
  .overall.problem {
    background: color-mix(in srgb, var(--danger) 18%, transparent);
    color: var(--danger);
  }
  .tiles {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }
  .tile {
    flex: 1 1 90px;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 10px;
    text-align: center;
  }
  .tile.warn {
    border-color: var(--danger);
  }
  .num {
    font-size: 1.5rem;
    font-weight: 700;
  }
  .of {
    font-size: 0.9rem;
    font-weight: 400;
    color: var(--muted);
  }
  .lbl {
    font-size: 0.72rem;
    color: var(--muted);
  }
  table.avail {
    width: 100%;
    border-collapse: collapse;
  }
  .avail td {
    padding: 3px 6px;
    border-bottom: 1px solid var(--border);
    vertical-align: middle;
  }
  .addr {
    font-family: var(--mono, monospace);
    font-size: 0.8rem;
    white-space: nowrap;
  }
  .spark {
    width: 100%;
    line-height: 0;
  }
  .bar {
    display: inline-block;
    width: 5px;
    height: 14px;
    margin-right: 1px;
    border-radius: 1px;
    background: var(--ok, #2e7d32);
  }
  .bar.down {
    background: var(--danger);
  }
  .state {
    font-size: 0.75rem;
    padding: 1px 6px;
    border-radius: 8px;
  }
  .state.up {
    color: var(--ok, #2e7d32);
  }
  .state.down {
    color: var(--danger);
  }
  .now {
    text-align: right;
    white-space: nowrap;
  }
  ul.alarms {
    list-style: none;
    margin: 4px 0;
    padding: 0;
  }
  ul.alarms li {
    padding: 4px 8px;
    border-left: 3px solid var(--muted);
    margin-bottom: 3px;
    font-size: 0.82rem;
    background: var(--surface-2, rgba(127, 127, 127, 0.08));
  }
  li.sev-critical {
    border-left-color: var(--danger);
  }
  li.sev-warning {
    border-left-color: #c77700;
  }
  .sev {
    font-weight: 600;
    text-transform: uppercase;
    font-size: 0.68rem;
    margin-right: 4px;
  }
  .count {
    font-size: 0.75rem;
    color: var(--danger);
  }
  .hint {
    margin-top: 8px;
    font-size: 0.75rem;
    color: var(--muted);
  }
</style>
