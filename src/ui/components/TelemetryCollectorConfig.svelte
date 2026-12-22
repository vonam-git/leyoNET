<script lang="ts">
  import { setHostService, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /** Telemetrie-Collector: nimmt gestreamte Zustandsdaten (gNMI-vereinfacht) von Geräten entgegen. */
  let { device }: { device: Device } = $props();

  const live = $derived((simStore.tick, editor.acting && device.telemetryCollector ? simStore.sim?.getDeviceState(device.id).telemetryCollector : undefined));

  function toggle(on: boolean) {
    const result = setHostService(editor.topology, device.id, 'telemetryCollector', on);
    if (result.ok) editor.applyConfig(result.value);
  }

  const number = (n: number) => (Number.isInteger(n) ? n.toLocaleString('de-CH') : String(n));
</script>

<label class="service">
  <input type="checkbox" checked={!!device.telemetryCollector} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('telemetry.enable')}</b><small>{t('telemetry.hint')}</small></span>
</label>

{#if device.telemetryCollector && live}
  <h4>{t('telemetry.live.title')}</h4>
  {#if live.targets.length}
    <p class="totals">{t('telemetry.totals', { targets: String(live.targets.length), updates: String(live.totalUpdates) })}</p>
    {#each live.targets as tg (tg.target)}
      <details>
        <summary><b>{tg.target}</b> <code>{tg.from}</code> <span class="muted">{t('telemetry.samples', { n: String(tg.samples.length) })}</span></summary>
        <table>
          <thead><tr><th scope="col">{t('telemetry.col.path')}</th><th scope="col" class="r">{t('telemetry.col.value')}</th></tr></thead>
          <tbody>
            {#each tg.samples as s (s.path)}
              <tr><td><code>{s.path}</code></td><td class="r">{number(s.value)}</td></tr>
            {/each}
          </tbody>
        </table>
      </details>
    {/each}
  {:else}
    <p class="muted">{t('telemetry.none')}</p>
  {/if}
{/if}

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
  h4 {
    margin: 12px 0 4px;
    font-size: 0.85rem;
  }
  .totals {
    margin: 0 0 6px;
    color: var(--muted);
    font-size: 0.85rem;
  }
  details {
    margin: 4px 0;
  }
  summary {
    cursor: pointer;
  }
  table {
    border-collapse: collapse;
    font-size: 0.85rem;
    margin: 4px 0 4px 12px;
  }
  th,
  td {
    padding: 3px 8px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    white-space: nowrap;
  }
  .r {
    text-align: right;
  }
  .muted {
    color: var(--muted);
  }
</style>
