<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../../i18n';
  import { drill, STRIDE_OPTIONS } from '../state/drill.svelte';
  import { editor } from '../state/editor.svelte';
  import { examMode } from '../state/exam.svelte';
  import { session } from '../state/session.svelte';
  import type { AttackKind } from '../../core';

  /**
   * Abwehr-Einsatz: Karte mit Zeitmesser. Erkennen (Spuren lesen, Art und Herkunft),
   * Eindämmen (Massnahme wählen oder selbst einrichten), Bericht (STRIDE, Zeitleiste, Punkte).
   * Physischer Vorfall: betroffene Geräte finden, wiederherstellen (Backup oder von Hand), Bericht.
   */
  const shown = $derived(drill.active && !session.watching && !examMode.active);
  let now = $state(Date.now());
  $effect(() => {
    if (!shown || drill.phase === 'done') return;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });
  const elapsed = $derived(Math.max(0, Math.round(((drill.finished || now) - drill.started) / 1000)));
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const steps = ['detect', 'contain', 'report'] as const;
  const incident = $derived(drill.mode === 'incident' ? drill.incident : null);
  const stepName = (s: (typeof steps)[number]) => (s === 'contain' && incident ? 'recover' : s);
  const what = $derived(incident ? t(`incident.${incident.kind}.title`) : t(`attack.kind.${drill.kind}`));
  const stepIndex = $derived(drill.phase === 'done' ? 3 : steps.indexOf(drill.phase as (typeof steps)[number]));

  /** Parameter, die selbst Übersetzungsschlüssel sind (Angriff, Massnahme, Begründung). */
  function text(e: { key: string; params?: Record<string, string | number> }): string {
    const p = Object.fromEntries(Object.entries(e.params ?? {}).map(([k, v]) => [k, ['kind', 'measure', 'why'].includes(k) ? t(String(v)) : v]));
    return t(e.key, p);
  }

  async function again() {
    if (!(await drill.startTraining())) editor.notify(t('response.noTarget'), 'error');
  }
</script>

