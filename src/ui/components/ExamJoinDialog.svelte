<script lang="ts">
  import Icon from './Icon.svelte';
  import { codeInput } from '../codeInput';
  import { locale, t } from '../../i18n';
  import { applyExamJoin, ensureProjectFeatures } from '../actions';
  import { editor } from '../state/editor.svelte';
  import { examMode } from '../state/exam.svelte';
  import { ApiError, session } from '../state/session.svelte';
  import Modal from './Modal.svelte';
  import ExamResultView from './ExamResultView.svelte';
  import type { ExamResult } from '../reviewDiff';

  /**
   * Webversion: Prüfung mit dem Platz-Code beitreten, den die Lehrperson verteilt.
   * Vor der Freigabe wartet der Dialog; danach startet die Person selbst («Prüfung starten», ab dann
   * läuft ihre Zeit). Dann öffnet sich die Aufgabe des Platzes (oder der zuletzt gespeicherte Stand).
   */
  let { onclose }: { onclose: () => void } = $props();
  let code = $state('');
  let busy = $state(false);
  let waiting = $state<{ title: string; opensAt?: number } | null>(null);
  /** Freigegeben, noch nicht gestartet: Titel, Arbeitszeit, starten bis. */
  let ready = $state<{ title: string; minutes: number; closesAt?: number } | null>(null);
  const when = (ms: number) => new Date(ms).toLocaleString(locale() === 'en' ? 'en-GB' : 'de-CH', { dateStyle: 'short', timeStyle: 'short' });
  let message = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Freigegebenes Resultat (nach der Prüfung mit dem Platz-Code). */
  let result = $state.raw<ExamResult | null>(null);

  async function showResult() {
    clearTimeout(timer);
    busy = true;
    message = null;
    waiting = null;
    try {
      result = await session.examResult(code);
    } catch (error) {
      const c = error instanceof ApiError ? error.code : 'other';
      message = t(`exam.result.error.${['unknownSeat', 'noResult', 'rateLimited', 'offline'].includes(c) ? c : 'other'}`);
    } finally {
      busy = false;
    }
  }

  $effect(() => () => clearTimeout(timer));

  async function join(event?: SubmitEvent, start = false) {
    event?.preventDefault();
    clearTimeout(timer);
    busy = true;
    message = null;
    try {
      const data = await session.joinExam(code, start);
      if (data.exam.state === 'ready') {
        waiting = null;
        ready = { title: data.exam.title, minutes: data.exam.minutes ?? 0, ...(data.exam.closesAt ? { closesAt: data.exam.closesAt } : {}) };
        return;
      }
      ready = null;
      if (data.exam.state === 'waiting') {
        waiting = { title: data.exam.title, ...(data.exam.opensAt ? { opensAt: data.exam.opensAt } : {}) };
        // Alle 5 Sekunden nachfragen, bis die Lehrperson startet.
        timer = setTimeout(() => void join(), 5000);
        return;
      }
      waiting = null;
      const result = applyExamJoin(data, code);
      if (result !== 'ok') {
        message = t(result === 'closed' ? 'exam.join.closed' : 'exam.join.invalid');
        return;
      }
      const tasks = editor.tasks!;
      ensureProjectFeatures(t(data.fresh ? 'exam.join.started' : 'exam.join.resumed', { title: tasks.title, seat: data.exam.seat }));
      onclose();
    } catch (error) {
      const c = error instanceof ApiError ? error.code : 'other';
      message = t(`exam.join.error.${['unknownSeat', 'rateLimited', 'offline', 'seatInUse', 'sebRequired'].includes(c) ? c : 'other'}`);
      waiting = null;
      ready = null;
    } finally {
      busy = false;
    }
  }
</script>

<Modal title={result ? t('exam.result.title') : t('exam.join.title')} {onclose} width={result ? 900 : 460}>
  {#if result}
    <ExamResultView {result} />
  {:else}
  <form id="exam-join" onsubmit={join}>
    <p class="muted">{t('exam.join.hint')}</p>
    <label for="seat-code">{t('exam.join.code')}</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input id="seat-code" bind:value={code} oninput={() => (ready = null)} placeholder="ABCD-2345" maxlength="14" use:codeInput autocomplete="off" spellcheck="false" autofocus />
    {#if waiting}<p class="wait" role="status"><Icon name="hourglass" size="1.1em" inline /> {waiting.opensAt
      ? t('exam.join.waitingWindow', { title: waiting.title, time: new Date(waiting.opensAt).toLocaleString(locale() === 'en' ? 'en-GB' : 'de-CH', { dateStyle: 'short', timeStyle: 'short' }) })
      : t('exam.join.waiting', { title: waiting.title })}</p>{/if}
    {#if ready}
      <div class="ready" role="status">
        <strong>{t('exam.join.ready', { title: ready.title })}</strong>
        <span>{ready.minutes ? t('exam.join.readyTime', { n: ready.minutes }) : t('exam.join.readyNoLimit')}</span>
        {#if ready.closesAt}<span class="muted">{t('exam.join.readyUntil', { time: when(ready.closesAt) })}</span>{/if}
      </div>
    {/if}
    {#if message}<p class="error" role="alert">{message}</p>{/if}
  </form>
  {/if}
  {#snippet actions()}
    {#if result}
      <button onclick={() => (result = null)}>{t('exam.result.back')}</button>
    {:else}
      <button onclick={showResult} disabled={busy || code.trim().length < 8} title={t('exam.result.hint')}>{t('exam.result.show')}</button>
      {#if ready}
        <button class="primary" disabled={busy} onclick={() => join(undefined, true)}><Icon name="play" size={16} />{t('exam.join.start')}</button>
      {:else}
        <button type="submit" form="exam-join" class="primary" disabled={busy || code.trim().length < 8}>{t('exam.join.join')}</button>
      {/if}
    {/if}
  {/snippet}
</Modal>

<style>
  form {
    display: grid;
    gap: 8px;
  }
  label {
    font-weight: 600;
  }
  input {
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
    font-size: 1.2rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .muted {
    color: var(--muted);
    font-size: 0.85rem;
    margin: 0;
  }
  .wait {
    margin: 0;
  }
  .ready {
    display: grid;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid var(--accent);
    border-radius: 6px;
  }
  .error {
    color: var(--danger);
    margin: 0;
  }
  .primary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent);
  }
</style>
