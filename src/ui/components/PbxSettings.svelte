<script lang="ts">
  import { CODECS, cdrCsv, setPbx, type Device, type DialRule, type ForwardWhen, type PbxConfig } from '../../core';
  import { downloadText } from '../persist/files';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';
  import { autosave } from '../autosave';

  /**
   * Telefonanlage (Stufe A): Combox, Rufgruppen, Umleitungen, Wählplan und Klingeldauer.
   * Gespeichert wird beim Verlassen eines Feldes; die Anlage prüft alles (cleanPbx).
   */
  let { device }: { device: Device } = $props();

  interface GroupRow { number: string; name: string; members: string; sequential: boolean }
  interface ForwardRow { from: string; when: ForwardWhen; to: string }

  let vmNumber = $state('');
  let vmBoxes = $state('');
  let groups = $state<GroupRow[]>([]);
  let forwards = $state<ForwardRow[]>([]);
  let rules = $state<DialRule[]>([]);
  let ring = $state(10);
  let encrypt = $state(false);
  let trunkOn = $state(false);
  let trunk = $state({ provider: '', user: '', password: '', ddi: '', main: '' });
  let accounts = $state<{ user: string; password: string; ddi: string }[]>([]);
  let extensions = $state<{ number: string; password: string }[]>([]);
  let error = $state<string | null>(null);
  let loaded = '';

  const list = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

  $effect(() => {
    const p = device.pbx ?? {};
    const key = JSON.stringify(p);
    if (key === loaded) return;
    loaded = key;
    vmNumber = p.voicemail?.number ?? '';
    vmBoxes = (p.voicemail?.boxes ?? []).join(', ');
    groups = (p.groups ?? []).map((g) => ({ number: g.number, name: g.name ?? '', members: g.members.join(', '), sequential: g.mode === 'sequential' }));
    forwards = (p.forwards ?? []).map((f) => ({ ...f }));
    rules = (p.dialPlan ?? []).map((r) => ({ ...r }));
    ring = p.ringSeconds ?? 10;
    encrypt = !!p.encrypt;
    trunkOn = !!p.trunk;
    trunk = { provider: p.trunk?.provider ?? '', user: p.trunk?.user ?? '', password: p.trunk?.password ?? '', ddi: p.trunk?.ddi ?? '', main: p.trunk?.main ?? '' };
    accounts = (p.accounts ?? []).map((a) => ({ ...a }));
    extensions = (p.extensions ?? []).map((e) => ({ ...e }));
  });

  function config(): PbxConfig {
    return {
      ...(vmNumber.trim() ? { voicemail: { number: vmNumber.trim(), boxes: list(vmBoxes) } } : {}),
      ...(groups.length ? { groups: groups.filter((g) => g.number.trim()).map((g) => ({ number: g.number.trim(), ...(g.name.trim() ? { name: g.name.trim() } : {}), members: list(g.members), ...(g.sequential ? { mode: 'sequential' as const } : {}) })) } : {}),
      ...(forwards.length ? { forwards: forwards.filter((f) => f.from.trim() && f.to.trim()) } : {}),
      ...(rules.length ? { dialPlan: rules.filter((r) => r.pattern.trim()) } : {}),
      ringSeconds: Number(ring),
      ...(trunkOn ? { trunk: { provider: trunk.provider.trim(), user: trunk.user.trim(), password: trunk.password, ddi: trunk.ddi.trim(), ...(trunk.main.trim() ? { main: trunk.main.trim() } : {}) } } : {}),
      ...(accounts.length ? { accounts: accounts.filter((a) => a.user.trim()).map((a) => ({ user: a.user.trim(), password: a.password, ddi: a.ddi.trim() })) } : {}),
      ...(extensions.some((e) => e.number.trim()) ? { extensions: extensions.filter((e) => e.number.trim()).map((e) => ({ number: e.number.trim(), password: e.password })) } : {}),
      ...(encrypt ? { encrypt: true as const } : {}),
    };
  }

  function save(quiet: boolean): boolean {
    const r = setPbx(editor.topology, device.id, config());
    if (!r.ok) {
      if (!quiet) error = t('pbx.error', { field: t(`pbx.field.${r.error.field ?? 'other'}`), value: String(r.error.params?.value ?? '') });
      return false;
    }
    error = null;
    loaded = JSON.stringify(r.value.devices.find((d) => d.id === device.id)?.pbx ?? {});
    editor.apply(r);
    return true;
  }

  /** Vorlage für die Schweiz: Notrufe und Festnetz/Mobil nach aussen, Mehrwertnummern gesperrt. */
  function swissTemplate() {
    rules = [
      { pattern: '112', action: 'trunk' },
      { pattern: '117', action: 'trunk' },
      { pattern: '118', action: 'trunk' },
      { pattern: '144', action: 'trunk' },
      { pattern: '0900.', action: 'block' },
      { pattern: '0901.', action: 'block' },
      { pattern: '0906.', action: 'block' },
      { pattern: '00.', action: 'block' },
      { pattern: '0.', action: 'trunk' },
    ];
    save(false);
  }

  const live = $derived((simStore.tick, editor.acting ? simStore.sim?.getDeviceState(device.id) : undefined));

  /** Anrufliste: neueste zuerst, höchstens 30 Zeilen in der Anzeige. */
  const cdr = $derived((live?.cdr ?? []).slice(-30).reverse());
  const clock = (ms: number) => `${String(Math.floor(ms / 60_000)).padStart(2, '0')}:${String(Math.floor((ms / 1000) % 60)).padStart(2, '0')}`;

  function exportCdr() {
    downloadText(`anrufliste-${device.name.replace(/[^A-Za-z0-9_-]+/g, '-')}.csv`, cdrCsv(live?.cdr ?? []), 'text/csv');
  }
  const WHEN: ForwardWhen[] = ['always', 'busy', 'noAnswer'];
