<script lang="ts">
  import Icon from './Icon.svelte';
  import { setSipServer, setVoip, type Codec, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';
  import { openDesktop } from '../state/desktop.svelte';
  import PbxSettings from './PbxSettings.svelte';

  /**
   * Telefonie (SIP, RFC 3261): beim IP-Telefon Rufnummer, Telefonanlage und Markierung, in der
   * Simulation Anmeldung, Anruf und Gesprächsqualität; beim Server die Telefonanlage.
   */
  let { device }: { device: Device } = $props();

  let number = $state('');
  let server = $state('');
  let password = $state('');
  let error = $state<string | null>(null);
  $effect(() => {
    number = device.voip?.number ?? '';
    server = device.voip?.server ?? '';
    password = device.voip?.password ?? '';
  });

  const live = $derived((simStore.tick, editor.acting ? simStore.sim?.getDeviceState(device.id) : undefined));

  function save() {
    error = null;
    if (!number.trim() && !server.trim()) return editor.apply(setVoip(editor.topology, device.id, null));
    const r = setVoip(editor.topology, device.id, { ...(device.voip ?? {}), number, server, ...(password.trim() ? { password } : { password: undefined }), marking: device.voip?.marking !== false });
    if (!r.ok) return (error = t(`error.${r.error.code}`, r.error.params));
    editor.apply(r);
  }

  function setMarking(on: boolean) {
    if (!device.voip) return;
    editor.apply(setVoip(editor.topology, device.id, { ...device.voip, marking: on }));
  }

  /** Codec-Auswahl als feste Vorlagen: alle (Standard), G.729 bevorzugt oder nur einer. */
  const CODEC_PRESETS: Record<string, Codec[] | undefined> = { all: undefined, g729first: ['g729', 'pcmu', 'pcma'], pcmu: ['pcmu'], pcma: ['pcma'], g729: ['g729'] };
  const codecPreset = $derived(Object.entries(CODEC_PRESETS).find(([, list]) => JSON.stringify(list) === JSON.stringify(device.voip?.codecs))?.[0] ?? 'custom');

  function setCodecs(preset: string) {
    if (!device.voip || !(preset in CODEC_PRESETS)) return;
    const { codecs: _c, ...rest } = device.voip;
    const list = CODEC_PRESETS[preset];
    editor.apply(setVoip(editor.topology, device.id, { ...rest, ...(list ? { codecs: list } : {}) }));
  }

  /** Von selbst abnehmen (Standard) bzw. nicht stören. */
  function setOption(key: 'autoAnswer' | 'dnd' | 'encrypt', on: boolean) {
    if (!device.voip) return;
    const { autoAnswer: _a, dnd: _d, encrypt: _e, ...rest } = device.voip;
    const autoAnswer = key === 'autoAnswer' ? on : device.voip.autoAnswer !== false;
    const dnd = key === 'dnd' ? on : !!device.voip.dnd;
    const encrypt = key === 'encrypt' ? on : !!device.voip.encrypt;
    editor.apply(setVoip(editor.topology, device.id, { ...rest, ...(autoAnswer ? {} : { autoAnswer: false as const }), ...(dnd ? { dnd: true as const } : {}), ...(encrypt ? { encrypt: true as const } : {}) }));
  }

</script>

{#if device.type === 'ipphone'}
  <h3 data-help="voip">{t('voip.title')}</h3>
  <div class="row">
    <label>{t('voip.number')}<input bind:value={number} onchange={save} inputmode="numeric" maxlength="15" placeholder="201" disabled={!editor.editable} /></label>
    <label>{t('voip.server')}<input bind:value={server} onchange={save} placeholder="192.168.10.5" spellcheck="false" disabled={!editor.editable} /></label>
    <label title={t('voip.passwordHint')}>{t('voip.password')}<input bind:value={password} onchange={save} maxlength="64" spellcheck="false" autocomplete="off" placeholder={t('voip.passwordNone')} disabled={!editor.editable} /></label>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <label class="check"><input type="checkbox" checked={device.voip?.marking !== false} disabled={!editor.editable || !device.voip} onchange={(e) => setMarking(e.currentTarget.checked)} /> {t('voip.marking')}</label>
  <label class="check" title={t('voip.autoAnswerHint')}><input type="checkbox" checked={device.voip?.autoAnswer !== false} disabled={!editor.editable || !device.voip} onchange={(e) => setOption('autoAnswer', e.currentTarget.checked)} /> {t('voip.autoAnswer')}</label>
  <label class="codec" title={t('voip.codecHint')}>{t('voip.codecs')}
    <select value={codecPreset} disabled={!editor.editable || !device.voip} onchange={(e) => setCodecs(e.currentTarget.value)}>
      {#each Object.keys(CODEC_PRESETS) as p (p)}<option value={p}>{t(`voip.codecPreset.${p}`)}</option>{/each}
      {#if codecPreset === 'custom'}<option value="custom">{device.voip?.codecs?.join(', ')}</option>{/if}
    </select>
  </label>
  <label class="check" title={t('voip.dndHint')}><input type="checkbox" checked={!!device.voip?.dnd} disabled={!editor.editable || !device.voip} onchange={(e) => setOption('dnd', e.currentTarget.checked)} /> {t('voip.dnd')}</label>
  <label class="check" title={t('voip.encryptHint')}><input type="checkbox" checked={!!device.voip?.encrypt} disabled={!editor.editable || !device.voip} onchange={(e) => setOption('encrypt', e.currentTarget.checked)} /> {t('voip.encrypt')}</label>
  <p class="muted small">{t('voip.hint')}</p>
  {#if editor.acting && live?.voip}
    {@const v = live.voip}
    <p class="status">{v.number ? t(v.registered ? 'voip.state.registered' : 'voip.state.unregistered', { number: v.number, server: v.server ?? '' }) : t('voip.state.direct')}</p>
    <button class="primary" type="button" onclick={() => openDesktop(device.id, 'phone')}><Icon name="phone" size="1.1em" inline /> {t('phone.open')}</button>
  {/if}
{:else}
  <h3 data-help="voip">{t('voip.pbx')}</h3>
  <label class="check"><input type="checkbox" checked={!!device.sipServer} disabled={!editor.editable} onchange={(e) => editor.apply(setSipServer(editor.topology, device.id, e.currentTarget.checked))} /> {t('voip.pbxOn')}</label>
  <p class="muted small">{t('voip.pbxHint')}</p>
  {#if device.sipServer}<PbxSettings {device} />{/if}
  {#if editor.acting && device.sipServer}
    {@const regs = live?.sipRegistrations ?? []}
    {#if regs.length}
      <table>
        <thead><tr><th>{t('voip.number')}</th><th>{t('voip.address')}</th></tr></thead>
        <tbody>
          {#each regs as r (r.number)}<tr><td>{r.number}</td><td>{r.address}</td></tr>{/each}
        </tbody>
      </table>
    {:else}
      <p class="muted small">{t('voip.noRegistrations')}</p>
    {/if}
  {/if}
{/if}

<style>
  label.codec {
    justify-items: start;
    margin: 4px 0;
  }
  label.codec select {
    width: auto;
    max-width: 100%;
  }
  .row {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: end;
    margin: 6px 0;
  }
  label {
    display: grid;
    gap: 3px;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--text);
  }
  .check input {
    width: auto;
  }
  .small {
    font-size: 0.78rem;
    margin: 4px 0;
  }
  .error {
    color: var(--danger, #c0392b);
    font-size: 0.85rem;
  }
  table {
    border-collapse: collapse;
    font-size: 0.82rem;
    margin-top: 6px;
  }
  th,
  td {
    text-align: left;
    padding: 2px 8px 2px 0;
  }
  th {
    color: var(--muted);
    font-weight: 500;
  }
</style>
