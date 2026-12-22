<script lang="ts">
  import { canFlowExport, canLldp, canSla, formatClock, isSwitchType, setNtp, setSnmp, setFlowExport, setLldp, setMonitorSource, setMonitorDestination, removeMonitorSession, setSlaProbe, removeSlaProbe, FLOW_PROTOCOLS, FLOW_PORT, FLOW_ACTIVE_TIMEOUT, FLOW_IDLE_TIMEOUT, type Device, type SnmpAgentConfig, type FlowExportConfig, type FlowProtocol, type MonitorDirection } from '../../core';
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

  function flow(change: Partial<FlowExportConfig>) {
    const next: FlowExportConfig = { collector: '', protocol: 'ipfix', ...(device.flowExport ?? {}), ...change };
    if (!next.collector.trim()) return apply(setFlowExport(editor.topology, device.id, null));
    if (!next.activeTimeout) delete next.activeTimeout;
    if (!next.idleTimeout) delete next.idleTimeout;
    apply(setFlowExport(editor.topology, device.id, next));
  }

  function lldp(on: boolean) {
    apply(setLldp(editor.topology, device.id, on));
  }

  const SPAN_SESSION = 1;
  const span = $derived(device.monitors?.find((m) => m.id === SPAN_SESSION));
  function spanSource(value: string) {
    if (value === '') apply(removeMonitorSession(editor.topology, device.id, SPAN_SESSION));
    else apply(setMonitorSource(editor.topology, device.id, SPAN_SESSION, Number(value), span?.direction ?? 'both'));
  }
  function spanDir(dir: MonitorDirection) {
    if (span?.source !== undefined) apply(setMonitorSource(editor.topology, device.id, SPAN_SESSION, span.source, dir));
  }
  function spanDest(value: string) {
    if (value !== '') apply(setMonitorDestination(editor.topology, device.id, SPAN_SESSION, Number(value)));
  }

  const SLA_ID = 1;
  const slaProbe = $derived(device.slaProbes?.find((p) => p.id === SLA_ID));
  function slaTarget(value: string) {
    if (value.trim() === '') apply(removeSlaProbe(editor.topology, device.id, SLA_ID));
    else apply(setSlaProbe(editor.topology, device.id, { id: SLA_ID, target: value.trim(), interval: slaProbe?.interval ?? 10 }));
  }
  function slaInterval(value: number) {
    if (slaProbe) apply(setSlaProbe(editor.topology, device.id, { id: SLA_ID, target: slaProbe.target, interval: value }));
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
{#if canFlowExport(device.type) && (ui.has('net.flow') || device.flowExport)}
  <h3>{t('ops.flow.title')}</h3>
  <label>{t('ops.flow.collector')} <input value={device.flowExport?.collector ?? ''} placeholder="192.168.1.10" spellcheck="false" autocomplete="off" disabled={locked} onchange={(e) => flow({ collector: e.currentTarget.value })} /></label>
  <small>{t('ops.flow.hint')}</small>
  {#if device.flowExport}
    <div class="grid">
      <label>{t('ops.flow.protocol')}
        <select value={device.flowExport.protocol} disabled={locked} onchange={(e) => flow({ protocol: e.currentTarget.value as FlowProtocol })}>
          {#each FLOW_PROTOCOLS as p (p)}<option value={p}>{t(`flow.protocol.${p}`)} (UDP {FLOW_PORT[p]})</option>{/each}
        </select>
      </label>
      <label>{t('ops.flow.active')} <input type="number" min={FLOW_ACTIVE_TIMEOUT.min} max={FLOW_ACTIVE_TIMEOUT.max} value={device.flowExport.activeTimeout ?? FLOW_ACTIVE_TIMEOUT.default} disabled={locked} onchange={(e) => flow({ activeTimeout: Number(e.currentTarget.value) })} /></label>
      <label>{t('ops.flow.idle')} <input type="number" min={FLOW_IDLE_TIMEOUT.min} max={FLOW_IDLE_TIMEOUT.max} value={device.flowExport.idleTimeout ?? FLOW_IDLE_TIMEOUT.default} disabled={locked} onchange={(e) => flow({ idleTimeout: Number(e.currentTarget.value) })} /></label>
    </div>
    {#if live?.flowExporter}<small>{t('ops.flow.live', { active: String(live.flowExporter.activeFlows), exported: String(live.flowExporter.exportedFlows) })}</small>{/if}
  {/if}
{/if}
{#if canLldp(device.type) && (ui.has('net.lldp') || device.lldp)}
  <h3 data-help="lldp">{t('ops.lldp.title')}</h3>
  <label class="toggle">
    <input type="checkbox" checked={!!device.lldp} disabled={locked} onchange={(e) => lldp(e.currentTarget.checked)} />
    <span><b>{t('ops.lldp.enable')}</b><small>{t('ops.lldp.hint')}</small></span>
  </label>
  {#if device.lldp && live?.lldp}
    {#if live.lldp.length}
      <table class="lldp">
        <thead><tr><th>{t('ops.lldp.localPort')}</th><th>{t('ops.lldp.system')}</th><th>{t('ops.lldp.remotePort')}</th><th>{t('ops.lldp.mgmt')}</th></tr></thead>
        <tbody>
          {#each live.lldp as n (n.localPort)}
            <tr><td>{t('ops.lldp.port', { n: n.localPort + 1 })}</td><td>{n.system}</td><td>{n.port}</td><td>{n.mgmt ?? '–'}</td></tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <small class="muted">{t('ops.lldp.none')}</small>
    {/if}
  {/if}
{/if}
{#if isSwitchType(device.type) && (ui.has('net.span') || device.monitors?.length)}
  <h3 data-help="span">{t('ops.span.title')}</h3>
  <small>{t('ops.span.hint')}</small>
  <div class="grid">
    <label>{t('ops.span.source')}
      <select value={span?.source ?? ''} disabled={locked} onchange={(e) => spanSource(e.currentTarget.value)}>
        <option value="">{t('ops.span.none')}</option>
        {#each device.interfaces as iface (iface.index)}<option value={iface.index}>{t('ops.span.port', { n: iface.index + 1 })}</option>{/each}
      </select>
    </label>
    <label>{t('ops.span.direction')}
      <select value={span?.direction ?? 'both'} disabled={locked || span?.source === undefined} onchange={(e) => spanDir(e.currentTarget.value as MonitorDirection)}>
        <option value="both">{t('ops.span.dir.both')}</option>
        <option value="rx">{t('ops.span.dir.rx')}</option>
        <option value="tx">{t('ops.span.dir.tx')}</option>
      </select>
    </label>
    <label>{t('ops.span.destination')}
      <select value={span?.destination ?? ''} disabled={locked} onchange={(e) => spanDest(e.currentTarget.value)}>
        <option value="">{t('ops.span.none')}</option>
        {#each device.interfaces as iface (iface.index)}<option value={iface.index} disabled={iface.index === span?.source}>{t('ops.span.port', { n: iface.index + 1 })}</option>{/each}
      </select>
    </label>
  </div>
{/if}
{#if canSla(device.type) && (ui.has('net.sla') || device.slaProbes?.length)}
  <h3 data-help="sla">{t('ops.sla.title')}</h3>
  <small>{t('ops.sla.hint')}</small>
  <div class="grid">
    <label>{t('ops.sla.target')} <input value={slaProbe?.target ?? ''} placeholder="192.168.1.10" spellcheck="false" autocomplete="off" disabled={locked} onchange={(e) => slaTarget(e.currentTarget.value)} /></label>
    <label>{t('ops.sla.interval')} <input type="number" min="1" max="300" value={slaProbe?.interval ?? 10} disabled={locked || !slaProbe} onchange={(e) => slaInterval(Number(e.currentTarget.value))} /></label>
  </div>
  {#if slaProbe && live?.sla}
    {@const r = live.sla.find((x) => x.id === SLA_ID)}
    {#if r}
      <p class="clock" class:ok={r.up}>
        <span><b>{r.up ? t('ops.sla.up') : t('ops.sla.down')}</b></span>
        <span class="muted">{t('ops.sla.measure', { rtt: r.lastRtt !== undefined ? Math.round(r.lastRtt) : '–', jitter: r.jitter !== undefined ? Math.round(r.jitter) : '–', loss: Math.round(r.loss * 100) })}</span>
      </p>
    {:else}
      <small class="muted">{t('ops.sla.none')}</small>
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
