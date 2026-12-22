<script lang="ts">
  import { METRICS_PORT, setHostService, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /** System-Exporter: stellt Kennzahlen im OpenMetrics-Textformat unter /metrics bereit (Pull-Modell). */
  let { device }: { device: Device } = $props();

  const address = $derived(device.interfaces.find((i) => i.ip)?.ip ?? '');

  function toggle(on: boolean) {
    const result = setHostService(editor.topology, device.id, 'metricsExporter', on);
    if (result.ok) editor.applyConfig(result.value);
  }
</script>

<label class="service">
  <input type="checkbox" checked={!!device.metricsExporter} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('metrics.enable')}</b><small>{t('metrics.hint')}</small></span>
</label>

{#if device.metricsExporter && address}
  <p class="url">{t('metrics.url')} <code>http://{address}:{METRICS_PORT}/metrics</code></p>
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
  .url {
    margin: 10px 0 0;
    font-size: 0.85rem;
    color: var(--muted);
  }
</style>
