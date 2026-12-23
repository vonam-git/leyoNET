<script lang="ts">
  import { untrack } from 'svelte';
  import { DraftSync } from '../draftSync';
  import { canBluetooth, bluetoothAddress, bluetoothSignal, type Device } from '../../core';
  import { t } from '../../i18n';
  import { autosave } from '../autosave';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /** Bluetooth eines Geräts: ein/aus, Name, Kopplungscode und gekoppelte Gegenstellen. */
  let { device }: { device: Device } = $props();

  let on = $state(false);
  let name = $state('');
  let pin = $state('');
  let file = $state('bericht.pdf');
  let error = $state<string | null>(null);

  const sync = new DraftSync<{ on: boolean; name: string; pin: string }>();
  $effect(() => {
    const next = { on: !!device.bluetooth?.on, name: device.bluetooth?.name ?? '', pin: device.bluetooth?.pin ?? '' };
    const id = device.id;
    untrack(() => {
      const r = sync.sync(id, { on, name, pin }, next);
      on = r.draft.on;
      name = r.draft.name;
      pin = r.draft.pin;
      if (r.changed) error = null;
    });
  });

  const byAddr = (addr: string) => editor.topology.devices.find((d) => bluetoothAddress(d) === addr);

  /** Gekoppelte Gegenstellen dieses Geräts. */
  const bonded = $derived((device.bluetooth?.bonded ?? []).map(byAddr).filter((d): d is Device => !!d));

  /** Andere Bluetooth-Geräte in der Nähe, mit denen man koppeln könnte (noch nicht gekoppelt). */
  const candidates = $derived(
    editor.topology.devices.filter(
      (d) =>
        d.id !== device.id &&
        canBluetooth(d.type) &&
        d.bluetooth?.on &&
        !device.bluetooth?.bonded?.includes(bluetoothAddress(d) ?? '') &&
        bluetoothSignal(device, d) > 0,
    ),
  );

  function save(quiet: boolean): boolean {
    const failure = editor.setBluetooth(device.id, on || name.trim() || pin.trim() || device.bluetooth?.bonded?.length ? { on, name: name.trim() || undefined, pin: pin.trim() || undefined } : null);
    if (failure) {
      if (!quiet) error = t(`error.${failure.code}`, failure.params);
      return false;
    }
    error = null;
    return true;
  }

  function pair(other: Device) {
    const failure = editor.pairBluetooth(device.id, other.id, pin.trim() || '0000');
    error = failure ? t(`error.${failure.code}`, failure.params) : null;
  }

  function unpair(other: Device) {
    editor.unpairBluetooth(device.id, other.id);
    error = null;
  }

  /** Datei an ein gekoppeltes Gerät senden bzw. auf einem Drucker drucken (nur bei laufender Simulation). */
  function send(other: Device) {
    const f = file.trim().replace(/\s+/g, '_');
    if (f) simStore.runCommand(device.id, `bluetooth ${other.type === 'printer' ? 'print' : 'send'} ${other.name} ${f}`);
  }
</script>

<h3>{t('bluetooth.title')}</h3>
<form use:autosave={save} onsubmit={(e) => (e.preventDefault(), save(false))}>
  <label class="check">
    <input type="checkbox" bind:checked={on} />
    <span>{t('bluetooth.on')}</span>
  </label>
  <label class="row">
    <span>{t('bluetooth.name')}</span>
    <input bind:value={name} maxlength="40" placeholder={device.name} />
  </label>
  <label class="row">
    <span>{t('bluetooth.pin')}</span>
    <input bind:value={pin} maxlength="16" autocomplete="off" placeholder="0000" />
  </label>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</form>

{#if on}
  <section>
    <h4>{t('bluetooth.bonded')}</h4>
    {#if bonded.length}
      <ul>
        {#each bonded as d (d.id)}
          <li><span>{d.bluetooth?.name || d.name}</span><button type="button" class="link" onclick={() => unpair(d)}>{t('bluetooth.unpair')}</button></li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{t('bluetooth.none')}</p>
    {/if}

    <h4>{t('bluetooth.inRange')}</h4>
    {#if candidates.length}
      <ul>
        {#each candidates as d (d.id)}
          <li><span>{d.bluetooth?.name || d.name}</span><button type="button" class="link" onclick={() => pair(d)}>{t('bluetooth.pair')}</button></li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{t('bluetooth.noDevices')}</p>
    {/if}
    <p class="muted">{t('bluetooth.hint')}</p>

    {#if editor.acting && bonded.length}
      <h4>{t('bluetooth.send.title')}</h4>
      <label class="row">
        <span>{t('bluetooth.send.file')}</span>
        <input bind:value={file} maxlength="40" placeholder="bericht.pdf" />
      </label>
      <ul>
        {#each bonded as d (d.id)}
          <li><span>{d.bluetooth?.name || d.name}</span><button type="button" class="link" onclick={() => send(d)}>{t(d.type === 'printer' ? 'bluetooth.send.print' : 'bluetooth.send.button')}</button></li>
        {/each}
      </ul>
      <p class="muted">{t('bluetooth.send.hint')}</p>
    {/if}
  </section>
{:else}
  <p class="muted">{t('bluetooth.offHint')}</p>
{/if}

<style>
  form {
    display: grid;
    gap: 6px;
    font-size: 0.85rem;
    padding-bottom: 8px;
  }
  .row {
    display: grid;
    grid-template-columns: 6.5rem minmax(0, 1fr);
    align-items: center;
    gap: 6px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .row input {
    font: inherit;
    padding: 4px 6px;
    min-width: 0;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  h4 {
    margin: 10px 0 4px;
    font-size: 0.8rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    font-size: 0.85rem;
  }
  .link {
    background: none;
    border: none;
    color: var(--accent, #4a9);
    cursor: pointer;
    font: inherit;
    padding: 0;
  }
  .muted {
    color: var(--muted);
    font-size: 0.75rem;
    margin: 4px 0;
  }
  .error {
    color: var(--danger);
    font-size: 0.75rem;
    margin: 0;
  }
</style>
