<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../../i18n';
  import { FACTORS, MAX_FACTOR, MAX_GROUPS, MAX_SEATS, MIN_FACTOR, nextGroup, totalSeats, workMinutes, type ExamPlan } from '../examPlan';

  /**
   * Teil des Formulars «Neue Prüfung»: Art (gemeinsamer Start oder Zeitfenster) und Gruppen
   * (z.B. Klassen) mit Platzzahl und Zeitfaktor. Platzzahl und Zeit stehen im Formular darum herum.
   */
  let { plan = $bindable(), seats, minutes }: { plan: ExamPlan; seats: number; minutes: number } = $props();

  function useGroups(on: boolean) {
    plan.groups = on ? [{ name: t('admin.plan.groupName', { n: 1 }), seats: Math.min(seats || 25, MAX_SEATS), factor: 1 }] : [];
  }
  function addGroup() {
    plan.groups = [...plan.groups, nextGroup(plan.groups, (n) => t('admin.plan.groupName', { n }))];
  }
  function removeGroup(i: number) {
    plan.groups = plan.groups.filter((_, j) => j !== i);
  }
</script>

<fieldset class="plan" data-help="webExam">
  <legend>{t('admin.plan.title')}</legend>
  <div class="modes" role="radiogroup" aria-label={t('admin.plan.mode')}>
    {#each ['together', 'window'] as const as mode (mode)}
      <label class="mode" class:on={plan.mode === mode}>
        <input type="radio" name="exam-mode" value={mode} checked={plan.mode === mode} onchange={() => (plan.mode = mode)} />
        <Icon name={mode === 'together' ? 'play' : 'clock'} size={18} />
        <span><strong>{t(`admin.plan.mode.${mode}`)}</strong><small>{t(`admin.plan.mode.${mode}Hint`)}</small></span>
      </label>
    {/each}
  </div>
  {#if plan.mode === 'window'}
    <div class="row">
      <label>{t('admin.plan.opensAt')}<input type="datetime-local" bind:value={plan.opensAt} required /></label>
      <label>{t('admin.plan.closesAt')}<input type="datetime-local" bind:value={plan.closesAt} required /></label>
    </div>
    <p class="muted small">{t('admin.plan.windowHint')}</p>
  {/if}

  <label class="check"><input type="checkbox" checked={plan.groups.length > 0} onchange={(e) => useGroups(e.currentTarget.checked)} /> {t('admin.plan.useGroups')}</label>
  {#if plan.groups.length}
    <table class="groups">
      <thead><tr><th>{t('admin.plan.group')}</th><th>{t('exam.seats')}</th><th>{t('admin.plan.factor')}</th><th>{t('admin.plan.time')}</th><th></th></tr></thead>
      <tbody>
        {#each plan.groups as g, i (i)}
          <tr>
            <td><input bind:value={g.name} maxlength="40" required aria-label={t('admin.plan.group')} /></td>
            <td><input type="number" min="1" max={MAX_SEATS} bind:value={g.seats} required aria-label={t('exam.seats')} /></td>
            <td>
              <input type="number" min={MIN_FACTOR} max={MAX_FACTOR} step="0.05" list="exam-factors" bind:value={g.factor} required aria-label={t('admin.plan.factor')} title={t('admin.plan.factorHint')} />
            </td>
            <td class="muted">{minutes ? t('admin.plan.minutes', { n: workMinutes(minutes, g.factor) }) : '–'}</td>
            <td><button type="button" class="quiet icon" onclick={() => removeGroup(i)} aria-label={`${t('inspector.delete')}: ${g.name}`} title={t('inspector.delete')}><Icon name="trash" size={16} /></button></td>
          </tr>
        {/each}
      </tbody>
    </table>
    <datalist id="exam-factors">{#each FACTORS as f (f)}<option value={f}></option>{/each}</datalist>
    <div class="row">
      <button type="button" onclick={addGroup} disabled={plan.groups.length >= MAX_GROUPS}><Icon name="plus" size={16} />{t('admin.plan.addGroup')}</button>
      <span class="muted small">{t('admin.plan.total', { n: totalSeats(plan, seats) })}</span>
    </div>
    <p class="muted small">{t('admin.plan.groupsHint')}</p>
  {/if}
</fieldset>

<style>
  .plan {
    display: grid;
    gap: 10px;
    border: 1px solid var(--border);
    border-radius: var(--a-radius-s, 8px);
    padding: 10px 14px 12px;
  }
  .plan legend {
    font-weight: 600;
    padding: 0 4px;
  }
  .modes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .mode {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    flex: 1 1 240px;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    cursor: pointer;
  }
  .mode.on {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .mode input {
    margin-top: 3px;
  }
  .mode span {
    display: grid;
    gap: 2px;
  }
  .mode small {
    color: var(--muted);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px 14px;
  }
  .row label {
    display: grid;
    gap: 4px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .groups input[type='number'] {
    width: 6em;
  }
  .groups td:first-child input {
    width: 100%;
    min-width: 10em;
  }
  .icon {
    min-width: 32px;
    padding: 0 8px;
  }
  .small {
    font-size: 0.85rem;
  }
  p {
    margin: 0;
  }
</style>
