<script lang="ts">
  import { t } from '../../i18n';
  import type { DiffHunk } from '../reviewDiff';

  /**
   * Vergleich einer Abgabe mit dem Erwarteten, gelesen wie ein git diff: erfüllte Ziele als graue
   * Kontextzeilen, Abweichungen rot (−, abgegeben) und grün (+, erwartet). Ein Klick auf ein Ziel
   * wählt es in der Tabelle, damit sich die Punkte gleich korrigieren lassen.
   */
  let {
    hunks,
    active,
    withPoints,
    onpick,
    readonly = false,
  }: {
    hunks: DiffHunk[];
    active: string | null;
    withPoints: boolean;
    onpick?: (goal: string) => void;
    /** Für die Lernenden (freigegebenes Resultat): nur ansehen, nichts korrigieren. */
    readonly?: boolean;
  } = $props();

  let onlyChanges = $state(false);
  const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
  const visible = $derived(hunks.map((h) => ({ ...h, goals: onlyChanges ? h.goals.filter((g) => g.state !== 'ok' && g.state !== 'skipped') : h.goals })).filter((h) => h.goals.length));
  const sign = { same: ' ', del: '−', add: '+', note: '!' } as const;
</script>

<section class="diff" aria-label={t('review.diff.title')}>
  <header>
    <strong>{t('review.diff.title')}</strong>
    <span class="muted">{t(readonly ? 'review.diff.hintLearner' : 'review.diff.hint')}</span>
    <label class="only"><input type="checkbox" bind:checked={onlyChanges} />{t('review.diff.onlyChanges')}</label>
  </header>
  {#if visible.length === 0}
    <p class="muted none">{t('review.diff.none')}</p>
  {/if}
  {#each visible as hunk, h (h)}
    <div class="hunk">
      <div class="hunk-head">@@ {hunk.section ?? t('review.diff.all')}{withPoints ? ` · ${t('review.diff.points', { n: fmt(hunk.points), max: fmt(hunk.max) })}` : ''} @@</div>
      {#each hunk.goals as goal (goal.n)}
        <div class="goal {goal.state}" class:active={active === goal.id}>
          {#snippet head()}
            <span class="n">{goal.n}</span>
            <span class="mark" aria-hidden="true">{goal.state === 'ok' ? '✓' : goal.state === 'partial' ? '◐' : goal.state === 'check' ? '?' : goal.state === 'skipped' ? '–' : '✗'}</span>
            <span class="text">{goal.text}</span>
            {#if withPoints && goal.points !== null}<span class="pts">{fmt(goal.points)}/{fmt(goal.max)}</span>{/if}
          {/snippet}
          {#if readonly || !onpick}
            <div class="head static">{@render head()}</div>
          {:else}
            <button class="head" onclick={() => onpick(goal.id)} aria-current={active === goal.id ? 'true' : undefined}>{@render head()}</button>
          {/if}
          {#each goal.lines as line, l (l)}
            <div class="line {line.kind}">
              <span class="sign" aria-hidden="true">{sign[line.kind]}</span>
              <span class="content">{#each line.parts as part, p (p)}{#if part.hi}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</span>
            </div>
          {/each}
        </div>
      {/each}
    </div>
  {/each}
</section>

<style>
  .diff {
    margin-top: 0.75rem;
    border: 1px solid var(--a-line);
    border-radius: var(--a-radius-s);
    overflow: hidden;
    background: var(--surface);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--a-line);
  }
  .only {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .none {
    padding: 0.5rem 0.75rem;
    margin: 0;
  }
  .hunk-head {
    padding: 0.2rem 0.75rem;
    font-family: ui-monospace, 'Cascadia Mono', 'SF Mono', Consolas, monospace;
    font-size: 0.85em;
    color: var(--muted);
    background: var(--hover);
  }
  .goal {
    border-top: 1px solid var(--a-line);
  }
  .goal.active {
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .head {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    width: 100%;
    padding: 0.3rem 0.75rem;
    border: 0;
    border-radius: 0;
    background: none;
    color: inherit;
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  .head.static {
    cursor: default;
  }
  button.head:hover,
  .goal.active .head {
    background: var(--hover);
  }
  .n {
    min-width: 1.5rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .mark {
    width: 1rem;
    text-align: center;
  }
  .ok .mark {
    color: var(--a-ok);
  }
  .ok .text {
    color: var(--muted);
  }
  .failed .mark {
    color: var(--a-alert);
  }
  .partial .mark {
    color: var(--a-part);
  }
  .check .mark {
    color: var(--a-check);
  }
  .text {
    flex: 1;
  }
  .pts {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .line {
    display: flex;
    gap: 0.5rem;
    padding: 0.1rem 0.75rem 0.1rem 2.75rem;
    font-family: ui-monospace, 'Cascadia Mono', 'SF Mono', Consolas, monospace;
    font-size: 0.88em;
    overflow-wrap: anywhere;
  }
  .sign {
    width: 1ch;
    flex: none;
    font-weight: 700;
  }
  .content {
    white-space: pre-wrap;
  }
  .line.del {
    background: var(--a-alert-soft);
  }
  .line.del .sign {
    color: var(--a-alert);
  }
  .line.add {
    background: var(--a-ok-soft);
  }
  .line.add .sign {
    color: var(--a-ok);
  }
  .line.same {
    color: var(--muted);
  }
  .line.note {
    color: var(--a-check);
    font-family: inherit;
  }
  mark {
    color: inherit;
    border-radius: 3px;
    padding: 0 0.15em;
  }
  .del mark {
    background: color-mix(in srgb, var(--a-alert) 28%, transparent);
  }
  .add mark {
    background: color-mix(in srgb, var(--a-ok) 28%, transparent);
  }
  .same mark {
    background: none;
  }
</style>