{#if shown}
  <aside class="card" class:min={drill.minimized} class:done={drill.phase === 'done'} aria-label={t('response.title')}>
    <header>
      <strong><Icon name="alert" size="1.1em" inline /> {t('response.title')}</strong>
      {#if drill.phase !== 'waiting'}<span class="clock" aria-label={t('response.time')}>{clock(elapsed)}</span>{/if}
      <button class="icon" onclick={() => (drill.minimized = !drill.minimized)} aria-label={t(drill.minimized ? 'response.expand' : 'response.minimize')} title={t(drill.minimized ? 'response.expand' : 'response.minimize')}>{drill.minimized ? '▢' : '–'}</button>
      {#if drill.source === 'training' || drill.phase === 'done' || drill.phase === 'waiting'}<button class="icon" onclick={() => drill.close()} aria-label={t('response.close')} title={t('response.close')}>✕</button>{/if}
    </header>
    {#if !drill.minimized}
      {#if drill.phase !== 'loading' && drill.phase !== 'waiting'}
        <ol class="steps">
          {#each steps as s, i (s)}<li class:now={i === stepIndex} class:ok={i < stepIndex}>{i + 1}. {t(`response.step.${stepName(s)}`)}</li>{/each}
        </ol>
      {/if}

      {#if drill.phase === 'loading'}
        <p class="busy">{t('response.loading')}</p>
      {:else if drill.phase === 'waiting'}
        <p class="lead">{t('response.waiting')}</p>
      {:else if drill.phase === 'detect' && incident}
        <p class="lead">{t('response.incident.lead', { kind: what })}</p>
        <p class="tip">{t(`incident.${incident.kind}.tip`)} {t('response.incident.lookHint')}</p>
        <h4>{t('response.incident.whichDevices')}</h4>
        <div class="choices">
          {#each drill.victimOptions as name (name)}
            <button class:picked={drill.picked.includes(name)} aria-pressed={drill.picked.includes(name)} onclick={() => drill.togglePick(name)}>{name}</button>
          {/each}
        </div>
        <div class="actions"><button class="primary" disabled={!drill.picked.length} onclick={() => drill.answerVictims()}>{t('response.incident.confirm')}</button></div>
      {:else if drill.phase === 'contain' && incident}
        <p class="lead">{t('response.incident.recoverLead', { names: incident.victims.join(', ') })}</p>
        <div class="choices measures">
          {#each drill.recoveryMeasures as m (m)}
            <button disabled={drill.busy || editor.viewOnly} onclick={() => drill.tryRecovery(m)}>{t(`response.recover.${m}.name`)}</button>
          {/each}
        </div>
        {#if drill.recovery}<p class="tip">{t('response.incident.progress', { done: drill.recovery.done.length, n: incident.victims.length })}</p>{/if}
        <p class="tip">{t('response.incident.selfTip')}</p>
      {:else if drill.phase === 'detect' && drill.drill}
        <p class="lead">{t(drill.source === 'class' ? 'response.leadClass' : 'response.leadTraining')}</p>
        <h4>{t('response.evidence')}</h4>
        <ul class="evidence">
          {#each drill.drill.evidence as e, i (i)}
            <li>{#if e.device}<b>{e.device}</b> <span class="time">{(e.time / 1000).toFixed(1)} s</span> {:else}<Icon name="message" size="1.1em" inline /> {/if}{text(e)}</li>
          {/each}
        </ul>
        <p class="tip">{t('response.lookYourself')}{#if editor.mode === 'design'} <button class="link" onclick={() => editor.setMode('simulation')}>{t('response.toSimulation')}</button>{/if}</p>
        <h4>{t('response.whichAttack')}</h4>
        <div class="choices">
          {#each drill.drill.options as k (k)}
            <button class:right={drill.answer.kind === k} disabled={!!drill.answer.kind} onclick={() => drill.answerDetect(k as AttackKind)}>{t(`attack.kind.${k}`)}</button>
          {/each}
        </div>
        <h4>{t('response.whereFrom')}</h4>
        <div class="choices">
          {#each ['inside', 'outside'] as const as o (o)}
            <button class:right={drill.answer.origin === o} disabled={!!drill.answer.origin} onclick={() => drill.answerDetect(undefined, o)}>{t(`response.origin.${o}`)}</button>
          {/each}
        </div>
      {:else if drill.phase === 'contain'}
        <p class="lead">{t('response.containLead', { kind: t(`attack.kind.${drill.kind}`) })}</p>
        <div class="choices measures">
          {#each drill.measures as m (m)}
            <button disabled={drill.busy || editor.viewOnly} onclick={() => void drill.tryMeasure(m)}>{t(`response.measure.${m}.name`)}</button>
          {/each}
        </div>
        {#if drill.busy}<p class="busy">{t('response.checking')}</p>{/if}
        <p class="tip">{t('response.selfTip')}</p>
      {:else if drill.phase === 'report'}
        <p class="lead">{t(incident ? 'response.reportLeadIncident' : 'response.reportLead')}</p>
        <h4>{t(incident ? 'response.whichStrideIncident' : 'response.whichStride')}</h4>
        <div class="choices">
          {#each STRIDE_OPTIONS as o (o)}<button onclick={() => drill.answerStride(o)}>{o}</button>{/each}
        </div>
      {:else if drill.phase === 'done'}
        <p class="score"><span class="stars" aria-label={t('response.stars', { n: drill.stars })}>{'★'.repeat(drill.stars)}<i>{'★'.repeat(3 - drill.stars)}</i></span> {t('response.points', { n: drill.score })}</p>
        <p class="lead">{t(incident ? 'response.summaryIncident' : 'response.summary', { kind: what, time: clock(elapsed), wrong: drill.wrong.detect + drill.wrong.measure + drill.wrong.stride })}{#if drill.self} {t('response.selfBonus')}{/if}</p>
        <h4>{t('response.timeline')}</h4>
        <ol class="timeline">
          {#each drill.timeline as e, i (i)}<li><span class="time">{clock(Math.round(e.ms / 1000))}</span> {text(e)}</li>{/each}
        </ol>
        <p class="tip">{t(incident ? `response.learn.incident.${incident.kind}` : `response.learn.${drill.kind}`)}</p>
        <div class="actions">
          {#if drill.source === 'training' && !incident}<button onclick={() => void again()}>{t('response.again')}</button>{:else}<span class="tip">{t('response.sent')}</span>{/if}
          <button class="primary" onclick={() => drill.close()}>{t('response.close')}</button>
        </div>
      {/if}

      {#if drill.feedback}
        <p class="feedback" class:good={drill.feedback.ok} role="status">{text(drill.feedback)}</p>
      {/if}
    {/if}
  </aside>
{/if}

<style>
  .card {
    position: absolute;
    top: 8px;
    right: 12px;
    z-index: 30;
    width: min(380px, calc(100% - 24px));
    max-height: calc(100% - 16px);
    overflow: auto;
    background: var(--surface);
    color: var(--text);
    border: 2px solid #8f1d24;
    border-radius: 8px;
    box-shadow: var(--shadow);
    font-size: 0.85rem;
  }
  .card.done {
    border-color: #136a3c;
  }
  header {
    position: sticky;
    top: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    color: #fff;
    background: #8f1d24;
  }
  .done header {
    background: #136a3c;
  }
  header strong {
    flex: 1;
  }
  .clock {
    font-family: 'Courier New', Courier, monospace;
    font-size: 1rem;
    font-weight: bold;
  }
  .icon {
    min-height: 0;
    padding: 0 8px;
    color: #fff;
    background: transparent;
    border: 1px solid rgba(255, 255, 255, 0.6);
  }
  .steps {
    display: flex;
    gap: 6px;
    margin: 0;
    padding: 8px 10px 0;
    list-style: none;
    color: var(--muted);
  }
  .steps li {
    flex: 1;
    padding: 2px 4px;
    text-align: center;
    border-bottom: 3px solid var(--border);
  }
  .steps li.now {
    color: var(--text);
    font-weight: bold;
    border-color: #8f1d24;
  }
  .steps li.ok {
    border-color: #136a3c;
  }
  aside > p,
  aside > h4,
  aside > ul,
  aside > ol.timeline,
  aside > div {
    margin: 8px 10px;
  }
  h4 {
    margin-bottom: 4px;
    font-size: 0.85rem;
  }
  .evidence,
  .timeline {
    padding-left: 18px;
  }
  .evidence li,
  .timeline li {
    margin: 3px 0;
  }
  .time {
    color: var(--muted);
    font-family: 'Courier New', Courier, monospace;
    font-size: 0.75rem;
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .choices button {
    min-height: 0;
    padding: 4px 10px;
  }
  .measures button {
    flex: 1 1 45%;
  }
  .choices button.picked {
    color: #fff;
    background: var(--accent, #2b6cb0);
    border-color: var(--accent, #2b6cb0);
  }
  .choices button.right {
    color: #fff;
    background: #136a3c;
    border-color: #136a3c;
    opacity: 1;
  }
  .tip,
  .busy {
    color: var(--muted);
    font-size: 0.8rem;
  }
  .link {
    min-height: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
  }
  .feedback {
    padding: 6px 8px;
    border-radius: 4px;
    background: var(--warning-soft);
    color: #6d141a;
  }
  .feedback.good {
    background: #dff3e6;
    color: #0e5430;
  }
  .score {
    font-size: 1.2rem;
    font-weight: bold;
  }
  .stars {
    color: #c98a00;
  }
  .stars i {
    font-style: normal;
    color: var(--border);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
  }
</style>
