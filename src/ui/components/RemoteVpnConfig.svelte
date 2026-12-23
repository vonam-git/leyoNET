<script lang="ts">
  import { untrack } from 'svelte';
  import type { Device, VpnUser } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * Remote-Access-VPN-Gateway eines Routers: Einzelne Geräte wählen sich über das
   * Internet ein (IKEv2/EAP). Der Gateway prüft Benutzer und Passwort, weist aus
   * dem Adressbereich eine Adresse zu und lässt den Client das geschützte Netz erreichen.
   */
  let { device }: { device: Device } = $props();

  const server = $derived(device.vpnServer);
  const live = $derived((simStore.tick, editor.acting ? (simStore.sim?.getDeviceState(device.id) as { raServer?: { clients: { user: string; address: string; peer: string }[] } }).raServer : undefined));

  let draft = $state(untrack(() => ({ name: server?.name ?? '', pool: server?.pool ?? '', network: server?.network ?? '' })));
  let users = $state<VpnUser[]>(untrack(() => (server?.users ? server.users.map((u) => ({ ...u })) : [])));
  let newUser = $state({ user: '', pass: '' });
  let error = $state<string | null>(null);

  function apply(nextUsers: VpnUser[]) {
    const failure = editor.setVpnServer(device.id, { name: draft.name.trim() || t('ravpn.server.defaultName'), pool: draft.pool, network: draft.network, users: nextUsers });
    error = failure ? t(`error.${failure.code}`, failure.params) : null;
    return !failure;
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    apply(users);
  }

  function addUser() {
    if (!newUser.user.trim()) return;
    const next = [...users, { user: newUser.user.trim(), pass: newUser.pass }];
    if (apply(next)) {
      users = next;
      newUser = { user: '', pass: '' };
    }
  }

  function removeUser(i: number) {
    const next = users.filter((_, n) => n !== i);
    if (apply(next)) users = next;
  }

  function clear() {
    editor.setVpnServer(device.id, null);
    draft = { name: '', pool: '', network: '' };
    users = [];
    error = null;
  }
</script>

<section class="ravpn-server" data-help="ravpn">
  <h3>{t('ravpn.server.title')}</h3>
  <p class="muted">{t('ravpn.server.intro')}</p>

  {#if editor.editable}
    <form onsubmit={save}>
      <div class="grid">
        <label>{t('ravpn.server.name')}<input bind:value={draft.name} maxlength="40" /></label>
        <label>{t('ravpn.server.pool')}<input class="mono" bind:value={draft.pool} placeholder="10.8.0.0/24" spellcheck="false" /></label>
        <label>{t('ravpn.server.network')}<input class="mono" bind:value={draft.network} placeholder="192.168.1.0/24" spellcheck="false" /></label>
      </div>

      <h4>{t('ravpn.server.users')}</h4>
      {#if users.length === 0}<p class="muted">{t('ravpn.server.noUsers')}</p>{/if}
      <ul class="users">
        {#each users as u, i (i)}
          <li><span class="mono">{u.user}</span><span class="dots">{'•'.repeat(Math.min(u.pass.length, 8))}</span><button type="button" class="remove" onclick={() => removeUser(i)} aria-label={t('ravpn.server.removeUser')}>✕</button></li>
        {/each}
      </ul>
      <div class="adduser">
        <input bind:value={newUser.user} placeholder={t('ravpn.server.user')} maxlength="32" spellcheck="false" />
        <input type="password" bind:value={newUser.pass} placeholder={t('ravpn.server.pass')} maxlength="64" />
        <button type="button" onclick={addUser}>{t('ravpn.server.addUser')}</button>
      </div>

      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="actions">
        <button type="submit" class="primary">{t('ravpn.server.save')}</button>
        {#if server}<button type="button" onclick={clear}>{t('ravpn.server.remove')}</button>{/if}
      </div>
    </form>
  {:else if !server}
    <p class="muted">{t('ravpn.server.none')}</p>
  {/if}

  {#if server && live && live.clients.length > 0}
    <h4>{t('ravpn.server.connected')}</h4>
    <table class="clients">
      <thead><tr><th>{t('ravpn.server.user')}</th><th>{t('ravpn.address')}</th><th>{t('ravpn.server.peer')}</th></tr></thead>
      <tbody>
        {#each live.clients as c (c.peer)}<tr><td>{c.user}</td><td class="mono">{c.address}</td><td class="mono">{c.peer}</td></tr>{/each}
      </tbody>
    </table>
  {/if}
</section>

<style>
  .ravpn-server {
    margin-top: 1rem;
    border-top: 1px solid var(--border);
    padding-top: 0.75rem;
  }
  .ravpn-server h3 {
    margin: 0 0 0.25rem;
  }
  h4 {
    margin: 0.75rem 0 0.25rem;
  }
  .muted {
    color: var(--muted);
    font-size: 0.85rem;
    margin: 0 0 0.5rem;
  }
  .grid {
    display: grid;
    gap: 0.5rem;
  }
  label {
    display: grid;
    gap: 0.2rem;
    font-size: 0.85rem;
  }
  input {
    padding: 0.3rem 0.4rem;
  }
  .mono {
    font-family: var(--mono, monospace);
  }
  .users {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.25rem;
  }
  .users li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .dots {
    color: var(--muted);
    flex: 1;
  }
  .adduser {
    display: flex;
    gap: 0.4rem;
    margin-top: 0.4rem;
  }
  .adduser input {
    flex: 1;
    min-width: 0;
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.75rem;
  }
  .remove {
    border: none;
    background: none;
    cursor: pointer;
    color: var(--danger, #c33);
  }
  .error {
    color: var(--danger, #c33);
    font-size: 0.85rem;
    margin: 0.5rem 0 0;
  }
  .clients {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.85rem;
  }
  .clients th,
  .clients td {
    text-align: left;
    padding: 0.2rem 0.4rem;
    border-bottom: 1px solid var(--border);
  }
</style>
