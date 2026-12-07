<script lang="ts">
  import { formatClock, setNtp, setSnmp, type Device, type SnmpAgentConfig } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';
  import { ui } from '../state/ui.svelte';

  /**
   * Betrieb eines Geräts: Uhr stellen per NTP (RFC 5905) und SNMP-Agent (SNMPv2c, RFC 3416).
   * In der Simulation zusätzlich die Uhrzeit, ob sie synchronisiert ist, und die SNMP-Zähler.
   */
  let { device }: { device: Device } = $props();

  const locked = $derived(editor.viewOnly);
  const live = $derived((simStore.tick, editor.acting ? simStore.sim?.getDeviceState(device.id) : undefined));
  const clock = $derived(live?.clock);
  let error = $state<string | null>(null);

  function apply(result: ReturnType<typeof setNtp>): boolean {
    if (!result.ok) {
      error = t(`error.${result.error.code}`, result.error.params);
      return false;
    }
    error = null;
    editor.applyConfig(result.value);
    return true;
  }

  function ntp(value: string) {
    if ((device.ntp ?? '') !== value.trim()) apply(setNtp(editor.topology, device.id, value));
  }

  function snmp(change: Partial<SnmpAgentConfig> | null) {
    if (change === null) return apply(setSnmp(editor.topology, device.id, null));
    const next = { community: 'public', ...(device.snmp ?? {}), ...change };
    for (const key of ['trapHost', 'location', 'contact'] as const) if (!next[key]?.trim()) delete next[key];
    apply(setSnmp(editor.topology, device.id, next));
  }
</script>

{#if ui.has('net.ntp') || device.ntp}
  <h3 data-help="ntp">{t('ops.ntp.title')}</h3>
  <label>{t('ops.ntp.server')} <input value={device.ntp ?? ''} placeholder="192.168.1.10" spellcheck="false" autocomplete="off" disabled={locked} onchange={(e) => ntp(e.currentTarget.value)} /></label>
  <small>{t('ops.ntp.hint')}</small>
  {#if clock}
    <p class="clock" class:ok={clock.synchronized}>
      <code>{formatClock(clock.time, clock.synchronized)}</code>
      <span>{clock.synchronized ? t('ops.ntp.synced', { stratum: clock.stratum }) : t('ops.ntp.unsynced')}</span>
      {#if clock.ntp?.offset !== undefined}<span class="muted">{t('ops.ntp.measure', { offset: clock.ntp.offset.toFixed(1), delay: (clock.ntp.delay ?? 0).toFixed(1) })}</span>{/if}
    </p>
  {/if}
{/if}

{#if ui.has('net.snmp') || device.snmp}
  <h3 data-help="snmp">{t('ops.snmp.title')}</h3>
  <label class="service">
    <input type="checkbox" checked={!!device.snmp} disabled={locked} onchange={(e) => snmp(e.currentTarget.checked ? {} : null)} />
    <span><b>{t('ops.snmp.agent')}</b><small>{t('ops.snmp.agentHint')}</small></span>
  </label>
  {#if device.snmp}
    <div class="grid">
      <label>{t('ops.snmp.community')} <input value={device.snmp.community} spellcheck="false" autocomplete="off" disabled={locked} onchange={(e) => snmp({ community: e.currentTarget.value })} /></label>
      <label>{t('ops.snmp.trapHost')} <input value={device.snmp.trapHost ?? ''} placeholder="192.168.1.10" spellcheck="false" autocomplete="off" disabled={locked} onchange={(e) => snmp({ trapHost: e.currentTarget.value })} /></label>
      <label>{t('ops.snmp.location')} <input value={device.snmp.location ?? ''} maxlength="64" disabled={locked} onchange={(e) => snmp({ location: e.currentTarget.value })} /></label>
      <label>{t('ops.snmp.contact')} <input value={device.snmp.contact ?? ''} maxlength="64" disabled={locked} onchange={(e) => snmp({ contact: e.currentTarget.value })} /></label>
    </div>
    <small>{t('ops.snmp.warning')}</small>
    {#if live?.snmpAgent}
      <p class="muted">{t('ops.snmp.counters', { requests: live.snmpAgent.getRequests + live.snmpAgent.getNexts, bad: live.snmpAgent.badCommunity, traps: live.snmpAgent.traps })}</p>
    {/if}
  {/if}
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  h3 {
    margin: 14px 0 6px;
    font-size: 0.85rem;
  }
  label {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .service {
    align-items: flex-start;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: 6px 12px;
    margin-top: 8px;
  }
  small {
    display: block;
    color: var(--muted);
  }
  .clock {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 4px 8px;
    border-left: 4px solid #8f1d24;
  }
  .clock.ok {
    border-left-color: #1f8a4c;
  }
  .muted {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
</style>