</script>

<form class="pbx" use:autosave={save} onsubmit={(e) => (e.preventDefault(), save(false))}>
  <h4 data-help="pbx">{t('pbx.voicemail')}</h4>
  <div class="row">
    <label>{t('pbx.vmNumber')}<input bind:value={vmNumber} inputmode="numeric" maxlength="15" placeholder="800" disabled={!editor.editable} /></label>
    <label class="wide">{t('pbx.vmBoxes')}<input bind:value={vmBoxes} placeholder="201, 202" disabled={!editor.editable} /></label>
    <label>{t('pbx.ringSeconds')}<input type="number" min="3" max="60" bind:value={ring} disabled={!editor.editable} /></label>
  </div>

  <h4>{t('pbx.groups')}</h4>
  {#each groups as g, i (i)}
    <div class="row">
      <label>{t('pbx.groupNumber')}<input bind:value={g.number} inputmode="numeric" maxlength="15" placeholder="200" disabled={!editor.editable} /></label>
      <label>{t('pbx.groupName')}<input bind:value={g.name} maxlength="40" placeholder={t('pbx.groupNamePlaceholder')} disabled={!editor.editable} /></label>
      <label class="wide">{t('pbx.members')}<input bind:value={g.members} placeholder="201, 202, 203" disabled={!editor.editable} /></label>
      <label>{t('pbx.mode')}<select bind:value={g.sequential} disabled={!editor.editable}><option value={false}>{t('pbx.parallel')}</option><option value={true}>{t('pbx.sequential')}</option></select></label>
      <button type="button" class="ghost" onclick={() => ((groups = groups.filter((_, j) => j !== i)), save(false))} disabled={!editor.editable} aria-label={t('pbx.remove')} title={t('pbx.remove')}>✕</button>
    </div>
  {/each}
  <button type="button" onclick={() => (groups = [...groups, { number: '', name: '', members: '', sequential: false }])} disabled={!editor.editable}>{t('pbx.addGroup')}</button>

  <h4>{t('pbx.forwards')}</h4>
  {#each forwards as f, i (i)}
    <div class="row">
      <label>{t('pbx.forwardFrom')}<input bind:value={f.from} inputmode="numeric" maxlength="15" placeholder="202" disabled={!editor.editable} /></label>
      <label>{t('pbx.forwardWhen')}<select bind:value={f.when} disabled={!editor.editable}>{#each WHEN as w (w)}<option value={w}>{t(`pbx.when.${w}`)}</option>{/each}</select></label>
      <label>{t('pbx.forwardTo')}<input bind:value={f.to} inputmode="numeric" maxlength="15" placeholder="800" disabled={!editor.editable} /></label>
      <button type="button" class="ghost" onclick={() => ((forwards = forwards.filter((_, j) => j !== i)), save(false))} disabled={!editor.editable} aria-label={t('pbx.remove')} title={t('pbx.remove')}>✕</button>
    </div>
  {/each}
  <button type="button" onclick={() => (forwards = [...forwards, { from: '', when: 'noAnswer', to: '' }])} disabled={!editor.editable}>{t('pbx.addForward')}</button>

  <h4>{t('pbx.dialPlan')}</h4>
  <p class="muted small">{t('pbx.dialPlanHint')}</p>
  {#each rules as r, i (i)}
    <div class="row">
      <label>{t('pbx.pattern')}<input bind:value={r.pattern} maxlength="16" placeholder="0." spellcheck="false" disabled={!editor.editable} /></label>
      <label>{t('pbx.action')}<select bind:value={r.action} disabled={!editor.editable}><option value="trunk">{t('pbx.action.trunk')}</option><option value="block">{t('pbx.action.block')}</option></select></label>
      <button type="button" class="ghost" onclick={() => ((rules = rules.filter((_, j) => j !== i)), save(false))} disabled={!editor.editable} aria-label={t('pbx.remove')} title={t('pbx.remove')}>✕</button>
    </div>
  {/each}
  <div class="buttons">
    <button type="button" onclick={() => (rules = [...rules, { pattern: '', action: 'trunk' }])} disabled={!editor.editable}>{t('pbx.addRule')}</button>
    <button type="button" onclick={swissTemplate} disabled={!editor.editable} title={t('pbx.swissHint')}>{t('pbx.swiss')}</button>
  </div>

  <h4 data-help="pbx">{t('pbx.trunk')}</h4>
  <label class="check"><input type="checkbox" bind:checked={trunkOn} onchange={() => trunkOn || save(false)} disabled={!editor.editable} /> {t('pbx.trunkOn')}</label>
  {#if trunkOn}
    <p class="muted small">{t('pbx.trunkHint')}</p>
    <div class="row">
      <label>{t('pbx.provider')}<input bind:value={trunk.provider} placeholder="198.51.100.50" spellcheck="false" disabled={!editor.editable} /></label>
      <label>{t('pbx.user')}<input bind:value={trunk.user} maxlength="32" placeholder="muster" spellcheck="false" autocomplete="off" disabled={!editor.editable} /></label>
      <label>{t('pbx.password')}<input bind:value={trunk.password} maxlength="64" spellcheck="false" autocomplete="off" disabled={!editor.editable} /></label>
      <label>{t('pbx.ddi')}<input bind:value={trunk.ddi} inputmode="numeric" maxlength="13" placeholder="0441234" disabled={!editor.editable} /></label>
      <label>{t('pbx.main')}<input bind:value={trunk.main} inputmode="numeric" maxlength="15" placeholder="200" disabled={!editor.editable} /></label>
    </div>
  {/if}

  <h4>{t('pbx.accounts')}</h4>
  <p class="muted small">{t('pbx.accountsHint')}</p>
  {#each accounts as a, i (i)}
    <div class="row">
      <label>{t('pbx.user')}<input bind:value={a.user} maxlength="32" spellcheck="false" autocomplete="off" disabled={!editor.editable} /></label>
      <label>{t('pbx.password')}<input bind:value={a.password} maxlength="64" spellcheck="false" autocomplete="off" disabled={!editor.editable} /></label>
      <label>{t('pbx.ddi')}<input bind:value={a.ddi} inputmode="numeric" maxlength="13" disabled={!editor.editable} /></label>
      <button type="button" class="ghost" onclick={() => ((accounts = accounts.filter((_, j) => j !== i)), save(false))} disabled={!editor.editable} aria-label={t('pbx.remove')} title={t('pbx.remove')}>✕</button>
    </div>
  {/each}
  <button type="button" onclick={() => (accounts = [...accounts, { user: '', password: '', ddi: '' }])} disabled={!editor.editable}>{t('pbx.addAccount')}</button>

  <label class="check" title={t('pbx.encryptHint')}><input type="checkbox" bind:checked={encrypt} onchange={() => save(false)} disabled={!editor.editable} /> {t('pbx.encrypt')}</label>

  <h4 data-help="pbx">{t('pbx.extensions')}</h4>
  <p class="muted small">{t('pbx.extensionsHint')}</p>
  {#each extensions as e, i (i)}
    <div class="row">
      <label>{t('voip.number')}<input bind:value={e.number} inputmode="numeric" maxlength="15" placeholder="201" disabled={!editor.editable} /></label>
      <label>{t('pbx.password')}<input bind:value={e.password} maxlength="64" spellcheck="false" autocomplete="off" disabled={!editor.editable} /></label>
      <button type="button" class="ghost" onclick={() => ((extensions = extensions.filter((_, j) => j !== i)), save(false))} disabled={!editor.editable} aria-label={t('pbx.remove')} title={t('pbx.remove')}>✕</button>
    </div>
  {/each}
  <button type="button" onclick={() => (extensions = [...extensions, { number: '', password: '' }])} disabled={!editor.editable}>{t('pbx.addExtension')}</button>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</form>

{#if editor.acting && live?.sipTrunk}
  <p class="small trunk-state {live.sipTrunk}">{t(`pbx.trunkState.${live.sipTrunk}`)}</p>
{/if}
{#if editor.acting && live?.sipTrunks?.length}
  <h4>{t('pbx.trunks')}</h4>
  <table>
    <thead><tr><th>{t('pbx.user')}</th><th>{t('pbx.ddi')}</th><th>{t('pbx.address')}</th></tr></thead>
    <tbody>{#each live.sipTrunks as tr (tr.user)}<tr><td>{tr.user}</td><td>{tr.ddi}</td><td class="mono">{tr.address}</td></tr>{/each}</tbody>
  </table>
{/if}
{#if editor.acting}
  <h4 data-help="pbx">{t('pbx.cdr.title')}</h4>
  {#if cdr.length}
    <table class="cdr">
      <thead><tr><th>{t('pbx.cdr.time')}</th><th>{t('pbx.cdr.from')}</th><th>{t('pbx.cdr.to')}</th><th>{t('pbx.cdr.route')}</th><th>{t('pbx.cdr.result')}</th><th>{t('pbx.cdr.duration')}</th><th>{t('pbx.cdr.codec')}</th></tr></thead>
      <tbody>
        {#each cdr as e, i (i)}
          <tr class={e.result}>
            <td class="mono">{clock(e.at)}</td>
            <td>{e.from}{#if e.cli}<span class="muted"> ({e.cli})</span>{/if}</td>
            <td>{e.to}{#if e.answeredBy && e.answeredBy !== e.to}<span class="muted"> → {e.answeredBy}</span>{/if}</td>
            <td>{t(`pbx.cdr.routes.${e.route}`)}</td>
            <td>{t(`pbx.cdr.results.${e.result}`)}{#if e.status}<span class="muted"> ({e.status})</span>{/if}</td>
            <td>{e.result === 'answered' ? t('pbx.seconds', { n: e.seconds }) : ''}</td>
            <td>{e.codec ? CODECS[e.codec].label : ''}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <button type="button" class="small-button" onclick={exportCdr}>{t('pbx.cdr.export')}</button>
  {:else}
    <p class="muted small">{t('pbx.cdr.empty')}</p>
  {/if}
  {@const vms = live?.voicemails ?? []}
  <h4>{t('pbx.messages')}</h4>
  {#if vms.length}
    <table>
      <thead><tr><th>{t('pbx.box')}</th><th>{t('pbx.msgFrom')}</th><th>{t('pbx.msgLength')}</th><th>{t('pbx.msgState')}</th></tr></thead>
      <tbody>
        {#each vms as m, i (i)}<tr><td>{m.box}</td><td>{m.from}</td><td>{t('pbx.seconds', { n: m.seconds })}</td><td>{m.heard ? t('pbx.heard') : t('pbx.new')}</td></tr>{/each}
      </tbody>
    </table>
  {:else}
    <p class="muted small">{t('pbx.noMessages')}</p>
  {/if}
{/if}

<style>
  .pbx {
    display: grid;
    gap: 6px;
  }
  .pbx > button {
    justify-self: start;
  }
  table.cdr {
    font-size: 0.75rem;
  }
  tr.blocked td,
  tr.failed td {
    color: var(--muted);
  }
  .small-button {
    justify-self: start;
    font-size: 0.78rem;
  }
  h4 {
    margin: 10px 0 2px;
    font-size: 0.85rem;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: end;
  }
  .buttons {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  label {
    display: grid;
    gap: 3px;
    font-size: 0.78rem;
    color: var(--muted);
  }
  label input {
    width: 7em;
  }
  label.wide input {
    width: 13em;
  }
  .small {
    font-size: 0.78rem;
    margin: 0;
  }
  label.check {
    display: flex;
    gap: 6px;
    align-items: center;
    color: inherit;
    font-size: 0.85rem;
  }
  label.check input {
    width: auto;
  }
  .trunk-state.registered {
    color: var(--ok, #1e8449);
  }
  .trunk-state.failed {
    color: var(--danger, #c0392b);
  }
  .error {
    color: var(--danger, #c0392b);
    font-size: 0.85rem;
  }
  table {
    border-collapse: collapse;
    font-size: 0.82rem;
  }
  th,
  td {
    text-align: left;
    padding: 2px 10px 2px 0;
  }
  th {
    color: var(--muted);
    font-weight: 500;
  }
</style>
