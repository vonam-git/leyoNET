<script lang="ts">
  import { canProtect, setPhysicalProtection, PROTECTIONS, type Device, type Protection } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /** Physischer Schutz vor Vorfällen: USB-Sperre, Überspannungsschutz/USV, Festplattenverschlüsselung. */
  let { device }: { device: Device } = $props();
  let error = $state<string | null>(null);
  const measures = $derived(PROTECTIONS.filter((m) => canProtect(device.type, m)));

  function toggle(measure: Protection, on: boolean) {
    const result = setPhysicalProtection(editor.topology, device.id, measure, on);
    error = result.ok ? null : t(`error.${result.error.code}`);
    if (result.ok) editor.applyConfig(result.value);
  }
</script>

{#if measures.length}
  <div class="protect" data-help="incidents">
    <h3>{t('protect.title')}</h3>
    {#each measures as measure (measure)}
      <label class:on={device[measure]}>
        <input type="checkbox" checked={!!device[measure]} disabled={!editor.editable} onchange={(e) => toggle(measure, e.currentTarget.checked)} />
        <span><b>{t(`protect.${measure}`)}</b><small>{t(`protect.${measure}.hint`)}</small></span>
      </label>
    {/each}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </div>
{/if}

<style>
  .protect {
    margin-top: 14px;
  }
  h3 {
    margin: 0 0 8px;
  }
  label {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    padding: 7px 9px;
    margin-bottom: 6px;
    border: 1px solid var(--border);
    border-radius: 7px;
    cursor: pointer;
  }
  label.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  input {
    margin-top: 2px;
  }
  span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  small {
    color: var(--muted);
  }
  .error {
    color: var(--danger, #c0392b);
    margin: 4px 0 0;
  }
</style>
