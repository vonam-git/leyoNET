<script lang="ts">
  import { setRadiusServer, type Device, type RadiusUser } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /**
   * RADIUS-Server (RFC 2865): prüft die 802.1X-Anmeldungen der Switches. Gemeinsames Geheimnis mit
   * den Authenticators und eine Liste erlaubter Benutzer (EAP-Identität und Passwort, optional VLAN).
   */
  let { device }: { device: Device } = $props();
  const config = $derived(device.radiusServer);
  const users = $derived(config?.users ?? []);
  let error = $state<string | null>(null);

  function apply(secret: string, list: RadiusUser[]) {
    const result = setRadiusServer(editor.topology, device.id, { secret, users: list });
    error = result.ok ? null : t(`error.${result.error.code}`, result.error.params);
    if (result.ok) editor.applyConfig(result.value);
  }

  function toggle(on: boolean) {
    if (!on) {
      const result = setRadiusServer(editor.topology, device.id, null);
      if (result.ok) editor.applyConfig(result.value);
      return;
    }
    apply(config?.secret || 'radius123', users);
  }

  const setSecret = (value: string) => apply(value.trim() || 'radius123', users);
  const addUser = () => apply(config!.secret, [...users, { user: `benutzer${users.length + 1}`, pass: 'passwort' }]);
  const removeUser = (i: number) => apply(config!.secret, users.filter((_, n) => n !== i));
  function editUser(i: number, patch: Partial<RadiusUser>) {
    apply(config!.secret, users.map((u, n) => (n === i ? { ...u, ...patch } : u)));
  }
  function setVlan(i: number, value: string) {
    const vlan = value.trim() ? Number(value) : undefined;
    apply(config!.secret, users.map((u, n) => (n === i ? (vlan ? { ...u, vlan } : { user: u.user, pass: u.pass }) : u)));
  }
</script>

<label class="service">
  <input type="checkbox" checked={!!config} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('radius.enable')}</b><small>{t('radius.hint')}</small></span>
</label>
{#if config}
  <label class="field">
    <span>{t('radius.secret')}</span>
    <input type="text" value={config.secret} disabled={editor.viewOnly} onchange={(e) => setSecret(e.currentTarget.value)} />
  </label>
  <small class="muted">{t('radius.secretHint')}</small>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <h4>{t('radius.users')}</h4>
  <table>
    <thead>
      <tr><th>{t('radius.user')}</th><th>{t('radius.pass')}</th><th title={t('radius.vlanHint')}>{t('radius.vlan')}</th><th></th></tr>
    </thead>
    <tbody>
      {#each users as u, i (i)}
        <tr>
          <td><input type="text" value={u.user} disabled={editor.viewOnly} onchange={(e) => editUser(i, { user: e.currentTarget.value.trim() })} /></td>
          <td><input type="text" value={u.pass} disabled={editor.viewOnly} onchange={(e) => editUser(i, { pass: e.currentTarget.value })} /></td>
          <td><input type="number" min="1" max="4094" placeholder="–" value={u.vlan ?? ''} disabled={editor.viewOnly} onchange={(e) => setVlan(i, e.currentTarget.value)} /></td>
          <td><button type="button" class="link" disabled={editor.viewOnly} onclick={() => removeUser(i)}>{t('radius.remove')}</button></td>
        </tr>
      {/each}
      {#if !users.length}<tr><td colspan="4" class="muted">{t('radius.noUsers')}</td></tr>{/if}
    </tbody>
  </table>
  <button type="button" disabled={editor.viewOnly} onclick={addUser}>{t('radius.add')}</button>
{/if}

<style>
  .service {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    margin-bottom: 10px;
  }
  .field {
    display: flex;
    gap: 8px;
    align-items: center;
    margin: 6px 0 2px;
  }
  .field input {
    flex: 1;
  }
  small {
    display: block;
    color: var(--muted);
  }
  h4 {
    margin: 12px 0 4px;
    font-size: 0.85rem;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin-bottom: 8px;
  }
  th,
  td {
    text-align: left;
    padding: 3px 6px;
    border-bottom: 1px solid var(--border);
  }
  td input[type='number'] {
    width: 4.5em;
  }
  td input[type='text'] {
    width: 100%;
  }
  .error {
    color: var(--danger);
  }
  .link {
    background: none;
    border: none;
    color: var(--danger);
    cursor: pointer;
    padding: 0;
  }
</style>
