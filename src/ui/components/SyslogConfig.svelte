<script lang="ts">
  import { untrack } from 'svelte';
  import { DraftSync } from '../draftSync';
  import { setSyslog, setSyslogServer, setSyslogTransport, canInstall, type Device } from '../../core';
  import { t } from '../../i18n';
  import { autosave } from '../autosave';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * Syslog (RFC 5424 über UDP 514, RFC 5426): Ereignisse dieses Geräts an einen Syslog-Server
   * schicken; auf Rechnern zusätzlich den Dienst «Syslog-Server» mit den empfangenen Meldungen.
   */
  let { device, server = false }: { device: Device; server?: boolean } = $props();
  let target = $state('');
  // Gespeicherten Wert übernehmen (auch nach Rückgängig oder Änderung auf der Befehlszeile).
  const sync = new DraftSync<string>();
  $effect(() => {
    const next = device.syslog ?? '';
    const id = device.id;
    untrack(() => (target = sync.sync(id, target, next).draft));
  });
  let error = $state<string | null>(null);
  const received = $derived((simStore.tick, server && device.syslogServer ? (simStore.sim?.getDeviceState(device.id) as { syslog?: { from: string; host: string; msgid: string; severity: number; text: string; received: number; params?: Record<string, string>; time?: string }[] } | undefined)?.syslog : undefined));
  const SEVERITY = ['emerg', 'alert', 'crit', 'err', 'warning', 'notice', 'info', 'debug'];
  // RFC 5424: Enterprise-Nummer 32473 ist für Dokumentation und Beispiele reserviert (RFC 5612).
  const SD_ID = 'leyonet@32473';
  // Filter über die gesammelten Meldungen (Schweregrad bis einschliesslich, Textsuche über Gerät/MSGID/Text).
  let maxSeverity = $state(7);
  let search = $state('');
  const shown = $derived(
    (received ?? []).filter(
      (m) => m.severity <= maxSeverity && (search.trim() === '' || `${m.host} ${m.msgid} ${m.text}`.toLowerCase().includes(search.trim().toLowerCase())),
    ),
  );
  function sdText(params?: Record<string, string>): string {
    const entries = Object.entries(params ?? {});
    return entries.length ? `[${SD_ID} ${entries.map(([k, v]) => `${k}="${v}"`).join(' ')}]` : '';
  }

  function save(quiet = false): boolean {
    if ((device.syslog ?? '') === target.trim()) return true;
    const result = setSyslog(editor.topology, device.id, target);
    if (!result.ok) {
      if (!quiet) error = t(`error.${result.error.code}`, result.error.params);
      return false;
    }
    error = null;
    editor.applyConfig(result.value);
    return true;
  }
  function toggle(on: boolean) {
    const result = setSyslogServer(editor.topology, device.id, on);
    error = result.ok ? null : t(`error.${result.error.code}`);
    if (result.ok) editor.applyConfig(result.value);
  }
  function setTransport(transport: 'udp' | 'tcp' | 'tls') {
    const result = setSyslogTransport(editor.topology, device.id, transport);
    error = result.ok ? null : t(`error.${result.error.code}`);
    if (result.ok) editor.applyConfig(result.value);
  }
</script>

<h3 data-help="syslog">{t('syslog.title')}</h3>
<form use:autosave={save} onsubmit={(e) => (e.preventDefault(), save(false))}>
  <label>{t('syslog.target')} <input bind:value={target} placeholder="192.168.1.10" spellcheck="false" autocomplete="off" disabled={editor.viewOnly} /></label>
  <small class="muted">{t('syslog.targetHint')}</small>
</form>
<label class="transport">{t('syslog.transport')}
  <select value={device.syslogTransport ?? 'udp'} disabled={editor.viewOnly} onchange={(e) => setTransport(e.currentTarget.value as 'udp' | 'tcp' | 'tls')}>
    <option value="udp">{t('syslog.transport.udp')}</option>
    <option value="tcp">{t('syslog.transport.tcp')}</option>
    <option value="tls">{t('syslog.transport.tls')}</option>
  </select>
</label>
<small class="muted">{t('syslog.transportHint')}</small>
{#if server && canInstall(device.type)}
  <label class="service">
    <input type="checkbox" checked={!!device.syslogServer} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
    <span><b>{t('syslog.server')}</b><small>{t('syslog.serverHint')}</small></span>
  </label>
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if received}
  <div class="filter">
    <label>{t('syslog.filter.severity')}
      <select bind:value={maxSeverity}>
        {#each SEVERITY as s, i (s)}<option value={i}>≤ {s}</option>{/each}
      </select>
    </label>
    <label class="search">{t('syslog.filter.search')} <input bind:value={search} placeholder={t('syslog.filter.placeholder')} spellcheck="false" autocomplete="off" /></label>
  </div>
  <ul class="log" role="log" aria-label={t('syslog.received')}>
    {#each [...shown].reverse() as m (m.received + m.from + m.msgid)}
      <li class="sev{m.severity}">
        <code>{m.time ?? `${(m.received / 1000).toFixed(1)} s`}</code>
        <b>{m.host}</b> <span class="muted">({m.from})</span>
        <code>{SEVERITY[m.severity]}</code> <code>{m.msgid}</code>
        <span>{m.text}</span>
        {#if sdText(m.params)}<code class="sd" title={t('syslog.sdHint')}>{sdText(m.params)}</code>{/if}
      </li>
    {:else}
      <li class="muted">{received.length ? t('syslog.noMatch') : t('syslog.none')}</li>
    {/each}
  </ul>
{/if}

<style>
  label {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .service {
    align-items: flex-start;
    margin-top: 10px;
  }
  .transport {
    margin-top: 10px;
  }
  .filter {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    margin-top: 10px;
  }
  .filter .search {
    flex: 1;
    min-width: 8rem;
  }
  .filter .search input {
    flex: 1;
  }
  .sd {
    color: var(--muted);
    font-size: 0.85em;
  }
  small {
    display: block;
    color: var(--muted);
  }
  .log {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: grid;
    gap: 3px;
    max-height: 18rem;
    overflow: auto;
  }
  .log li {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    padding: 3px 8px;
    border-left: 4px solid var(--border);
    overflow-wrap: anywhere;
  }
  .log li.sev4,
  .log li.sev3,
  .log li.sev2 {
    border-left-color: #8f1d24;
  }
  .error {
    color: var(--danger);
  }
</style>
