<script lang="ts">
  import { isAttacker, DEVICE_SPECS, MAX_NAME_LENGTH, MAX_SFP_SLOTS, TAG_COLORS, canHaveSfp, convert, copperPorts, devicePrice, floorsOf, hasCli, isRackable, setUnmanaged, type Device } from '../../core';
  import { t } from '../../i18n';
  import { roleLabel, typeLabel } from '../labels';
  import { TAG_HEX } from '../tags';
  import { openCli } from '../state/cli.svelte';
  import { editor } from '../state/editor.svelte';
  import { ui } from '../state/ui.svelte';

  /**
   * Grunddaten eines Geräts: Name, Typ, Preis, Stockwerk, Rack, Anzahl
   * Anschlüsse und Befehlszeile. Rechts im Inspektor und im Reiter «Allgemein».
   * `full`: auch Anzahl Anschlüsse (sonst nur im erweiterten Dialog).
   */
  let { device, full = false }: { device: Device; full?: boolean } = $props();

  const spec = $derived(DEVICE_SPECS[device.type]);
  const editableHere = $derived(editor.editableDevice(device.id));
  const floors = $derived(floorsOf(editor.topology));
  const copper = $derived(copperPorts(device).length);
  const sfpSlots = $derived(device.interfaces.filter((i) => i.sfpSlot).length);
  const racks = $derived((editor.topology.areas ?? []).filter((a) => a.kind === 'rack'));
  const money = (chf: number) => `${ui.currency} ${new Intl.NumberFormat('de-CH', { maximumFractionDigits: 0 }).format(convert(chf, ui.currency))}`;
  const id = `name-${Math.random().toString(36).slice(2, 7)}`;

  let nameDraft = $state('');
  let showPalette = $state(false);
  $effect(() => {
    nameDraft = device.name;
  });
  // Beim Gerätewechsel die aufgeklappte Farbauswahl schliessen.
  $effect(() => {
    device.id;
    showPalette = false;
  });

  function commitName() {
    if (!editor.rename(device.id, nameDraft)) nameDraft = device.name;
  }

  function onNameKeydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (event.key === 'Enter') event.currentTarget.blur();
    if (event.key === 'Escape') {
      event.stopPropagation();
      nameDraft = device.name;
      event.currentTarget.blur();
    }
  }
</script>

<label class="field">
  <span>{t('inspector.name')}</span>
  <input id={full ? id : 'inspector-name'} type="text" maxlength={MAX_NAME_LENGTH} bind:value={nameDraft} disabled={!editableHere} onchange={commitName} onkeydown={onNameKeydown} />
</label>

