<script lang="ts">
  import { setDirectoryClient, type Device, type DirectoryClientConfig } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /**
   * Zentrale Anmeldung am Endgerät: Adresse des Verzeichnisdienstes, Realm, angemeldeter Benutzer
   * und Verfahren (LDAP simple bind oder Kerberos). Beim Start meldet sich das Gerät zentral an.
   */
  let { device }: { device: Device } = $props();
  const cfg = $derived(device.directory);
  let error = $state<string | null>(null);

  function apply(patch: Partial<DirectoryClientConfig>) {
    const base: DirectoryClientConfig = cfg ?? { server: '', realm: 'EXAMPLE', user: 'anna', pass: 'Passwort-2026' };
    const result = setDirectoryClient(editor.topology, device.id, { ...base, ...patch });
    error = result.ok ? null : t(`error.${result.error.code}`, result.error.params);
    if (result.ok) editor.applyConfig(result.value);
  }
  function toggle(on: boolean) {
    const result = setDirectoryClient(editor.topology, device.id, on ? (cfg ?? { server: '', realm: 'EXAMPLE', user: 'anna', pass: 'Passwort-2026' }) : null);
    if (result.ok) editor.applyConfig(result.value);
    else error = t(`error.${result.error.code}`, result.error.params);
  }
</script>

<h3 data-help="directory">{t('directory.clientTitle')}</h3>
<label class="service">
  <input type="checkbox" checked={!!cfg} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('directory.clientEnable')}</b><small>{t('directory.clientHint')}</small></span>
</label>
{#if cfg}
  <label class="field"><span>{t('directory.server')}</span><input type="text" placeholder="192.0.2.10" value={cfg.server} disabled={editor.viewOnly} onchange={(e) => apply({ server: e.currentTarget.value.trim() })} /></label>
  <label class="field"><span>{t('directory.realm')}</span><input type="text" value={cfg.realm} disabled={editor.viewOnly} onchange={(e) => apply({ realm: e.currentTarget.value })} /></label>
  <label class="field"><span>{t('directory.method')}</span>
    <select value={cfg.method ?? 'ldap'} disabled={editor.viewOnly} onchange={(e) => apply({ method: e.currentTarget.value as 'ldap' | 'kerberos' })}>
      <option value="ldap">{t('directory.ldap')}</option>
      <option value="kerberos">{t('directory.kerberos')}</option>
    </select>
  </label>
  <label class="field"><span>{t('directory.user')}</span><input type="text" value={cfg.user} disabled={editor.viewOnly} onchange={(e) => apply({ user: e.currentTarget.value.trim() })} /></label>
  <label class="field"><span>{t('directory.pass')}</span><input type="text" value={cfg.pass} disabled={editor.viewOnly} onchange={(e) => apply({ pass: e.currentTarget.value })} /></label>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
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
  .field input,
  .field select {
    flex: 1;
  }
  small {
    display: block;
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
</style>
