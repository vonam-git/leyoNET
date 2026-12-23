<script lang="ts">
  import { untrack } from 'svelte';
  import { DraftSync } from '../draftSync';
  import { CHANNELS, getDevice, meshNodeOf, type Device, type WlanBand, type WlanSecurity } from '../../core';
  import { simStore } from '../state/sim.svelte';
  import { t } from '../../i18n';
  import { autosave } from '../autosave';
  import { editor } from '../state/editor.svelte';
  import { ui } from '../state/ui.svelte';

  /**
   * Access Point: Funknetz (SSID, WPA2-Passwort, Band, Kanal) und Mesh-Betrieb; oder verwaltet
   * von einem WLAN-Controller (CAPWAP): dann kommen die SSIDs vom Controller.
   */
  let { device }: { device: Device } = $props();

  let draft = $state({ enabled: false, ssid: '', password: '', security: 'open' as WlanSecurity, radius: '', guest: false, band: '5' as WlanBand, channel: 36, mesh: false, managed: false, controller: '', ip: '', mask: '', gateway: '' });
  let error = $state<{ field?: string; text: string } | null>(null);

  const sync = new DraftSync<typeof draft>();
  $effect(() => {
    const w = device.wlan;
    const next: typeof draft = {
      enabled: !!w,
      ssid: w?.ssid ?? '',
      password: w?.password ?? '',
      security: w ? (w.security ?? (w.password ? 'wpa2' : 'open')) : 'open',
      radius: w?.radius ?? '',
      guest: !!w?.guest,
      band: w?.band ?? '5',
      channel: w?.channel ?? 36,
      mesh: !!w?.mesh,
      managed: w?.mode === 'managed',
      controller: w?.controller ?? '',
      ip: w?.ip ?? '',
      mask: w?.mask ?? '',
      gateway: w?.gateway ?? '',
    };
    const id = device.id;
    untrack(() => {
      const r = sync.sync(id, draft, next);
      draft = { ...r.draft };
      if (r.changed) error = null;
    });
  });

  const showModes = $derived(ui.has('device.wlc') || draft.managed);
  const personal = $derived(draft.security === 'wpa2' || draft.security === 'wpa3');
  const enterprise = $derived(draft.security === 'wpa2-enterprise' || draft.security === 'wpa3-enterprise');
  const SECURITY_MODES: WlanSecurity[] = ['open', 'wpa2', 'wpa3', 'wpa2-enterprise', 'wpa3-enterprise'];
  const capwap = $derived((simStore.tick, editor.acting && draft.managed ? simStore.sim?.getDeviceState(device.id).capwap : undefined));
  // Mesh-Übersicht: Rolle dieses AP (Wurzel/Sprünge zur Wurzel) und Backhaul-Nachbarn.
  const meshNode = $derived(draft.mesh ? meshNodeOf(editor.topology, device.id) : null);
  const nameOf = (id: string) => editor.topology.devices.find((d) => d.id === id)?.name ?? id;

  function report(failure: { field?: string; code: string; params?: Record<string, unknown> } | null, quiet: boolean): boolean {
    if (failure) {
      if (!quiet) error = { field: failure.field, text: t(`error.${failure.code}`, failure.params as never) };
      return false;
    }
    error = null;
    return true;
  }

  function saveManaged(quiet: boolean): boolean {
    const ok = report(editor.setApMode(device.id, { mode: 'managed', controller: draft.controller, ip: draft.ip, mask: draft.mask, gateway: draft.gateway }), quiet);
    if (!ok) return false;
    const w = getDevice(editor.topology, device.id)?.wlan;
    if (w && (w.band !== draft.band || w.channel !== draft.channel)) return report(editor.setWlan(device.id, { ...w, band: draft.band, channel: draft.channel }), quiet);
    return true;
  }

  function save(quiet = false): boolean {
    if (draft.managed) return saveManaged(quiet);
    if (device.wlan?.mode === 'managed' && !report(editor.setApMode(device.id, { mode: 'standalone' }), quiet)) return false;
    const isEnt = draft.security === 'wpa2-enterprise' || draft.security === 'wpa3-enterprise';
    const isPers = draft.security === 'wpa2' || draft.security === 'wpa3';
    const failure = editor.setWlan(
      device.id,
      draft.enabled
        ? {
            ssid: draft.ssid,
            security: draft.security,
            password: isPers ? draft.password || undefined : undefined,
            radius: isEnt ? draft.radius.trim() || undefined : undefined,
            guest: draft.guest || undefined,
            band: draft.band,
            channel: draft.channel,
            mesh: draft.mesh,
          }
        : null,
    );
    if (failure) {
      if (!quiet) error = { field: failure.field, text: t(`error.${failure.code}`, failure.params) };
      return false;
    }
    error = null;
    return true;
  }

  function setBand(band: WlanBand) {
    draft.band = band;
    if (!CHANNELS[band].includes(draft.channel)) draft.channel = CHANNELS[band][0]!;
  }
