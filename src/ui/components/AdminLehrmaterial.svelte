<script lang="ts">
  import { locale, t } from '../../i18n';
  import Icon from './Icon.svelte';

  /**
   * Admin-Konsole, Bereich «Lehrmaterial»: Zugangscode für die geschützte Seite
   * leyonet.ch/lehrmaterial.html mit den Schulungsvideos für Lehrpersonen. Alle Zugänge sehen den
   * Code; nur der Hauptadmin erneuert ihn und lädt Videos, Untertitel und den Katalog hoch
   * (server/lehrmaterial.cjs). Hochgeladen wird in Teilen, damit jede Anfrage klein bleibt.
   */
  let {
    call,
    notify,
    version = 0,
  }: {
    call: <T>(method: string, path: string, body?: unknown) => Promise<T>;
    notify: (kind: 'ok' | 'error', text: string) => void;
    version?: number;
  } = $props();

  interface Info {
    code: string;
    changed: number;
    canManage: boolean;
    videos: number;
    files?: { name: string; size: number }[];
    totalMb?: number;
    maxMb?: number;
  }

  const CHUNK = 512 * 1024;
  const NAME = /^(?:[a-z0-9][a-z0-9-]{0,58}\.(?:mp4|webm|vtt|webp|jpg|png|pdf)|katalog\.json)$/;
  let info = $state<Info | null>(null);
  let failed = $state(false);
  let progress = $state<{ name: string; done: number; size: number } | null>(null);

  async function load() {
    try {
      info = await call<Info>('GET', 'lehrmaterial');
      failed = false;
    } catch {
      failed = true;
    }
  }
  $effect(() => {
    void version;
    void load();
  });

  const lang = $derived(locale() === 'en' ? 'en' : 'de');
  const pageUrl = $derived(lang === 'en' ? 'https://leyonet.ch/en/lehrmaterial.html' : 'https://leyonet.ch/lehrmaterial.html');
  const mb = (n: number) => (n / 1048576).toLocaleString(lang === 'en' ? 'en-GB' : 'de-CH', { maximumFractionDigits: 1 });
  const size = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${mb(n)} MB`);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify('ok', t('admin.lm.copied'));
    } catch {
      notify('error', t('admin.lm.copyFailed'));
    }
  }

  async function renew() {
    if (!confirm(t('admin.lm.renewConfirm'))) return;
    try {
      const r = await call<{ code: string; changed: number }>('POST', 'lehrmaterial/code');
      if (info) info = { ...info, ...r };
      notify('ok', t('admin.lm.renewed'));
    } catch {
      notify('error', t('admin.lm.failed'));
    }
  }

  /** Datei als base64 in Teilen hochladen; der Server prüft Reihenfolge, Namen und Grösse. */
  async function upload(file: File) {
    const name = file.name.toLowerCase();
    if (!NAME.test(name)) {
      notify('error', t('admin.lm.badName', { name: file.name }));
      return;
    }
    progress = { name, done: 0, size: file.size };
    try {
      for (let offset = 0; offset < file.size || offset === 0; offset += CHUNK) {
        const bytes = new Uint8Array(await file.slice(offset, offset + CHUNK).arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        await call('POST', `lehrmaterial/dateien/${encodeURIComponent(name)}`, { offset, daten: btoa(bin), ende: offset + CHUNK >= file.size });
        progress = { name, done: Math.min(file.size, offset + CHUNK), size: file.size };
        if (file.size === 0) break;
      }
      notify('ok', t('admin.lm.uploaded', { name }));
    } catch {
      notify('error', t('admin.lm.uploadFailed', { name }));
    } finally {
      progress = null;
      await load();
    }
  }
  async function pick(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const list = [...(input.files ?? [])];
    input.value = '';
    for (const f of list) await upload(f);
  }
  async function remove(name: string) {
    if (!confirm(t('admin.lm.removeConfirm', { name }))) return;
    try {
      await call('DELETE', `lehrmaterial/dateien/${encodeURIComponent(name)}`);
      await load();
    } catch {
      notify('error', t('admin.lm.failed'));
    }
  }
</script>

{#if failed && !info}
  <p class="muted">{t('admin.lm.failed')}</p>
{:else if info}
  <section class="card access">
    <div class="code-box">
      <span class="muted small">{t('admin.lm.code')}</span>
      <code class="code">{info.code}</code>
      <span class="muted small">{t('admin.lm.changed', { date: new Date(info.changed).toLocaleDateString(lang === 'en' ? 'en-GB' : 'de-CH') })} · {t('admin.lm.videos', { n: info.videos })}</span>
    </div>
    <div class="actions">
      <button onclick={() => void copy(info!.code)}><Icon name="copy" size={16} /> {t('admin.lm.copyCode')}</button>
      <button onclick={() => void copy(`${t('admin.lm.shareText', { url: pageUrl, code: info!.code })}`)}><Icon name="message" size={16} /> {t('admin.lm.copyInvite')}</button>
      <button onclick={() => window.open(pageUrl, '_blank', 'noopener,noreferrer')}><Icon name="external" size={16} /> {t('admin.lm.open')}</button>
      {#if info.canManage}<button onclick={renew}><Icon name="refresh" size={16} /> {t('admin.lm.renew')}</button>{/if}
    </div>
    <p class="muted small">{t('admin.lm.hint')}</p>
  </section>

  {#if info.canManage && info.files}
    <section class="card">
      <h3>{t('admin.lm.files')}</h3>
      <p class="muted small">{t('admin.lm.filesHint', { used: String(info.totalMb ?? 0), max: String(info.maxMb ?? 0) })}</p>
      <label class="upload" class:busy={!!progress}>
        <Icon name="upload" size={16} /> {t('admin.lm.upload')}
        <input type="file" multiple accept=".mp4,.webm,.vtt,.webp,.jpg,.png,.pdf,.json" onchange={pick} disabled={!!progress} />
      </label>
      {#if progress}
        <p class="small">{progress.name}: {mb(progress.done)} / {mb(progress.size)} MB <progress max={progress.size || 1} value={progress.done}></progress></p>
      {/if}
      {#if info.files.length}
        <table>
          <tbody>
            {#each info.files as f (f.name)}
              <tr>
                <td><code>{f.name}</code></td>
                <td class="r">{size(f.size)}</td>
                <td class="r"><button class="icon" aria-label={t('admin.lm.remove', { name: f.name })} title={t('admin.lm.remove', { name: f.name })} onclick={() => void remove(f.name)}><Icon name="trash" size={16} /></button></td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="muted">{t('admin.lm.empty')}</p>
      {/if}
    </section>
  {/if}
  <p class="muted small privacy"><Icon name="shield" size={14} /> {t('admin.lm.privacy')}</p>
{/if}

<style>
  .access {
    display: grid;
    gap: 12px;
  }
  .code-box {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .code {
    font: 700 1.6rem var(--mono, monospace);
    letter-spacing: 0.08em;
    user-select: all;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .upload {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    padding: 6px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    font-weight: 600;
  }
  .upload:hover {
    border-color: var(--accent);
  }
  .upload:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .upload.busy {
    opacity: 0.6;
    cursor: wait;
  }
  .upload input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 10px;
  }
  td {
    padding: 4px 6px;
    border-top: 1px solid var(--border);
  }
  .r {
    text-align: right;
  }
  .privacy {
    display: flex;
    gap: 6px;
    align-items: center;
  }
</style>
