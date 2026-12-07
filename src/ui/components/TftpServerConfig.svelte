<script lang="ts">
  import { setHostService, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import FileStore from './FileStore.svelte';

  /** TFTP-Server (RFC 1350, UDP 69): nimmt Konfigurationen von Routern und Switches an und gibt sie wieder heraus. */
  let { device }: { device: Device } = $props();

  function toggle(on: boolean) {
    const result = setHostService(editor.topology, device.id, 'tftpServer', on);
    if (result.ok) editor.applyConfig(result.value);
  }
</script>

<label class="service">
  <input type="checkbox" checked={!!device.tftpServer} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('tftp.enable')}</b><small>{t('tftp.hint')}</small></span>
</label>
{#if device.tftpServer || device.files?.some((f) => f.kind === 'config')}
  <h4>{t('tftp.files')}</h4>
  <FileStore {device} kind="config" />
  <small>{t('tftp.usage')}</small>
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
</style>
