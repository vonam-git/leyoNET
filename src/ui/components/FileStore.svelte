<script lang="ts">
  import { removeFile, type Device, type StoredFile } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { downloadText } from '../persist/files';

  /** Abgelegte Dateien eines Rechners (Konfigurationen vom TFTP-Server oder Sicherungen): ansehen, herunterladen, löschen. */
  let { device, kind }: { device: Device; kind: StoredFile['kind'] } = $props();

  const files = $derived((device.files ?? []).filter((f) => f.kind === kind));
  const locked = $derived(editor.viewOnly);
  let open = $state<string | null>(null);

  function remove(name: string) {
    const result = removeFile(editor.topology, device.id, name);
    if (result.ok) editor.applyConfig(result.value);
  }
  const size = (n: number) => (n < 10_000 ? `${n} B` : `${(n / 1024).toFixed(1)} KiB`);
  /** Inhalt zum Anzeigen: Sicherungen schön eingerückt (kaputtes JSON aus einer fremden Datei bleibt Text). */
  function preview(file: StoredFile): string {
    if (file.kind !== 'backup') return file.content.slice(0, 20_000);
    try {
      return JSON.stringify(JSON.parse(file.content), null, 2).slice(0, 20_000);
    } catch {
      return file.content.slice(0, 20_000);
    }
  }
  const when = (iso?: string) => (iso ? iso.replace('T', ' ').slice(0, 19) + ' UTC' : t('files.noTime'));
</script>

<table>
  <thead>
    <tr><th scope="col">{t('files.col.name')}</th><th scope="col">{t('files.col.from')}</th><th scope="col">{t('files.col.time')}</th><th scope="col">{t('files.col.size')}</th><th></th></tr>
  </thead>
  <tbody>
    {#each files as file (file.name)}
      <tr>
        <td><code>{file.name}</code></td>
        <td>{file.from ?? ''}</td>
        <td class:muted={!file.time}>{when(file.time)}</td>
        <td>{size(file.content.length)}</td>
        <td class="actions">
          <button type="button" class="link" aria-expanded={open === file.name} onclick={() => (open = open === file.name ? null : file.name)}>{t('files.show')}</button>
          <button type="button" class="link" onclick={() => downloadText(file.name.includes('.') ? file.name : `${file.name}.txt`, file.content, kind === 'backup' ? 'application/json' : 'text/plain')}>{t('files.download')}</button>
          <button type="button" class="link" disabled={locked} onclick={() => remove(file.name)}>{t('files.remove')}</button>
        </td>
      </tr>
      {#if open === file.name}
        <tr><td colspan="5"><pre>{preview(file)}</pre></td></tr>
      {/if}
    {:else}
      <tr><td colspan="5" class="muted">{t(kind === 'backup' ? 'files.noBackups' : 'files.none')}</td></tr>
    {/each}
  </tbody>
</table>

<style>
  table {
    border-collapse: collapse;
    font-size: 0.85rem;
    margin-top: 6px;
  }
  th,
  td {
    padding: 3px 8px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  .actions {
    white-space: nowrap;
  }
  pre {
    max-height: 16rem;
    overflow: auto;
    margin: 0;
    font-size: 0.78rem;
  }
  .muted {
    color: var(--muted);
  }
</style>
