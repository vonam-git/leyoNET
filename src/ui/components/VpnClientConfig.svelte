<script lang="ts">
  import { untrack } from 'svelte';
  import type { Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * Remote-Access-VPN-Client eines Endgeräts: wählt sich bei einem Gateway ein
   * (IKEv2/EAP). Nach dem Aufbau bekommt das Gerät eine Adresse im entfernten
   * Netz und erreicht dieses verschlüsselt durch den Tunnel.
   */
  let { device }: { device: Device } = $props();

  const client = $derived(device.vpnClient);
  const live = $derived((simStore.tick, editor.acting ? simStore.sim?.getDeviceState(device.id).raClient : undefined));

  let draft = $state(untrack(() => ({ name: client?.name ?? '', gateway: client?.gateway ?? '', user: client?.user ?? '', pass: client?.pass ?? '' })));
  let error = $state<string | null>(null);

  function save(event: SubmitEvent) {
    event.preventDefault();
    const failure = editor.setVpnClient(device.id, { ...draft, name: draft.name.trim() || t('ravpn.client.defaultName') });
    error = failure ? t(`error.${failure.code}`, failure.params) : null;
  }

  function clear() {
    editor.setVpnClient(device.id, null);
    draft = { name: '', gateway: '', user: '', pass: '' };
    error = null;
  }
</script>

<section class="ravpn" data-help="ravpn">
  <h3>{t('ravpn.client.title')}</h3>
  <p class="muted">{t('ravpn.client.intro')}</p>

  {#if client && live}
    <article class="status-card {live.status}">
      <span class="status" role="status">{t(`ravpn.status.${live.status}`)}{live.error ? ` – ${t(`ravpn.error.${live.error}`)}` : ''}</span>
      {#if live.status === 'up'}
        <dl>
          <dt>{t('ravpn.address')}</dt><dd class="mono">{live.address}</dd>
          <dt>{t('ravpn.network')}</dt><dd class="mono">{live.network}</dd>
          <dt>{t('ravpn.counters')}</dt><dd>{t('ravpn.countersValue', { sent: live.sent, received: live.received })}</dd>
        </dl>
      {/if}
    </article>
  {/if}

  {#if editor.editable}
    <form onsubmit={save}>
      <div class="grid">
        <label>{t('ravpn.client.name')}<input bind:value={draft.name} maxlength="40" /></label>
        <label>{t('ravpn.client.gateway')}<input class="mono" bind:value={draft.gateway} placeholder="203.0.113.1" spellcheck="false" /></label>
        <label>{t('ravpn.client.user')}<input bind:value={draft.user} maxlength="32" spellcheck="false" /></label>
        <label>{t('ravpn.client.pass')}<input type="password" bind:value={draft.pass} maxlength="64" /></label>
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <div class="actions">
        <button type="submit" class="primary">{t('ravpn.client.save')}</button>
        {#if client}<button type="button" onclick={clear}>{t('ravpn.client.remove')}</button>{/if}
      </div>
    </form>
  {:else if !client}
    <p class="muted">{t('ravpn.client.none')}</p>
  {/if}
</section>

<style>
  .ravpn h3 {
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
  .mono {
    font-family: var(--mono, monospace);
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
