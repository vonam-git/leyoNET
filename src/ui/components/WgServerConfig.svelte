<script lang="ts">
  import { untrack } from 'svelte';
  import { wgPublicKey, type Device, type WgPeer } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * WireGuard-Gateway eines Routers: Clients wählen sich per öffentlichem Schlüssel ein. Der eigene
   * öffentliche Schlüssel (aus dem privaten abgeleitet) wird angezeigt; jeder erlaubte Client steht
   * mit seinem öffentlichen Schlüssel und seiner Tunneladresse in der Peer-Liste.
   */
  let { device }: { device: Device } = $props();

  const server = $derived(device.wgServer);
  const live = $derived((simStore.tick, editor.acting ? (simStore.sim?.getDeviceState(device.id) as { wgServer?: { peers: { publicKey: string; address: string; endpoint: string }[] } }).wgServer : undefined));

  let draft = $state(untrack(() => ({ name: server?.name ?? '', privateKey: server?.privateKey ?? '', network: server?.network ?? '' })));
  let peers = $state<WgPeer[]>(untrack(() => (server?.peers ? server.peers.map((p) => ({ ...p })) : [])));
  let newPeer = $state({ publicKey: '', address: '' });
  let error = $state<string | null>(null);

  const ownPublicKey = $derived(draft.privateKey.trim() ? wgPublicKey(draft.privateKey) : '');

  function generate() {
    draft.privateKey = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  }

  function apply(nextPeers: WgPeer[]) {
    const failure = editor.setWireguardServer(device.id, { name: draft.name.trim() || t('wg.server.defaultName'), privateKey: draft.privateKey, network: draft.network, peers: nextPeers });
    error = failure ? t(`error.${failure.code}`, failure.params) : null;
    return !failure;
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    apply(peers);
  }

  function addPeer() {
    if (!newPeer.publicKey.trim()) return;
    const next = [...peers, { publicKey: newPeer.publicKey.trim(), address: newPeer.address.trim() }];
    if (apply(next)) {
      peers = next;
      newPeer = { publicKey: '', address: '' };
    }
  }

  function removePeer(i: number) {
    const next = peers.filter((_, n) => n !== i);
    if (apply(next)) peers = next;
  }

  function clear() {
    editor.setWireguardServer(device.id, null);
    draft = { name: '', privateKey: '', network: '' };
    peers = [];
    error = null;
  }
</script>

<section class="wg-server" data-help="wireguard">
  <h3>{t('wg.server.title')}</h3>
  <p class="muted">{t('wg.server.intro')}</p>

  {#if editor.editable}
    <form onsubmit={save}>
      <div class="grid">
        <label>{t('wg.server.name')}<input bind:value={draft.name} maxlength="40" /></label>
        <label>{t('wg.server.privateKey')}<span class="withbtn"><input class="mono" bind:value={draft.privateKey} maxlength="64" spellcheck="false" /><button type="button" onclick={generate}>{t('wg.generate')}</button></span></label>
        <label>{t('wg.server.network')}<input class="mono" bind:value={draft.network} placeholder="192.168.1.0/24" spellcheck="false" /></label>
      </div>
      {#if ownPublicKey}<p class="pubkey">{t('wg.ownPublicKey')}: <span class="mono">{ownPublicKey}</span></p>{/if}

      <h4>{t('wg.server.peers')}</h4>
      {#if peers.length === 0}<p class="muted">{t('wg.server.noPeers')}</p>{/if}
      <ul class="peers">
        {#each peers as p, i (i)}
          <li><span class="mono key">{p.publicKey}</span><span class="mono">{p.address}</span><button type="button" class="remove" onclick={() => removePeer(i)} aria-label={t('wg.server.removePeer')}>✕</button></li>
        {/each}
      </ul>
      <div class="addpeer">
        <input class="mono" bind:value={newPeer.publicKey} placeholder={t('wg.server.peerKey')} maxlength="64" spellcheck="false" />
        <input class="mono" bind:value={newPeer.address} placeholder={t('wg.server.peerAddress')} maxlength="20" spellcheck="false" />
        <button type="button" onclick={addPeer}>{t('wg.server.addPeer')}</button>
      </div>

      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="actions">
        <button type="submit" class="primary">{t('wg.server.save')}</button>
        {#if server}<button type="button" onclick={clear}>{t('wg.server.remove')}</button>{/if}
      </div>
    </form>
  {:else if !server}
    <p class="muted">{t('wg.server.none')}</p>
  {/if}

  {#if server && live && live.peers.length > 0}
    <h4>{t('wg.server.connected')}</h4>
    <table class="clients">
      <thead><tr><th>{t('wg.address')}</th><th>{t('wg.server.endpoint')}</th></tr></thead>
      <tbody>
        {#each live.peers as c (c.publicKey)}<tr><td class="mono">{c.address}</td><td class="mono">{c.endpoint}</td></tr>{/each}
      </tbody>
    </table>
  {/if}
</section>

<style>
  .wg-server {
    margin-top: 1rem;
    border-top: 1px solid var(--border);
    padding-top: 0.75rem;
  }
  .wg-server h3 {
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
  .withbtn {
    display: flex;
    gap: 0.4rem;
  }
  .withbtn input {
    flex: 1;
    min-width: 0;
  }
  .mono {
    font-family: var(--mono, monospace);
  }
  .pubkey {
    font-size: 0.8rem;
    color: var(--muted);
    margin: 0.5rem 0 0;
    word-break: break-all;
  }
  .peers {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.25rem;
  }
  .peers li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .peers .key {
    flex: 1;
    word-break: break-all;
    font-size: 0.75rem;
  }
  .addpeer {
    display: flex;
    gap: 0.4rem;
    margin-top: 0.4rem;
  }
  .addpeer input {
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
