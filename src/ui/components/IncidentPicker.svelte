<script lang="ts">
  import { INCIDENT_ICONS, INCIDENT_KINDS, MAX_INCIDENT_COUNT, type IncidentKind } from '../../core';
  import { t } from '../../i18n';

  /**
   * Physischen Vorfall wählen (Art und höchstens so viele Geräte) und auslösen. Steht bei jedem
   * Platz in der Session-Liste und oben in der Ansicht eines Platzes. Die Rückfrage stellt, wer
   * den Vorfall auslöst (onfire), weil nur er weiss, wie viele Sessions es trifft.
   */
  let {
    onfire,
    busy = false,
    compact = false,
    label,
  }: { onfire: (kind: IncidentKind, count: number) => void | Promise<void>; busy?: boolean; compact?: boolean; label?: string } = $props();

  let kind = $state<IncidentKind>('fire');
  let count = $state(2);
  const n = $derived(Math.min(MAX_INCIDENT_COUNT, Math.max(1, Math.round(Number(count) || 1))));
</script>

<span class="picker" class:compact>
  <select bind:value={kind} aria-label={t('incident.admin.kind')} title={t(`incident.${kind}.hint`)}>
    {#each INCIDENT_KINDS as k (k)}<option value={k}>{INCIDENT_ICONS[k]} {t(`incident.${k}.name`)}</option>{/each}
  </select>
  <label class="count" title={t('incident.admin.countHint')}>{t('incident.admin.count')} <input type="number" min="1" max={MAX_INCIDENT_COUNT} bind:value={count} /></label>
  <button class="danger" disabled={busy} onclick={() => onfire(kind, n)} title={t(`incident.${kind}.hint`)}>{label ?? t('incident.admin.fire')}</button>
</span>

<style>
  .picker {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  select {
    width: auto;
    max-width: 100%;
    min-width: 0;
  }
  .count {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }
  input {
    width: 4.2em;
  }
  .compact select,
  .compact input,
  .compact button {
    min-height: 0;
    padding-top: 2px;
    padding-bottom: 2px;
  }
</style>
