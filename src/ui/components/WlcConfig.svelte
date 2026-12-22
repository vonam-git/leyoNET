<script lang="ts">
  import { untrack } from 'svelte';
  import { DEFAULT_AP_GROUP, MAX_WLAN_PROFILES, apGroupOf, controllerOf, isManagedAp, wlcReport, type Device, type WlanProfile, type WlanProfileBand, type WlanSecurity } from '../../core';
  import { t } from '../../i18n';
  import { autosave } from '../autosave';
  import { DraftSync } from '../draftSync';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * WLAN-Controller: WLANs (Profile mit SSID, Schlüssel, VLAN, Band), AP-Gruppen und
   * Zuordnung der Access Points, in der Simulation beigetretene APs und Clients.
   */
  let { device, section }: { device: Device; section: 'wlans' | 'aps' | 'clients' } = $props();

  const profiles = $derived(device.wlc?.profiles ?? []);
  const groups = $derived(device.wlc?.groups ?? []);
  const report = $derived((simStore.tick, editor.acting && simStore.sim ? wlcReport(editor.topology, simStore.sim, device.id) : null));
  /** Verwaltete Access Points, die diesen Controller verwenden (laut Netzplan). */
  const aps = $derived(editor.topology.devices.filter((d) => isManagedAp(d) && controllerOf(editor.topology, d)?.id === device.id));

  let error = $state<string | null>(null);
  const message = (failure: { code: string; params?: Record<string, unknown> } | null) => (failure ? t(`error.${failure.code}`, failure.params as never) : null);

  // --- WLANs --------------------------------------------------------------------
  let selected = $state<number | null>(null);
  const current = $derived(profiles.find((p) => p.id === selected) ?? null);
  type Draft = { name: string; ssid: string; security: WlanSecurity; password: string; radius: string; guest: boolean; vlan: string; band: WlanProfileBand; hidden: boolean };
  const empty: Draft = { name: '', ssid: '', security: 'open', password: '', radius: '', guest: false, vlan: '1', band: 'both', hidden: false };
  let draft = $state<Draft>({ ...empty });
  const sync = new DraftSync<Draft>();
  $effect(() => {
    const p = current;
    const next: Draft = p
      ? { name: p.name, ssid: p.ssid, security: p.security ?? (p.password ? 'wpa2' : 'open'), password: p.password ?? '', radius: p.radius ?? '', guest: !!p.guest, vlan: String(p.vlan), band: p.band, hidden: !!p.hidden }
      : { ...empty };
    const key = `${device.id}:${p?.id ?? 'new'}`;
    untrack(() => {
      const r = sync.sync(key, draft, next);
      draft = { ...r.draft };
      if (r.changed) error = null;
    });
  });

  const personal = $derived(draft.security === 'wpa2' || draft.security === 'wpa3');
  const enterprise = $derived(draft.security === 'wpa2-enterprise' || draft.security === 'wpa3-enterprise');
  const SECURITY_MODES: WlanSecurity[] = ['open', 'wpa2', 'wpa3', 'wpa2-enterprise', 'wpa3-enterprise'];

  function profileOf(id: number): WlanProfile {
    const p: WlanProfile = { id, name: draft.name.trim(), ssid: draft.ssid.trim(), vlan: Number(draft.vlan), band: draft.band };
    if (draft.security !== 'wpa2' && draft.security !== 'open') p.security = draft.security;
    if (personal && draft.password) p.password = draft.password;
    if (enterprise && draft.radius.trim()) p.radius = draft.radius.trim();
    if (draft.guest) p.guest = true;
    if (draft.hidden) p.hidden = true;
    return p;
  }

  function save(quiet = false): boolean {
    if (!current) return true;
    const failure = editor.setWlanProfile(device.id, profileOf(current.id));
    if (failure && !quiet) error = message(failure);
    if (!failure) error = null;
    return !failure;
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    const id = [...Array(MAX_WLAN_PROFILES).keys()].map((i) => i + 1).find((i) => !profiles.some((p) => p.id === i));
    if (id === undefined) return (error = t('error.tooMany', { max: MAX_WLAN_PROFILES }));
    const name = draft.name.trim() || `WLAN${id}`;
    const failure = editor.setWlanProfile(device.id, { ...profileOf(id), name });
    error = message(failure);
    if (!failure) selected = id;
  }

  function remove(id: number) {
    error = message(editor.removeWlanProfile(device.id, id));
    if (selected === id) selected = null;
  }

  // --- AP-Gruppen ---------------------------------------------------------------
  let groupName = $state('');
  function addGroup(event: SubmitEvent) {
    event.preventDefault();
    const failure = editor.setApGroup(device.id, { name: groupName.trim(), profiles: [] });
    error = message(failure);
    if (!failure) groupName = '';
  }
  function toggle(name: string, id: number, on: boolean) {
    const g = groups.find((x) => x.name === name);
    if (!g) return;
    error = message(editor.setApGroup(device.id, { ...g, profiles: on ? [...g.profiles, id] : g.profiles.filter((p) => p !== id) }));
  }
  const PHASE_ICON: Record<string, string> = { run: 'ok', down: 'down' };
