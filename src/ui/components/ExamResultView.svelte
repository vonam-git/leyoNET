<script lang="ts">
  import { locale, t } from '../../i18n';
  import '../admin.css';
  import type { ExamResult } from '../reviewDiff';
  import ReviewDiff from './ReviewDiff.svelte';

  /**
   * Freigegebenes Resultat einer Prüfung, wie es die Lernenden mit ihrem Platz-Code sehen:
   * Punkte, Note, Bemerkung der Lehrperson und die Bewertung je Ziel (mit Lösung, falls so freigegeben).
   */
  let { result }: { result: ExamResult } = $props();
  const r = $derived(result.report);
  const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
  const date = $derived(new Date(result.released).toLocaleString(locale() === 'en' ? 'en-GB' : 'de-CH', { dateStyle: 'short', timeStyle: 'short' }));
</script>

<div class="admin-look result">
  <p class="muted">{t('exam.result.meta', { title: result.title, seat: result.seat, date })}</p>
  <div class="figures">
    {#if r.grade !== undefined}<div class="fig"><span class="num" class:low={r.grade < 4}>{r.grade.toFixed(1)}</span><span class="lbl">{t('review.grade')}</span></div>{/if}
    <div class="fig"><span class="num">{fmt(r.points)}/{fmt(r.max)}</span><span class="lbl">{t('review.points')}</span></div>
  </div>
  {#if r.comment}
    <div class="comment"><strong>{t('exam.result.comment')}</strong><p>{r.comment}</p></div>
  {/if}
  {#if r.hunks?.length}
    <h4>{t('exam.result.goals')}</h4>
    <ReviewDiff hunks={r.hunks} active={null} withPoints={true} readonly />
  {/if}
</div>

<style>
  .result {
    display: grid;
    gap: 10px;
    font-size: 0.92rem;
  }
  .muted {
    color: var(--muted);
    margin: 0;
  }
  h4 {
    margin: 4px 0 0;
  }
  .figures {
    display: flex;
    gap: 24px;
  }
  .fig {
    display: grid;
  }
  .num {
    font-size: 1.6rem;
    font-weight: 700;
    color: var(--a-ok);
  }
  .num.low {
    color: var(--a-alert);
  }
  .lbl {
    color: var(--muted);
    font-size: 0.8rem;
  }
  .comment {
    border-left: 4px solid var(--accent);
    padding: 4px 10px;
    background: var(--hover);
  }
  .comment p {
    margin: 4px 0 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
