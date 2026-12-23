<script lang="ts">
  import { untrack } from 'svelte';
  import { DraftSync } from '../draftSync';
  import { canBle, bluetoothSignal, type Device } from '../../core';
  import { t } from '../../i18n';
  import { autosave } from '../autosave';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /** Bluetooth Low Energy eines Geräts: ein/aus und angezeigter Name. */
  let { device }: { device: Device } = $props();

  let on = $state(false);
  let name = $state('');
  let error = $state<string | null>(null);

  const sync = new DraftSync<{ on: boolean; name: string }>();
  $effect(() => {
    const next = { on: !!device.ble?.on, name: device.ble?.name ?? '' };
    const id = device.id;
    untrack(() => {
      const r = sync.sync(id, { on, name }, next);
      on = r.draft.on;
      name = r.draft.name;
      if (r.changed) error = null;
    });
  });

  const isCentral = $derived(device.type !== 'sensor');

  /** BLE-Sensoren in Reichweite dieser Zentrale. */
  const sensors = $derived(
    editor.topology.devices.filter((d) => d.id !== device.id && d.type === 'sensor' && d.ble?.on && bluetoothSignal(device, d) > 0),
  );

  function save(quiet: boolean): boolean {
    const failure = editor.setBle(device.id, on || name.trim() ? { on, name: name.trim() || undefined } : null);
    if (failure) {
      if (!quiet) error = t(`error.${failure.code}`, failure.params);
      return false;
    }
    error = null;
    return true;
  }

  function read(sensor: Device) {
    simStore.runCommand(device.id, `ble read ${sensor.name}`);
  }

  function notify(sensor: Device) {
    simStore.runCommand(device.id, `ble notify ${sensor.name}`);
  }
</script>

<h3>{t('ble.title')}</h3>
<form use:autosave={save} onsubmit={(e) => (e.preventDefault(), save(false))}>
  <label class="check">
    <input type="checkbox" bind:checked={on} />
    <span>{t('ble.on')}</span>
  </label>
  <label class="row">
    <span>{t('ble.name')}</span>
    <input bind:value={name} maxlength="40" placeholder={device.name} />
  </label>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</form>

{#if on}
  {#if device.type === 'sensor'}
    <p class="muted">{t('ble.sensorHint')}</p>
  {:else if isCentral}
    <h4>{t('ble.sensors')}</h4>
    {#if sensors.length}
      <ul>
        {#each sensors as d (d.id)}
          <li>
            <span>{d.ble?.name || d.name}</span>
            {#if editor.acting}
              <span class="actions">
                <button type="button" class="link" onclick={() => read(d)}>{t('ble.read')}</button>
                <button type="button" class="link" onclick={() => notify(d)}>{t('ble.notify')}</button>
              </span>
            {/if}
          </li>
        {/each}
      </ul>
      {#if editor.acting}<p class="muted">{t('ble.readHint')}</p>{:else}<p class="muted">{t('ble.actHint')}</p>{/if}
    {:else}
      <p class="muted">{t('ble.noSensors')}</p>
    {/if}
  {/if}
{:else}
  <p class="muted">{t('ble.offHint')}</p>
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
  .actions {
    display: flex;
    gap: 10px;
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