</script>

<h3>{t('wlan.title')}</h3>
<form use:autosave={save} onsubmit={(e) => (e.preventDefault(), save(false))}>
  {#if showModes}
    <div class="row">
      <span>{t('wlan.mode')}</span>
      <div class="seg" role="radiogroup" aria-label={t('wlan.mode')}>
        <button type="button" role="radio" aria-checked={!draft.managed} onclick={() => ((draft.managed = false), save(false))}>{t('wlan.mode.standalone')}</button>
        <button type="button" role="radio" aria-checked={draft.managed} onclick={() => ((draft.managed = true), save(false))}>{t('wlan.mode.managed')}</button>
      </div>
    </div>
  {/if}
  {#if draft.managed}
    <label class="row">
      <span>{t('wlan.controller')}</span>
      <input bind:value={draft.controller} placeholder={t('wlan.controller.auto')} autocomplete="off" spellcheck="false" aria-invalid={error?.field === 'controller'} />
    </label>
    <label class="row">
      <span>{t('wlan.apIp')}</span>
      <input bind:value={draft.ip} placeholder="DHCP" autocomplete="off" spellcheck="false" aria-invalid={error?.field === 'ip'} />
    </label>
    {#if draft.ip.trim()}
      <label class="row">
        <span>{t('config.mask')}</span>
        <input bind:value={draft.mask} placeholder="255.255.255.0" autocomplete="off" spellcheck="false" aria-invalid={error?.field === 'mask'} />
      </label>
      <label class="row">
        <span>{t('config.gateway')}</span>
        <input bind:value={draft.gateway} autocomplete="off" spellcheck="false" aria-invalid={error?.field === 'gateway'} />
      </label>
    {/if}
  {:else}
  <label class="toggle">
    <input type="checkbox" bind:checked={draft.enabled} />
    {t('wlan.enable')}
  </label>
  {/if}
  {#if draft.enabled && !draft.managed}
    <label class="row">
      <span>{t('wlan.ssid')}</span>
      <input bind:value={draft.ssid} maxlength="32" placeholder="Schulnetz" aria-invalid={error?.field === 'ssid'} />
    </label>
    <label class="row">
      <span>{t('wlan.security')}</span>
      <select bind:value={draft.security}>
        {#each SECURITY_MODES as mode (mode)}<option value={mode}>{t(`wlan.security.${mode}`)}</option>{/each}
      </select>
    </label>
    {#if personal}
      <label class="row">
        <span>{t('wlan.password')}</span>
        <input bind:value={draft.password} maxlength="63" aria-invalid={error?.field === 'password'} />
      </label>
    {/if}
    {#if enterprise}
      <label class="row">
        <span>{t('wlan.radius')}</span>
        <input bind:value={draft.radius} placeholder="192.168.1.10" autocomplete="off" spellcheck="false" aria-invalid={error?.field === 'radius'} />
      </label>
    {/if}
    <label class="toggle">
      <input type="checkbox" bind:checked={draft.guest} />
      {t('wlan.guest')}
    </label>
    <div class="row">
      <span>{t('wlan.band')}</span>
      <div class="seg" role="radiogroup" aria-label={t('wlan.band')}>
        <button type="button" role="radio" aria-checked={draft.band === '2.4'} onclick={() => setBand('2.4')}>2,4 GHz</button>
        <button type="button" role="radio" aria-checked={draft.band === '5'} onclick={() => setBand('5')}>5 GHz</button>
      </div>
    </div>
    <label class="row">
      <span>{t('wlan.channel')}</span>
      <select bind:value={draft.channel}>
        {#each CHANNELS[draft.band] as c (c)}
          <option value={c}>{c}</option>
        {/each}
      </select>
    </label>
    {#if ui.has('net.wlanMesh') || draft.mesh}
      <label class="toggle">
        <input type="checkbox" bind:checked={draft.mesh} />
        {t('wlan.mesh')}
      </label>
    {/if}
    <p class="muted">{t(draft.mesh ? 'wlan.meshHint' : 'wlan.hint')}</p>
  {/if}
  {#if draft.managed}
    <div class="row">
      <span>{t('wlan.band')}</span>
      <div class="seg" role="radiogroup" aria-label={t('wlan.band')}>
        <button type="button" role="radio" aria-checked={draft.band === '2.4'} onclick={() => (setBand('2.4'), save(false))}>2,4 GHz</button>
        <button type="button" role="radio" aria-checked={draft.band === '5'} onclick={() => (setBand('5'), save(false))}>5 GHz</button>
      </div>
    </div>
    <label class="row">
      <span>{t('wlan.channel')}</span>
      <select bind:value={draft.channel}>
        {#each CHANNELS[draft.band] as c (c)}
          <option value={c}>{c}</option>
        {/each}
      </select>
    </label>
    <p class="muted">{t('wlan.managedHint')}</p>
    {#if capwap}
      <p class="status">
        {t(`wlan.capwap.${capwap.phase}`)}{capwap.controller ? ` · ${capwap.acName ?? ''} ${capwap.controller}` : ''}{capwap.wlans.length ? ` · ${capwap.wlans.map((w) => `${w.ssid} (VLAN ${w.vlan})`).join(', ')}` : ''}
      </p>
    {/if}
  {/if}
  {#if error}<p class="error" role="alert">{error.text}</p>{/if}
</form>

{#if meshNode}
  <section class="mesh">
    <h4>{t('wlan.mesh.overview')}</h4>
    {#if meshNode.hops === null}
      <p class="muted">{t('wlan.mesh.noPath')}</p>
    {:else if meshNode.root}
      <p class="status">{t('wlan.mesh.root')}</p>
    {:else}
      <p class="status">{t('wlan.mesh.hops', { hops: meshNode.hops, uplink: meshNode.uplink ? nameOf(meshNode.uplink) : '' })}</p>
    {/if}
    {#if meshNode.peers.length}
      <p class="muted">{t('wlan.mesh.peers', { peers: meshNode.peers.map(nameOf).join(', ') })}</p>
    {/if}
  </section>
{/if}

<style>
  h3 {
    margin: 16px 0 6px;
    font-size: 0.85rem;
  }
  form {
    display: grid;
    gap: 6px;
    font-size: 0.85rem;
  }
  .toggle {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .row {
    display: grid;
    grid-template-columns: 6.5rem minmax(0, 1fr);
    align-items: center;
    gap: 6px;
  }
  input:not([type='checkbox']),
  select {
    font: inherit;
    padding: 4px 6px;
    min-width: 0;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  .seg {
    display: flex;
  }
  .seg button {
    flex: 1;
    font-size: 0.8rem;
    padding: 3px 6px;
    border-radius: 0;
  }
  .seg button:first-child {
    border-radius: 6px 0 0 6px;
  }
  .seg button:last-child {
    border-radius: 0 6px 6px 0;
  }
  .seg button[aria-checked='true'] {
    background: var(--selected-soft);
    border-color: var(--accent);
  }
  .muted {
    color: var(--muted);
    font-size: 0.75rem;
    margin: 0;
  }
  .status {
    font-size: 0.75rem;
    margin: 0;
  }
  .error {
    color: var(--danger);
    font-size: 0.75rem;
    margin: 0;
  }
</style>