</script>

{#if section === 'wlans'}
  <h3>{t('wlc.wlans')}</h3>
  <p class="muted">{t('wlc.wlans.hint')}</p>
  {#if profiles.length}
    <table>
      <thead><tr><th>ID</th><th>{t('wlc.profile')}</th><th>SSID</th><th>VLAN</th><th>{t('wlan.band')}</th><th>{t('wlc.security')}</th><th></th></tr></thead>
      <tbody>
        {#each profiles as p (p.id)}
          <tr class:selected={p.id === selected} onclick={() => (selected = p.id === selected ? null : p.id)}>
            <td>{p.id}</td>
            <td>{p.name}</td>
            <td>{p.ssid}{p.hidden ? ` (${t('wlc.hidden')})` : ''}</td>
            <td>{p.vlan}</td>
            <td>{p.band === 'both' ? '2,4 + 5' : p.band === '2.4' ? '2,4' : '5'}</td>
            <td>{p.password ? 'WPA2-PSK' : t('wlan.open')}</td>
            <td><button class="small" type="button" disabled={!editor.editable} onclick={(e) => (e.stopPropagation(), remove(p.id))} aria-label={t('wlc.remove', { name: p.name })}>✕</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
  <h4>{current ? t('wlc.edit', { name: current.name }) : t('wlc.add')}</h4>
  <form use:autosave={save} onsubmit={(e) => (current ? (e.preventDefault(), save(false)) : add(e))}>
    <label class="row"><span>{t('wlc.profile')}</span><input bind:value={draft.name} maxlength="32" placeholder="BUERO" spellcheck="false" /></label>
    <label class="row"><span>SSID</span><input bind:value={draft.ssid} maxlength="32" placeholder="Büro" /></label>
    <label class="row">
      <span>{t('wlan.security')}</span>
      <select bind:value={draft.security}>
        {#each SECURITY_MODES as mode (mode)}<option value={mode}>{t(`wlan.security.${mode}`)}</option>{/each}
      </select>
    </label>
    {#if personal}
      <label class="row"><span>{t('wlan.password')}</span><input bind:value={draft.password} maxlength="63" /></label>
    {/if}
    {#if enterprise}
      <label class="row"><span>{t('wlan.radius')}</span><input bind:value={draft.radius} placeholder="192.168.1.10" autocomplete="off" spellcheck="false" /></label>
    {/if}
    <label class="toggle"><input type="checkbox" bind:checked={draft.guest} />{t('wlan.guest')}</label>
    <label class="row"><span>VLAN</span><input bind:value={draft.vlan} inputmode="numeric" /></label>
    <label class="row">
      <span>{t('wlan.band')}</span>
      <select bind:value={draft.band}>
        <option value="both">2,4 + 5 GHz</option>
        <option value="2.4">2,4 GHz</option>
        <option value="5">5 GHz</option>
      </select>
    </label>
    <label class="toggle"><input type="checkbox" bind:checked={draft.hidden} />{t('wlc.hiddenSsid')}</label>
    {#if !current && editor.editable}<button type="submit" disabled={!draft.ssid.trim()}>{t('wlc.add')}</button>{/if}
  </form>
{:else if section === 'aps'}
  <h3>{t('wlc.groups')}</h3>
  <p class="muted">{t('wlc.groups.hint')}</p>
  {#each groups as g (g.name)}
    <div class="group">
      <strong>{g.name}</strong>
      {#each profiles as p (p.id)}
        <label class="toggle"><input type="checkbox" checked={g.profiles.includes(p.id)} disabled={!editor.editable} onchange={(e) => toggle(g.name, p.id, e.currentTarget.checked)} />{p.ssid}</label>
      {/each}
      <button class="small" type="button" disabled={!editor.editable} onclick={() => (error = message(editor.removeApGroup(device.id, g.name)))} aria-label={t('wlc.removeGroup', { name: g.name })}>✕</button>
    </div>
  {/each}
  {#if editor.editable}
    <form class="inline" onsubmit={addGroup}>
      <input bind:value={groupName} maxlength="32" placeholder={t('wlc.groupName')} aria-label={t('wlc.groupName')} spellcheck="false" />
      <button type="submit" disabled={!groupName.trim()} aria-label={t('wlc.addGroup')} title={t('wlc.addGroup')}>+</button>
    </form>
  {/if}
  <h3>{t('wlc.aps')}</h3>
  {#if !aps.length && !report?.aps.length}<p class="muted">{t('wlc.aps.none')}</p>{/if}
  <table>
    <thead><tr><th>{t('wlc.ap')}</th><th>{t('wlc.group')}</th>{#if report}<th>{t('wlc.state')}</th><th>IP</th><th>{t('wlc.clients')}</th>{/if}</tr></thead>
    <tbody>
      {#each aps as ap (ap.id)}
        {@const live = report?.aps.find((a) => a.id === ap.id)}
        <tr>
          <td>{ap.name}</td>
          <td>
            <select value={apGroupOf(device.wlc, ap.name)} disabled={!editor.editable} onchange={(e) => (error = message(editor.assignApGroup(device.id, ap.name, e.currentTarget.value)))}>
              <option value={DEFAULT_AP_GROUP}>{DEFAULT_AP_GROUP}</option>
              {#each groups as g (g.name)}<option value={g.name}>{g.name}</option>{/each}
            </select>
          </td>
          {#if report}
            <td class="phase {PHASE_ICON[live?.phase ?? ''] ?? ''}">{t(`wlc.phase.${live?.phase ?? 'idle'}`)}</td>
            <td class="mono">{live?.ip ?? ''}</td>
            <td>{live?.clients ?? 0}</td>
          {/if}
        </tr>
      {/each}
      {#each report?.aps.filter((a) => !aps.some((x) => x.id === a.id)) ?? [] as a (a.name)}
        <tr><td>{a.name}</td><td>{a.group}</td><td class="phase {PHASE_ICON[a.phase] ?? ''}">{t(`wlc.phase.${a.phase}`)}</td><td class="mono">{a.ip ?? ''}</td><td>{a.clients}</td></tr>
      {/each}
    </tbody>
  </table>
  <p class="muted">{t('wlc.aps.hint')}</p>
{:else}
  <h3>{t('wlc.clients')}</h3>
  {#if !report}
    <p class="muted">{t('wlc.clients.simOnly')}</p>
  {:else if !report.clients.length}
    <p class="muted">{t('wlc.clients.none')}</p>
  {:else}
    <table>
      <thead><tr><th>{t('wlc.client')}</th><th>MAC</th><th>IP</th><th>{t('wlc.ap')}</th><th>SSID</th><th>VLAN</th></tr></thead>
      <tbody>
        {#each report.clients as c (c.mac)}
          <tr><td>{c.name ?? ''}</td><td class="mono">{c.mac}</td><td class="mono">{c.ip ?? ''}</td><td>{c.ap}</td><td>{c.ssid}</td><td>{c.vlan}</td></tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
  h3 {
    margin: 16px 0 6px;
    font-size: 0.85rem;
  }
  h4 {
    margin: 12px 0 4px;
    font-size: 0.8rem;
  }
  .muted {
    color: var(--muted);
    font-size: 0.75rem;
    margin: 0 0 6px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8rem;
  }
  th {
    text-align: left;
    font-weight: 600;
    color: var(--muted);
  }
  th,
  td {
    padding: 3px 4px;
    border-bottom: 1px solid var(--border);
  }
  tbody tr {
    cursor: default;
  }
  tr.selected {
    background: var(--selected-soft);
  }
  .mono {
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  }
  .phase.ok {
    color: var(--success, inherit);
  }
  .phase.down {
    color: var(--danger);
  }
  form {
    display: grid;
    gap: 6px;
    font-size: 0.85rem;
  }
  form.inline {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px;
    margin-top: 4px;
  }
  .row {
    display: grid;
    grid-template-columns: 6.5rem minmax(0, 1fr);
    align-items: center;
    gap: 6px;
  }
  .toggle {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 4px 0;
    border-bottom: 1px solid var(--border);
    font-size: 0.8rem;
  }
  .group .small {
    margin-left: auto;
  }
  input:not([type='checkbox']),
  select {
    font: inherit;
    padding: 3px 5px;
    min-width: 0;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 4px;
  }
  .small {
    padding: 1px 6px;
    font-size: 0.75rem;
  }
  .error {
    color: var(--danger);
    font-size: 0.75rem;
    margin: 4px 0 0;
  }
</style>
