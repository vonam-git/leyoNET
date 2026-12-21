<script lang="ts">
  import { setHostService, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /** Flussanalyse-Dienst (Collector): nimmt Flussdaten (NetFlow v9 / IPFIX) von Geräten entgegen. */
  let { device }: { device: Device } = $props();

  function toggle(on: boolean) {
    const result = setHostService(editor.topology, device.id, 'flowCollector', on);
    if (result.ok) editor.applyConfig(result.value);
  }
</script>

<label class="service">
  <input type="checkbox" checked={!!device.flowCollector} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('flow.enable')}</b><small>{t('flow.hint')}</small></span>
</label>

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
</style>
