<script lang="ts">
  import { ALERT_OPS, ALERT_SEVERITIES, setMetricsServer, type AlertOp, type AlertRule, type AlertSeverity, type Device, type MetricsServerConfig } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * Metrik-Server (Pull): fragt die eingetragenen System-Exporter regelmässig über /metrics ab
   * (OpenMetrics) und zeigt je Ziel, ob es erreichbar ist, und einige gelesene Kennzahlen.
   */
  let { device }: { device: Device } = $props();

  const config = $derived(device.metricsServer);
  const locked = $derived(editor.viewOnly);
  const live = $derived((simStore.tick, editor.acting && config ? simStore.sim?.getDeviceState(device.id).metricsServer : undefined));
  let error = $state<string | null>(null);
  let target = $state('');
  let rule = $state<{ name: string; metric: string; op: AlertOp; threshold: string; for: string; severity: AlertSeverity }>({ name: '', metric: 'up', op: '<', threshold: '1', for: '0', severity: 'warning' });

  function apply(next: MetricsServerConfig | null): boolean {
    const result = setMetricsServer(editor.topology, device.id, next);
    if (!result.ok) {
      error = t(`error.${result.error.code}`, result.error.params);
      return false;
    }
    error = null;
    editor.applyConfig(result.value);
    return true;
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    if (config && target.trim() && apply({ ...config, targets: [...config.targets, target.trim()] })) target = '';
  }

  function addRule(event: SubmitEvent) {
    event.preventDefault();
    if (!config || !rule.name.trim() || !rule.metric.trim()) return;
    const next: AlertRule = { name: rule.name.trim(), metric: rule.metric.trim(), op: rule.op, threshold: Number(rule.threshold), for: Number(rule.for), severity: rule.severity };
    if (apply({ ...config, rules: [...(config.rules ?? []), next] })) rule = { name: '', metric: 'up', op: '<', threshold: '1', for: '0', severity: 'warning' };
  }

  function removeRule(index: number) {
    if (config) apply({ ...config, rules: (config.rules ?? []).filter((_, k) => k !== index) });
  }

  const bytes = (n: number) => (n < 10_000 ? `${n} B` : `${(n / 1024).toFixed(1)} KiB`);

  /** Verfügbarkeit in Prozent über den gespeicherten Verlauf. */
  function availability(history: { up: boolean }[]): number {
    if (!history.length) return 0;
    return Math.round((history.filter((p) => p.up).length / history.length) * 100);
  }

  /** Summe einer Kennzahl (über alle Anschlüsse) eines Ziels. */
  function sum(samples: { name: string; value: number }[], name: string): number | undefined {
    const matching = samples.filter((s) => s.name === name);
    return matching.length ? matching.reduce((a, s) => a + s.value, 0) : undefined;
  }
</script>

<label class="service">
  <input type="checkbox" checked={!!config} disabled={locked} onchange={(e) => apply(e.currentTarget.checked ? { targets: [] } : null)} />
  <span><b>{t('metricsServer.enable')}</b><small>{t('metricsServer.hint')}</small></span>
</label>

