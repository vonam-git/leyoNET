<script lang="ts">
  import { setHostService, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /** Flussanalyse-Dienst (Collector): nimmt Flussdaten (NetFlow v9 / IPFIX) von Geräten entgegen. */
  let { device }: { device: Device } = $props();

  const live = $derived((simStore.tick, editor.acting && device.flowCollector ? simStore.sim?.getDeviceState(device.id).flowCollector : undefined));

  function toggle(on: boolean) {
    const result = setHostService(editor.topology, device.id, 'flowCollector', on);
    if (result.ok) editor.applyConfig(result.value);
  }

  const PROTO: Record<number, string> = { 1: 'ICMP', 6: 'TCP', 17: 'UDP', 50: 'ESP', 89: 'OSPF', 112: 'VRRP' };
  const proto = (n: number) => PROTO[n] ?? String(n);
  const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1_048_576 ? `${(n / 1024).toFixed(1)} KiB` : `${(n / 1_048_576).toFixed(1)} MiB`);
  const endpoint = (ip: string, port: number) => (port ? `${ip}:${port}` : ip);
</script>

<label class="service">
  <input type="checkbox" checked={!!device.flowCollector} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('flow.enable')}</b><small>{t('flow.hint')}</small></span>
</label>

{#if device.flowCollector && live}
  <h4>{t('flow.live.title')}</h4>
  {#if live.totalFlows}
    <p class="totals">{t('flow.totals', { flows: String(live.totalFlows), bytes: bytes(live.totalBytes) })}</p>
    <table>
      <thead>
        <tr>
          <th scope="col">{t('flow.col.source')}</th>
          <th scope="col">{t('flow.col.dest')}</th>
          <th scope="col">{t('flow.col.proto')}</th>
          <th scope="col" class="r">{t('flow.col.packets')}</th>
          <th scope="col" class="r">{t('flow.col.bytes')}</th>
          <th scope="col">{t('flow.col.exporter')}</th>
        </tr>
      </thead>
      <tbody>
        {#each live.flows as f (f.exporter + f.src + f.dst + f.srcPort + f.dstPort + f.protocol)}
          <tr>
            <td><code>{endpoint(f.src, f.srcPort)}</code></td>
            <td><code>{endpoint(f.dst, f.dstPort)}</code></td>
            <td>{proto(f.protocol)}</td>
            <td class="r">{f.packets}</td>
            <td class="r">{bytes(f.bytes)}</td>
            <td><code>{f.exporter}</code></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="muted">{t('flow.none')}</p>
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
  table {
    border-collapse: collapse;
    font-size: 0.85rem;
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
