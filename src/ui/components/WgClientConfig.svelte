<script lang="ts">
  import { untrack } from 'svelte';
  import { wgPublicKey, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * WireGuard-Client eines Endgeräts: wählt sich per öffentlichem Schlüssel beim Gateway ein.
   * Der eigene öffentliche Schlüssel (aus dem privaten abgeleitet) wird angezeigt, damit man ihn
   * am Gateway als erlaubten Peer einträgt.
   */
  let { device }: { device: Device } = $props();

  const client = $derived(device.wgClient);
  const live = $derived((simStore.tick, editor.acting ? simStore.sim?.getDeviceState(device.id).wgClient : undefined));

  let draft = $state(untrack(() => ({ name: client?.name ?? '', gateway: client?.gateway ?? '', privateKey: client?.privateKey ?? '', peerKey: client?.peerKey ?? '', address: client?.address ?? '', allowed: client?.allowed ?? '' })));
  let error = $state<string | null>(null);

  const ownPublicKey = $derived(draft.privateKey.trim() ? wgPublicKey(draft.privateKey) : '');

  function generate() {
    draft.privateKey = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    const failure = editor.setWireguardClient(device.id, { ...draft, name: draft.name.trim() || t('wg.client.defaultName') });
    error = failure ? t(`error.${failure.code}`, failure.params) : null;
  }

  function clear() {
    editor.setWireguardClient(device.id, null);
    draft = { name: '', gateway: '', privateKey: '', peerKey: '', address: '', allowed: '' };
    error = null;
  }
</script>

<section class="wg" data-help="wireguard">
  <h3>{t('wg.client.title')}</h3>
  <p class="muted">{t('wg.client.intro')}</p>

  {#if client && live}
    <article class="status-card {live.status}">
      <span class="status" role="status">{t(`wg.status.${live.status}`)}{live.error ? ` – ${t(`wg.error.${live.error}`)}` : ''}</span>
      {#if live.status === 'up'}
        <dl>
          <dt>{t('wg.address')}</dt><dd class="mono">{live.address}</dd>
          <dt>{t('wg.allowed')}</dt><dd class="mono">{live.allowed}</dd>
          <dt>{t('wg.counters')}</dt><dd>{t('wg.countersValue', { sent: live.sent, received: live.received })}</dd>
        </dl>
      {/if}
    </article>
  {/if}

  {#if editor.editable}
    <form onsubmit={save}>
      <div class="grid">
        <label>{t('wg.client.name')}<input bind:value={draft.name} maxlength="40" /></label>
        <label>{t('wg.client.gateway')}<input class="mono" bind:value={draft.gateway} placeholder="203.0.113.1" spellcheck="false" /></label>
        <label>{t('wg.client.privateKey')}<span class="withbtn"><input class="mono" bind:value={draft.privateKey} maxlength="64" spellcheck="false" /><button type="button" onclick={generate}>{t('wg.generate')}</button></span></label>
        <label>{t('wg.client.peerKey')}<input class="mono" bind:value={draft.peerKey} maxlength="64" spellcheck="false" /></label>
        <label>{t('wg.client.address')}<input class="mono" bind:value={draft.address} placeholder="10.8.0.2" spellcheck="false" /></label>
        <label>{t('wg.client.allowed')}<input class="mono" bind:value={draft.allowed} placeholder="192.168.1.0/24" spellcheck="false" /></label>
      </div>
      {#if ownPublicKey}<p class="pubkey">{t('wg.ownPublicKey')}: <span class="mono">{ownPublicKey}</span></p>{/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="actions">
        <button type="submit" class="primary">{t('wg.client.save')}</button>
        {#if client}<button type="button" onclick={clear}>{t('wg.client.remove')}</button>{/if}
      </div>
    </form>
  {:else if !client}
    <p class="muted">{t('wg.client.none')}</p>
  {/if}
</section>

<style>
  .wg {
    margin-top: 1rem;
    border-top: 1px solid var(--border);
    padding-top: 0.75rem;
  }
  .wg h3 {
    margin: 0 0 0.25rem;
  }
  .muted {
    color: var(--muted);
    font-size: 0.85rem;
    margin: 0 0 0.75rem;
  }
  .status-card {
    border: 1px solid var(--border);
    border-left: 3px solid var(--muted);
    border-radius: 6px;
    padding: 0.5rem 0.75rem;
    margin-bottom: 0.75rem;
  }
  .status-card.up {
    border-left-color: var(--ok, #3a9);
  }
  .status-card.failed {
    border-left-color: var(--danger, #c33);
  }
  .status-card.connecting {
    border-left-color: var(--warn, #e9a);
  }
  .status {
    font-weight: 600;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.15rem 0.75rem;
    margin: 0.5rem 0 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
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
  .actions {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.75rem;
  }
  .error {
    color: var(--danger, #c33);
    font-size: 0.85rem;
    margin: 0.5rem 0 0;
  }
</style>
