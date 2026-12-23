<script lang="ts">
  import { setDirectoryServer, type Device, type DirectoryUser } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /**
   * Verzeichnisdienst (LDAP RFC 4511 + Kerberos-KDC RFC 4120): hält Benutzer und Gruppen zentral.
   * Realm, Hauptgeheimnis, Schalter für LDAP und Kerberos sowie die Benutzerliste (Name, Passwort, Gruppen).
   */
  let { device }: { device: Device } = $props();
  const config = $derived(device.directoryServer);
  const users = $derived(config?.users ?? []);
  let error = $state<string | null>(null);

  function apply(patch: { realm?: string; secret?: string; ldap?: boolean; kerberos?: boolean; users?: DirectoryUser[] }) {
    const base = config ?? { realm: 'EXAMPLE', secret: 'kdc-geheim', users: [] as DirectoryUser[] };
    const next = {
      realm: patch.realm ?? base.realm,
      secret: patch.secret ?? base.secret,
      users: patch.users ?? base.users,
      ...((patch.ldap ?? base.ldap) === false ? { ldap: false } : {}),
      ...((patch.kerberos ?? base.kerberos) === false ? { kerberos: false } : {}),
    };
    const result = setDirectoryServer(editor.topology, device.id, next);
    error = result.ok ? null : t(`error.${result.error.code}`, result.error.params);
    if (result.ok) editor.applyConfig(result.value);
  }

  function toggle(on: boolean) {
    if (!on) {
      const result = setDirectoryServer(editor.topology, device.id, null);
      if (result.ok) editor.applyConfig(result.value);
      return;
    }
    apply({ users: users.length ? users : [{ user: 'anna', pass: 'Passwort-2026', groups: ['lernende'] }] });
  }

  const addUser = () => apply({ users: [...users, { user: `benutzer${users.length + 1}`, pass: 'passwort', groups: [] }] });
  const removeUser = (i: number) => apply({ users: users.filter((_, n) => n !== i) });
  function editUser(i: number, patch: Partial<DirectoryUser>) {
    apply({ users: users.map((u, n) => (n === i ? { ...u, ...patch } : u)) });
  }
  const setGroups = (i: number, value: string) =>
    editUser(i, { groups: value.split(',').map((g) => g.trim()).filter(Boolean) });
</script>

<label class="service">
  <input type="checkbox" checked={!!config} disabled={editor.viewOnly} onchange={(e) => toggle(e.currentTarget.checked)} />
  <span><b>{t('directory.enable')}</b><small>{t('directory.hint')}</small></span>
</label>
{#if config}
  <label class="field">
    <span>{t('directory.realm')}</span>
    <input type="text" value={config.realm} disabled={editor.viewOnly} onchange={(e) => apply({ realm: e.currentTarget.value })} />
  </label>
  <small class="muted">{t('directory.realmHint')}</small>
  <label class="field">
    <span>{t('directory.secret')}</span>
    <input type="text" value={config.secret} disabled={editor.viewOnly} onchange={(e) => apply({ secret: e.currentTarget.value.trim() || 'kdc-geheim' })} />
  </label>
  <small class="muted">{t('directory.secretHint')}</small>
  <div class="protocols">
    <label><input type="checkbox" checked={config.ldap !== false} disabled={editor.viewOnly} onchange={(e) => apply({ ldap: e.currentTarget.checked })} /> {t('directory.ldap')}</label>
    <label><input type="checkbox" checked={config.kerberos !== false} disabled={editor.viewOnly} onchange={(e) => apply({ kerberos: e.currentTarget.checked })} /> {t('directory.kerberos')}</label>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <h4>{t('directory.users')}</h4>
  <table>
    <thead>
      <tr><th>{t('directory.user')}</th><th>{t('directory.pass')}</th><th title={t('directory.groupsHint')}>{t('directory.groups')}</th><th></th></tr>
    </thead>
    <tbody>
      {#each users as u, i (i)}
        <tr>
          <td><input type="text" value={u.user} disabled={editor.viewOnly} onchange={(e) => editUser(i, { user: e.currentTarget.value.trim() })} /></td>
          <td><input type="text" value={u.pass} disabled={editor.viewOnly} onchange={(e) => editUser(i, { pass: e.currentTarget.value })} /></td>
          <td><input type="text" placeholder="–" value={(u.groups ?? []).join(', ')} disabled={editor.viewOnly} onchange={(e) => setGroups(i, e.currentTarget.value)} /></td>
          <td><button type="button" class="link" disabled={editor.viewOnly} onclick={() => removeUser(i)}>{t('directory.remove')}</button></td>
        </tr>
      {/each}
      {#if !users.length}<tr><td colspan="4" class="muted">{t('directory.noUsers')}</td></tr>{/if}
    </tbody>
  </table>
  <button type="button" disabled={editor.viewOnly} onclick={addUser}>{t('directory.add')}</button>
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
  .protocols {
    display: flex;
    gap: 16px;
    margin: 8px 0 4px;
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
