<script lang="ts">
  import { setHostService, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /** Zeitserver (NTP, UDP 123): mit eigener Referenzuhr (Stratum 1) oder als Weitergabe eines anderen Zeitservers. */
  let { device }: { device: Device } = $props();

  const clock = $derived((simStore.tick, editor.acting && device.ntpServer ? simStore.sim?.getDeviceState(device.id).clock : undefined));

  function toggle(on: boolean) {
    const result = setHostService(editor.topology, device.id, 'ntpServer', on);
    if (result.ok) editor.applyConfig(result.value);
  }
</script>

<label class="service">
  <input type="checkbox" checked={!!device.ntpServer} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('ntpServer.enable')}</b><small>{t('ntpServer.hint')}</small></span>
</label>
{#if device.ntpServer}
  <p class="muted">{device.ntp ? t('ntpServer.upstream', { server: device.ntp }) : t('ntpServer.reference')}</p>
  {#if clock}<p>{t('ntpServer.live', { stratum: clock.stratum, served: clock.served ?? 0 })}</p>{/if}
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
  .muted {
    color: var(--muted);
  }
</style>