{#if editor.editable && ui.has('tool.mark')}
  <div class="field">
    <span id="{id}-color">{t('inspector.color')}</span>
    <div class="swatches" role="group" aria-labelledby="{id}-color">
      <!-- Erst nur die gewählte Farbe; ein Klick klappt die Auswahl auf. -->
      <button
        type="button"
        class="swatch current"
        class:none={!device.color}
        style:background={device.color ? TAG_HEX[device.color] : undefined}
        title={device.color ? t(`color.${device.color}`) : t('inspector.colorNone')}
        aria-label={t('inspector.colorPick')}
        aria-expanded={showPalette}
        onclick={() => (showPalette = !showPalette)}
      >{#if !device.color}✕{/if}</button>
      {#if showPalette}
        <div class="palette" role="group" aria-labelledby="{id}-color">
          <button
            type="button"
            class="swatch none"
            class:active={!device.color}
            title={t('inspector.colorNone')}
            aria-label={t('inspector.colorNone')}
            aria-pressed={!device.color}
            onclick={() => { editor.setDeviceColor(device.id, null); showPalette = false; }}
          >✕</button>
          {#each TAG_COLORS as c (c)}
            <button
              type="button"
              class="swatch"
              class:active={device.color === c}
              style:background={TAG_HEX[c]}
              title={t(`color.${c}`)}
              aria-label={t(`color.${c}`)}
              aria-pressed={device.color === c}
              onclick={() => { editor.setDeviceColor(device.id, c); showPalette = false; }}
            ></button>
          {/each}
        </div>
      {/if}
    </div>
  </div>
  <label class="toggle" title={t('inspector.lockedHint')}>
    <input type="checkbox" checked={!!device.locked} onchange={(e) => editor.setLocked(device.id, e.currentTarget.checked)} />
    {t('inspector.locked')}
  </label>
  {#if device.locked}<p class="muted small">{t('inspector.lockedInfo')}</p>{/if}
{/if}
<dl class="facts">
  <dt>{t('inspector.type')}</dt>
  <dd>{isAttacker(device) ? t('shop.attacker') : typeLabel(device.type)}{device.variant === 'rack' ? ` (${t('shop.serverRack')})` : device.variant === 'loadbalancer' ? ` (${t('shop.serverLb')})` : ''}{device.unmanaged ? ` (${t('switch.unmanaged')})` : ''}</dd>
  <dt>{t('inspector.role')}</dt>
  <dd>{roleLabel(device.type)}</dd>
  {#if ui.showPrices && devicePrice(device) > 0}
    <dt>{t('costs.price')}</dt>
    <dd>{money(devicePrice(device))}</dd>
  {/if}
</dl>

{#if device.type === 'switch' && full && editableHere}
  <!-- Managed oder unmanaged: Umstellen auf unmanaged entfernt VLANs, STP, Adresse, Schutz und Konsole. -->
  <label class="toggle" title={t('switch.managedHint')}>
    <input type="checkbox" checked={!device.unmanaged} onchange={(e) => editor.apply(setUnmanaged(editor.topology, device.id, !e.currentTarget.checked))} />
    {t('switch.managed')}
  </label>
  <p class="muted small">{t(device.unmanaged ? 'switch.unmanagedInfo' : 'switch.managedHint')}</p>
{/if}

{#if floors.length > 1 && ui.has('tool.floors')}
  <label class="field">
    <span>{t('floor.label')}</span>
    <select value={device.floor ?? 0} disabled={!editableHere} onchange={(e) => editor.setDeviceFloor(device.id, Number(e.currentTarget.value))}>
      {#each floors as f, i (i)}<option value={i}>{f.name}</option>{/each}
    </select>
  </label>
{/if}

{#if isRackable(device.type) && racks.length > 0 && ui.has('tool.racks')}
  <label class="field">
    <span>{t('rack.mount')}</span>
    <select value={device.rack ?? ''} disabled={!editableHere} onchange={(e) => editor.setDeviceRack(device.id, e.currentTarget.value || null)}>
      <option value="">{t('rack.notMounted')}</option>
      {#each racks as r (r.id)}<option value={r.id}>{r.title}</option>{/each}
    </select>
  </label>
{/if}

{#if full && spec.minInterfaces !== spec.maxInterfaces && editableHere}
  <div class="field">
    <span id="{id}-ports">{t('inspector.portCount')}</span>
    <div class="stepper" role="group" aria-labelledby="{id}-ports">
      <button aria-label={t('inspector.portLess')} disabled={copper <= spec.minInterfaces} onclick={() => editor.setInterfaceCount(device.id, copper - 1)}>−</button>
      <output aria-live="polite">{copper}</output>
      <button aria-label={t('inspector.portMore')} disabled={copper >= spec.maxInterfaces} onclick={() => editor.setInterfaceCount(device.id, copper + 1)}>+</button>
    </div>
  </div>
{/if}

{#if full && canHaveSfp(device.type) && editableHere && ui.has('medium.fiber')}
  <div class="field">
    <span id="{id}-sfp">{t('inspector.sfpCount')}</span>
    <div class="stepper" role="group" aria-labelledby="{id}-sfp">
      <button aria-label={t('inspector.sfpLess')} disabled={sfpSlots <= 0} onclick={() => editor.setSfpSlotCount(device.id, sfpSlots - 1)}>−</button>
      <output aria-live="polite">{sfpSlots}</output>
      <button aria-label={t('inspector.sfpMore')} disabled={sfpSlots >= MAX_SFP_SLOTS} onclick={() => editor.setSfpSlotCount(device.id, sfpSlots + 1)}>+</button>
    </div>
  </div>
{/if}

{#if hasCli(device) && ui.has('net.cli')}
  <button class="cli" onclick={() => openCli(device.id)} title={t('cli.openHint')}>›_ {t('cli.open')}</button>
{/if}

<style>
  .field {
    display: grid;
    gap: 4px;
    margin-bottom: 12px;
    font-size: 0.85rem;
  }
  input,
  select {
    font: inherit;
    font-size: 0.95rem;
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
  }
  select {
    font-size: 0.85rem;
    padding: 4px 6px;
  }
  .facts {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 12px;
    margin: 0 0 12px;
    font-size: 0.85rem;
  }
  .facts dt {
    color: var(--muted);
  }
  .facts dd {
    margin: 0;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .stepper button {
    width: 32px;
  }
  .stepper output {
    min-width: 2ch;
    text-align: center;
    font-weight: 600;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }
  .palette {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .swatch.current {
    position: relative;
  }
  .swatch.current[aria-expanded='true'] {
    border-color: var(--text);
  }
  .swatch {
    width: 22px;
    height: 22px;
    padding: 0;
    border: 2px solid var(--border);
    border-radius: 6px;
    cursor: pointer;
  }
  .swatch.none {
    background: var(--surface);
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1;
  }
  .swatch.active {
    border-color: var(--text);
    box-shadow: 0 0 0 2px var(--surface) inset;
  }
  .cli {
    width: 100%;
    margin-bottom: 8px;
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
    background: var(--console-bg);
    color: var(--console-text);
    border-color: var(--console-bg);
  }
  .cli:hover:not(:disabled) {
    background: #2b3440;
  }
</style>
