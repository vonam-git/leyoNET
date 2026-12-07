<script lang="ts">
  import { parseIp, setBackupJob, setHostService, type BackupJob, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';
  import FileStore from './FileStore.svelte';

  /**
   * Datensicherung: Dieser Rechner als Sicherungsserver (bewahrt Sicherungen anderer auf) und
   * sein eigener Sicherungsjob (sichert die Daten seiner Dienste, Wiederherstellen in der Simulation).
   */
  let { device }: { device: Device } = $props();

  const job = $derived(device.backupJob);
  const locked = $derived(editor.viewOnly);
  const live = $derived((simStore.tick, editor.acting && job ? simStore.sim?.getDeviceState(device.id).backup : undefined));
  let error = $state<string | null>(null);

  /** Sicherungen dieses Rechners auf dem eingetragenen Sicherungsserver (aus dem Projekt). */
  const available = $derived.by(() => {
    if (!job) return [];
    const server = editor.topology.devices.find((d) => d.interfaces.some((i) => i.ip && parseIp(i.ip) === parseIp(job.server)));
    return (server?.files ?? []).filter((f) => f.kind === 'backup' && f.from === device.name).reverse();
  });

  function server(on: boolean) {
    const result = setHostService(editor.topology, device.id, 'backupServer', on);
    if (result.ok) editor.applyConfig(result.value);
  }

  function apply(next: BackupJob | null) {
    const result = setBackupJob(editor.topology, device.id, next);
    if (!result.ok) {
      error = t(`error.${result.error.code}`, result.error.params);
      return;
    }
    error = null;
    editor.applyConfig(result.value);
  }
</script>

<label class="service">
  <input type="checkbox" checked={!!job} disabled={locked} onchange={(e) => apply(e.currentTarget.checked ? { server: '192.168.1.10' } : null)} />
  <span><b>{t('backup.job')}</b><small>{t('backup.jobHint')}</small></span>
</label>
{#if job}
  <div class="row">
    <label>{t('backup.server')} <input value={job.server} spellcheck="false" autocomplete="off" disabled={locked} onchange={(e) => apply({ ...job, server: e.currentTarget.value })} /></label>
    <label>{t('backup.interval')} <input class="num" type="number" min="1" max="1440" value={job.interval ?? 60} disabled={locked} onchange={(e) => apply({ ...job, interval: Number(e.currentTarget.value) })} /> min</label>
    <label>{t('backup.keep')} <input class="num" type="number" min="1" max="10" value={job.keep ?? 5} disabled={locked} onchange={(e) => apply({ ...job, keep: Number(e.currentTarget.value) })} /></label>
  </div>
  {#if editor.acting}
    <div class="row">
      <button type="button" disabled={locked || live?.running} onclick={() => simStore.backupNow(device.id)}>{t('backup.now')}</button>
      {#if live?.last}
        <span class:ok={live.last.ok} class:bad={!live.last.ok}>{t(live.last.restore ? (live.last.ok ? 'backup.lastRestored' : 'backup.lastRestoreFailed') : live.last.ok ? 'backup.lastOk' : 'backup.lastFailed', { name: live.last.name, reason: live.last.error ?? '' })}</span>
      {/if}
    </div>
    {#if available.length}
      <h4>{t('backup.restoreTitle')}</h4>
      <ul>
        {#each available as file (file.name)}
          <li><code>{file.name}</code> <button type="button" class="link" disabled={locked || live?.running} onclick={() => simStore.restoreBackup(device.id, file.name)}>{t('backup.restore')}</button></li>
        {/each}
      </ul>
    {/if}
  {:else}
    <small>{t('backup.simHint')}</small>
  {/if}
{/if}

<label class="service top">
  <input type="checkbox" checked={!!device.backupServer} disabled={locked} onchange={(e) => server(e.currentTarget.checked)} />
  <span><b>{t('backup.serverService')}</b><small>{t('backup.serverHint')}</small></span>
</label>
{#if device.backupServer || device.files?.some((f) => f.kind === 'backup')}
  <FileStore {device} kind="backup" />
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  .service {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }
  .top {
    margin-top: 14px;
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
    width: 5rem;
  }
  h4 {
    margin: 12px 0 4px;
    font-size: 0.85rem;
  }
  ul {
    margin: 0;
    padding-left: 1.2rem;
  }
  .ok {
    color: #1f8a4c;
  }
  .bad,
  .error {
    color: var(--danger);
  }
</style>
