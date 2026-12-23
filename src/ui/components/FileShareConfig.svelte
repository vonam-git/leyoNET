<script lang="ts">
  import { setFileShare, type Device, type FileShareConfig, type FileShare } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /**
   * Dateifreigabe auf einem NAS oder Server: SMB und/oder NFS einschalten und die Freigaben
   * (geteilte Ordner) mit ein paar Beispiel-Dateien pflegen. Endgeräte greifen in der Simulation
   * mit «smb <Adresse> <Freigabe>» bzw. «nfs …» darauf zu.
   */
  let { device }: { device: Device } = $props();

  const config = $derived(device.fileShare);
  const locked = $derived(editor.viewOnly);
  let error = $state<string | null>(null);
  let draft = $state({ name: '', files: '' });

  function apply(next: FileShareConfig | null): boolean {
    const result = setFileShare(editor.topology, device.id, next);
    if (!result.ok) {
      error = t(`error.${result.error.code}`, result.error.params);
      return false;
    }
    error = null;
    editor.applyConfig(result.value);
    return true;
  }

  function toggle(on: boolean) {
    apply(on ? { smb: true, shares: [] } : null);
  }

  function setProtocol(key: 'smb' | 'nfs', on: boolean) {
    if (!config) return;
    apply({ ...config, [key]: on });
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    if (!config) return;
    const files = draft.files.split(',').map((f) => f.trim()).filter(Boolean);
    const share: FileShare = { name: draft.name.trim(), ...(files.length ? { files } : {}) };
    if (apply({ ...config, shares: [...config.shares, share] })) draft = { name: '', files: '' };
  }

  function removeShare(index: number) {
    if (!config) return;
    apply({ ...config, shares: config.shares.filter((_, i) => i !== index) });
  }

  function setReadOnly(index: number, on: boolean) {
    if (!config) return;
    apply({ ...config, shares: config.shares.map((s, i) => (i === index ? { ...s, readOnly: on } : s)) });
  }
</script>

<section class="share">
  <label class="toggle">
    <input type="checkbox" checked={!!config} disabled={locked} onchange={(e) => toggle(e.currentTarget.checked)} />
    {t('share.enable')}
  </label>

  {#if config}
    <p class="hint">{t('share.hint')}</p>
    <div class="protocols">
      <label><input type="checkbox" checked={!!config.smb} disabled={locked} onchange={(e) => setProtocol('smb', e.currentTarget.checked)} /> {t('share.smb')}</label>
      <label><input type="checkbox" checked={!!config.nfs} disabled={locked} onchange={(e) => setProtocol('nfs', e.currentTarget.checked)} /> {t('share.nfs')}</label>
    </div>

    <h4>{t('share.shares')}</h4>
    {#if config.shares.length === 0}<p class="hint">{t('share.none')}</p>{/if}
    <ul class="shares">
      {#each config.shares as s, i (i)}
        <li>
          <span class="name">{s.name}</span>
          {#if s.files?.length}<span class="files">{s.files.join(', ')}</span>{/if}
          <label class="ro"><input type="checkbox" checked={!!s.readOnly} disabled={locked} onchange={(e) => setReadOnly(i, e.currentTarget.checked)} /> {t('share.readOnly')}</label>
          {#if !locked}<button type="button" class="del" onclick={() => removeShare(i)} aria-label={t('share.remove')}>✕</button>{/if}
        </li>
      {/each}
    </ul>

    {#if !locked}
      <form class="add" onsubmit={add}>
        <input placeholder={t('share.name')} bind:value={draft.name} maxlength="40" spellcheck="false" autocomplete="off" />
        <input placeholder={t('share.files')} bind:value={draft.files} spellcheck="false" autocomplete="off" />
        <button type="submit" disabled={!draft.name.trim()}>{t('share.add')}</button>
      </form>
    {/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}
  {/if}
</section>

<style>
  .share {
    display: grid;
    gap: 8px;
  }
  .toggle,
  .protocols label,
  .ro {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.85rem;
  }
  .protocols {
    display: flex;
    gap: 16px;
  }
  .hint {
    margin: 0;
    font-size: 0.78rem;
    color: var(--muted);
  }
  h4 {
    margin: 4px 0 0;
    font-size: 0.85rem;
  }
  .shares {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .shares li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 0.82rem;
  }
  .name {
    font-weight: 600;
    font-family: var(--mono, monospace);
  }
  .files {
    color: var(--muted);
    font-size: 0.76rem;
  }
  .del {
    margin-left: auto;
    border: none;
    background: none;
    color: var(--danger);
    cursor: pointer;
  }
  .add {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .add input {
    font: inherit;
    width: 9rem;
  }
  .err {
    margin: 0;
    color: var(--danger);
    font-size: 0.8rem;
  }
</style>
