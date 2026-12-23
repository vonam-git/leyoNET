<script lang="ts">
  import { lldpMap, setSnmpManager, type Device, type SnmpManagerConfig } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * SNMP-Manager (Überwachung) auf einem Rechner: fragt die eingetragenen Geräte regelmässig ab
   * (Name, Laufzeit, Anschlüsse mit Zustand und Bytes) und sammelt ihre Traps (UDP 162).
   */
  let { device }: { device: Device } = $props();

  const config = $derived(device.snmpManager);
  const locked = $derived(editor.viewOnly);
  const live = $derived((simStore.tick, editor.acting && config ? simStore.sim?.getDeviceState(device.id).snmpManager : undefined));
  let error = $state<string | null>(null);
  let target = $state('');

  // Netzkarte aus LLDP (IEEE 802.1AB): aus den Nachbartabellen aller Geräte, verglichen mit dem Plan.
  const nameOf = (id: string) => editor.topology.devices.find((d) => d.id === id)?.name ?? id;
  const map = $derived((simStore.tick, editor.acting && config ? (simStore.sim ? lldpMap(editor.topology, (id) => simStore.sim!.getDeviceState(id).lldp ?? []) : undefined) : undefined));

  function apply(next: SnmpManagerConfig | null): boolean {
    const result = setSnmpManager(editor.topology, device.id, next);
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

  const uptime = (ticks: number) => {
    const s = Math.floor(ticks / 100);
    return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const bytes = (n: number) => (n < 10_000 ? `${n} B` : `${(n / 1024).toFixed(1)} KiB`);
</script>

<label class="service">
  <input type="checkbox" checked={!!config} disabled={locked} onchange={(e) => apply(e.currentTarget.checked ? { community: 'public', targets: [] } : null)} />
  <span><b>{t('snmpManager.enable')}</b><small>{t('snmpManager.hint')}</small></span>
</label>

{#if config}
  <div class="row">
    <label>{t('ops.snmp.community')} <input value={config.community} spellcheck="false" autocomplete="off" disabled={locked} onchange={(e) => apply({ ...config, community: e.currentTarget.value })} /></label>
    <label>{t('snmpManager.interval')} <input class="num" type="number" min="5" max="3600" value={config.interval ?? 30} disabled={locked} onchange={(e) => apply({ ...config, interval: Number(e.currentTarget.value) })} /> s</label>
  </div>
  <h4>{t('snmpManager.targets')}</h4>
  <table>
    <thead>
      <tr><th scope="col">{t('snmpManager.col.target')}</th><th scope="col">{t('snmpManager.col.state')}</th><th scope="col">{t('snmpManager.col.name')}</th><th scope="col">{t('snmpManager.col.uptime')}</th><th scope="col">{t('snmpManager.col.ports')}</th><th></th></tr>
    </thead>
    <tbody>
      {#each config.targets as ip, i (ip)}
        {@const d = live?.devices.find((x) => x.target === ip)}
        <tr>
          <td><code>{ip}</code></td>
          <td>{#if d}<span class="state" class:up={d.status === 'ok'} class:down={d.status === 'timeout' || d.status === 'unreachable'}>{t(`snmpManager.status.${d.status}`)}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td>{d?.name ?? ''}{#if d?.location}<small>{d.location}</small>{/if}</td>
          <td>{d?.uptime !== undefined ? uptime(d.uptime) : ''}</td>
          <td>
            {#each d?.interfaces ?? [] as p (p.index)}
              <span class="port" class:up={p.up} title={t('snmpManager.portTitle', { in: bytes(p.in), out: bytes(p.out) })}>{p.descr}</span>
            {/each}
          </td>
          <td><button type="button" class="link" disabled={locked} onclick={() => apply({ ...config, targets: config.targets.filter((_, k) => k !== i) })}>{t('snmpManager.remove')}</button></td>
        </tr>
      {:else}
        <tr><td colspan="6" class="muted">{t('snmpManager.none')}</td></tr>
      {/each}
    </tbody>
  </table>
  <form class="row" onsubmit={add}>
    <input bind:value={target} placeholder="192.168.1.1" spellcheck="false" autocomplete="off" disabled={locked} aria-label={t('snmpManager.col.target')} />
    <button type="submit" disabled={locked || !target.trim()}>{t('snmpManager.add')}</button>
  </form>
  {#if map}
    <h4 data-help="lldp">{t('snmpManager.map')}</h4>
    {#if map.expected.length === 0 && map.discovered.length === 0}
      <p class="muted">{t('snmpManager.mapNone')}</p>
    {:else}
      <ul class="map">
        {#each map.discovered as e (e.a + e.b)}
          <li>{nameOf(e.a)} ↔ {nameOf(e.b)}</li>
        {/each}
        {#each map.missing as e (e.a + e.b)}
          <li class="gap">{nameOf(e.a)} ↔ {nameOf(e.b)} <small>{t('snmpManager.mapGap')}</small></li>
        {/each}
      </ul>
      <p class="mapStatus" class:ok={map.matches} class:warn={!map.matches}>{map.matches ? t('snmpManager.mapOk') : t('snmpManager.mapDiff', { count: map.missing.length + map.extra.length })}</p>
    {/if}
  {/if}
  {#if live}
    <h4>{t('snmpManager.traps')}</h4>
    <ul class="log" role="log" aria-label={t('snmpManager.traps')}>
      {#each [...live.traps].reverse() as trap (trap.time + trap.from + trap.trap)}
        <li class:warn={trap.trap === 'linkDown' || trap.trap === 'authenticationFailure'}>
          <code>{(trap.time / 1000).toFixed(1)} s</code> <code>{trap.from}</code> <b>{trap.trap}</b>{#if trap.iface} <span>{trap.iface}</span>{/if}
          <span class="muted">{t(`snmpManager.trap.${trap.trap}`)}</span>
        </li>
      {:else}
        <li class="muted">{t('snmpManager.noTraps')}</li>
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
  .state,
  .port {
    display: inline-block;
    padding: 1px 6px;
    margin: 1px;
    border-radius: 8px;
    border: 1px solid var(--border);
  }
  .state.up,
  .port.up {
    background: color-mix(in srgb, #1f8a4c 22%, transparent);
    border-color: #1f8a4c;
  }
  .state.down {
    background: color-mix(in srgb, #8f1d24 20%, transparent);
    border-color: #8f1d24;
  }
  .log {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: grid;
    gap: 3px;
    max-height: 14rem;
    overflow: auto;
  }
  .log li {
    padding: 3px 8px;
    border-left: 4px solid var(--border);
  }
  .log li.warn {
    border-left-color: #8f1d24;
  }
  .map {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: grid;
    gap: 3px;
    font-size: 0.85rem;
  }
  .map li {
    padding: 3px 8px;
    border-left: 4px solid #1f8a4c;
  }
  .map li.gap {
    border-left-color: #8f1d24;
  }
  .map li.gap small {
    display: inline;
    color: #8f1d24;
  }
  .mapStatus {
    font-size: 0.85rem;
    margin: 4px 0 0;
  }
  .mapStatus.ok {
    color: #1f8a4c;
  }
  .mapStatus.warn {
    color: #8f1d24;
  }
  .muted {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
</style>