{#if config}
  <div class="row">
    <label>{t('metricsServer.interval')} <input class="num" type="number" min="5" max="3600" value={config.interval ?? 15} disabled={locked} onchange={(e) => apply({ ...config, interval: Number(e.currentTarget.value) })} /> s</label>
  </div>
  <h4>{t('metricsServer.targets')}</h4>
  <table>
    <thead>
      <tr><th scope="col">{t('metricsServer.col.target')}</th><th scope="col">{t('metricsServer.col.state')}</th><th scope="col">{t('metricsServer.col.uptime')}</th><th scope="col">{t('metricsServer.col.traffic')}</th><th scope="col">{t('metricsServer.col.history')}</th><th></th></tr>
    </thead>
    <tbody>
      {#each config.targets as ip, i (ip)}
        {@const d = live?.targets.find((x) => x.address === ip)}
        {@const time = d ? sum(d.samples, 'node_time_seconds') : undefined}
        {@const rx = d ? sum(d.samples, 'node_network_receive_bytes_total') : undefined}
        {@const tx = d ? sum(d.samples, 'node_network_transmit_bytes_total') : undefined}
        <tr>
          <td><code>{ip}</code></td>
          <td>{#if d && d.when > 0}<span class="state" class:up={d.up} class:down={!d.up}>{t(d.up ? 'metricsServer.up' : 'metricsServer.down')}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td>{time !== undefined ? `${Math.floor(time)} s` : ''}</td>
          <td>{#if rx !== undefined}↓ {bytes(rx)} ↑ {bytes(tx ?? 0)}{/if}</td>
          <td>
            {#if d && d.history.length}
              <span class="strip" title={t('metricsServer.availability', { percent: availability(d.history) })} aria-label={t('metricsServer.availability', { percent: availability(d.history) })}>
                {#each d.history.slice(-20) as point (point.when)}
                  <span class="cell" class:up={point.up} class:down={!point.up}></span>
                {/each}
              </span>
              <small>{availability(d.history)} %</small>
            {/if}
          </td>
          <td><button type="button" class="link" disabled={locked} onclick={() => apply({ ...config, targets: config.targets.filter((_, k) => k !== i) })}>{t('metricsServer.remove')}</button></td>
        </tr>
      {:else}
        <tr><td colspan="6" class="muted">{t('metricsServer.none')}</td></tr>
      {/each}
    </tbody>
  </table>
  <form class="row" onsubmit={add}>
    <input bind:value={target} placeholder="192.168.1.10" spellcheck="false" autocomplete="off" disabled={locked} aria-label={t('metricsServer.col.target')} />
    <button type="submit" disabled={locked || !target.trim()}>{t('metricsServer.add')}</button>
  </form>

  <h4>{t('metricsServer.rules')}</h4>
  <table>
    <thead>
      <tr><th scope="col">{t('metricsServer.col.rule')}</th><th scope="col">{t('metricsServer.col.condition')}</th><th scope="col">{t('metricsServer.col.for')}</th><th scope="col">{t('metricsServer.col.severity')}</th><th></th></tr>
    </thead>
    <tbody>
      {#each config.rules ?? [] as r, i (r.name + i)}
        <tr>
          <td>{r.name}</td>
          <td><code>{r.metric} {r.op} {r.threshold}</code></td>
          <td>{r.for ?? 0} s</td>
          <td>{t(`metricsServer.severity.${r.severity ?? 'warning'}`)}</td>
          <td><button type="button" class="link" disabled={locked} onclick={() => removeRule(i)}>{t('metricsServer.remove')}</button></td>
        </tr>
      {:else}
        <tr><td colspan="5" class="muted">{t('metricsServer.noRules')}</td></tr>
      {/each}
    </tbody>
  </table>
  <form class="row" onsubmit={addRule}>
    <input bind:value={rule.name} placeholder={t('metricsServer.col.rule')} spellcheck="false" autocomplete="off" disabled={locked} aria-label={t('metricsServer.col.rule')} />
    <input class="metric" bind:value={rule.metric} placeholder="up" spellcheck="false" autocomplete="off" disabled={locked} aria-label="{t('metricsServer.col.condition')} ({t('help.metrics.title')})" />
    <select bind:value={rule.op} disabled={locked} aria-label="op">
      {#each ALERT_OPS as op}<option value={op}>{op}</option>{/each}
    </select>
    <input class="num" type="number" step="any" bind:value={rule.threshold} disabled={locked} aria-label="threshold" />
    <input class="num" type="number" min="0" max="3600" bind:value={rule.for} disabled={locked} aria-label={t('metricsServer.col.for')} /> s
    <select bind:value={rule.severity} disabled={locked} aria-label={t('metricsServer.col.severity')}>
      {#each ALERT_SEVERITIES as s}<option value={s}>{t(`metricsServer.severity.${s}`)}</option>{/each}
    </select>
    <button type="submit" disabled={locked || !rule.name.trim() || !rule.metric.trim()}>{t('metricsServer.add')}</button>
  </form>

  {#if live && (live.alerts?.length ?? 0) > 0}
    <h4>{t('metricsServer.alerts')}</h4>
    <ul class="alerts" role="log" aria-label={t('metricsServer.alerts')}>
      {#each live.alerts as a (a.rule + a.target + Object.values(a.labels).join(','))}
        <li class={a.severity} class:pending={a.state === 'pending'}>
          <span class="badge">{t(`metricsServer.state.${a.state}`)}</span>
          <b>{a.rule}</b> <code>{a.target}</code>
          {#if Object.keys(a.labels).length}<small>{Object.entries(a.labels).map(([k, v]) => `${k}=${v}`).join(' ')}</small>{/if}
          <span class="muted">{a.metric} = {a.value}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  .service {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }
  small {
    display: block;
    color: var(--muted);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin-top: 8px;
  }
  .num {
    width: 5.5rem;
  }
  .metric {
    width: 10rem;
  }
  .strip {
    display: inline-flex;
    gap: 1px;
    vertical-align: middle;
  }
  .cell {
    width: 4px;
    height: 12px;
    border-radius: 1px;
    background: var(--border);
  }
  .cell.up {
    background: #1f8a4c;
  }
  .cell.down {
    background: #8f1d24;
  }
  .alerts {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: grid;
    gap: 3px;
    max-height: 14rem;
    overflow: auto;
  }
  .alerts li {
    padding: 3px 8px;
    border-left: 4px solid var(--border);
  }
  .alerts li.critical {
    border-left-color: #8f1d24;
  }
  .alerts li.warning {
    border-left-color: #b8860b;
  }
  .alerts li.pending {
    opacity: 0.7;
  }
  .badge {
    display: inline-block;
    padding: 0 6px;
    border-radius: 8px;
    border: 1px solid var(--border);
    font-size: 0.75rem;
  }
  h4 {
    margin: 12px 0 4px;
    font-size: 0.85rem;
  }
  table {
    border-collapse: collapse;
    font-size: 0.85rem;
  }
  th,
  td {
    padding: 3px 8px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  .state {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 8px;
    border: 1px solid var(--border);
  }
  .state.up {
    background: color-mix(in srgb, #1f8a4c 22%, transparent);
    border-color: #1f8a4c;
  }
  .state.down {
    background: color-mix(in srgb, #8f1d24 20%, transparent);
    border-color: #8f1d24;
  }
  .muted {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
</style>
