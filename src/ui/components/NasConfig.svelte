<script lang="ts">
  import { untrack } from 'svelte';
  import { DraftSync } from '../draftSync';
  import { isNasTeam, parseMask, type Device } from '../../core';
  import { t } from '../../i18n';
  import { interfaceLabel } from '../labels';
  import { editor } from '../state/editor.svelte';
  import { subnetSummary } from '../subnet';

  /**
   * Betriebsart der NAS-Anschlüsse: «gebündelt» (LACP-Team, eine gemeinsame Adresse) oder «einzeln»
   * (jeder zusätzliche Anschluss ab Index 1 eine eigene Adresse, Multihoming). Anschluss 0 mit
   * Gateway/DNS steht darüber im gewohnten Host-Formular. Nur bei einem NAS mit mehreren Anschlüssen.
   */
  let { device }: { device: Device } = $props();

  const team = $derived(isNasTeam(device));
  function setTeam(on: boolean) {
    if (on !== team) editor.setNasTeam(device.id, on);
  }

  /** Nur die zusätzlichen Anschlüsse (ab Index 1). */
  const extra = $derived(device.interfaces.filter((i) => i.index >= 1));

  let drafts = $state<{ ip: string; mask: string }[]>([]);
  let error = $state<{ index: number; field?: string; text: string } | null>(null);

  const sync = new DraftSync<{ ip: string; mask: string }[]>();
  $effect(() => {
    const next = extra.map((i) => ({ ip: i.ip ?? '', mask: i.mask && parseMask(i.mask) !== null ? `/${parseMask(i.mask)}` : (i.mask ?? '') }));
    const id = device.id;
    untrack(() => {
      const r = sync.sync(id, drafts, next);
      drafts = r.draft;
      if (r.changed) error = null;
    });
  });

  function save(pos: number, index: number) {
    const d = drafts[pos];
    if (!d) return;
    const fail = editor.setInterfaceAddress(device.id, index, d.ip.trim(), d.mask.trim());
    error = fail ? { index, field: fail.field, text: t(`error.${fail.code}`, fail.params) } : null;
  }
</script>

<section class="nas">
  <h3>{t('nas.mode')}</h3>
  <div class="modes">
    <label><input type="radio" name="nas-mode-{device.id}" checked={!team} onchange={() => setTeam(false)} /> {t('nas.mode.separate')}</label>
    <label><input type="radio" name="nas-mode-{device.id}" checked={team} onchange={() => setTeam(true)} /> {t('nas.mode.team')}</label>
  </div>

  {#if team}
    <p class="hint">{t('nas.teamHint')}</p>
  {:else}
    <h3>{t('nas.extraAddresses')}</h3>
    <p class="hint">{t('nas.extraHint')}</p>
    {#each extra as iface, pos (iface.index)}
    <div class="row">
      <span class="label">{interfaceLabel(device, iface.index)}</span>
      <input
        class:bad={error?.index === iface.index && error?.field === 'ip'}
        placeholder={t('config.ip')}
        bind:value={drafts[pos]!.ip}
        onchange={() => save(pos, iface.index)}
        spellcheck="false"
        autocomplete="off"
        aria-label={t('router.ifaceIp', { iface: interfaceLabel(device, iface.index) })}
      />
      <input
        class:bad={error?.index === iface.index && error?.field === 'mask'}
        placeholder={t('config.mask')}
        bind:value={drafts[pos]!.mask}
        onchange={() => save(pos, iface.index)}
        spellcheck="false"
        autocomplete="off"
        aria-label={t('router.ifaceMask', { iface: interfaceLabel(device, iface.index) })}
      />
      {#if drafts[pos]?.ip && drafts[pos]?.mask}
        <span class="summary">{subnetSummary(drafts[pos]!.ip, drafts[pos]!.mask)}</span>
      {/if}
    </div>
    {/each}
    {#if error}<p class="err" role="alert">{error.text}</p>{/if}
  {/if}
</section>

<style>
  .nas {
    display: grid;
    gap: 6px;
  }
  .hint {
    margin: 0;
    font-size: 0.78rem;
    color: var(--muted);
  }
  .modes {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    font-size: 0.85rem;
  }
  .modes label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .label {
    min-width: 4.5rem;
    font-size: 0.82rem;
  }
  input {
    font: inherit;
    width: 9rem;
  }
  input.bad {
    border-color: var(--danger);
  }
  .summary {
    font-size: 0.72rem;
    color: var(--muted);
    font-family: var(--mono, monospace);
  }
  .err {
    margin: 0;
    color: var(--danger);
    font-size: 0.8rem;
  }
</style>
