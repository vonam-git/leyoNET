<script lang="ts">
  import { setDot1xSupplicant, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /** 802.1X-Supplicant am Endgerät: Anmeldedaten (EAP-Identität und Passwort) für die Portanmeldung. */
  let { device }: { device: Device } = $props();
  const sup = $derived(device.dot1x);

  function apply(user: string, pass: string) {
    const result = setDot1xSupplicant(editor.topology, device.id, { user, pass });
    if (result.ok) editor.applyConfig(result.value);
  }
  function toggle(on: boolean) {
    const result = setDot1xSupplicant(editor.topology, device.id, on ? { user: sup?.user || 'benutzer', pass: sup?.pass || 'passwort' } : null);
    if (result.ok) editor.applyConfig(result.value);
  }
</script>

<h3 data-help="dot1x">{t('dot1x.supplicantTitle')}</h3>
<label class="service">
  <input type="checkbox" checked={!!sup} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('dot1x.supplicantEnable')}</b><small>{t('dot1x.supplicantHint')}</small></span>
</label>
{#if sup}
  <label class="field"><span>{t('dot1x.user')}</span><input type="text" value={sup.user} disabled={editor.viewOnly} onchange={(e) => apply(e.currentTarget.value.trim(), sup.pass)} /></label>
  <label class="field"><span>{t('dot1x.pass')}</span><input type="text" value={sup.pass} disabled={editor.viewOnly} onchange={(e) => apply(sup.user, e.currentTarget.value)} /></label>
{/if}

<style>
  .service {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }
  .field {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-top: 6px;
  }
  .field input {
    flex: 1;
  }
  small {
    display: block;
    color: var(--muted);
  }
</style>
