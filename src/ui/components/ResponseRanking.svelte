<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../../i18n';
  import { mmss, rankResponses, type RankEntry } from '../../core';

  /**
   * Rangliste der Abwehr-Einsätze einer Klasse (Admin-Konsole und Verbund-Dashboard).
   * Nur Platzname bzw. Session-Code, Punkte und Dauer: keine Personendaten.
   */
  let { entries, limit = 0, dark = false, title = '' }: { entries: RankEntry[]; limit?: number; dark?: boolean; title?: string } = $props();
  const ranked = $derived(rankResponses(entries));
  const shown = $derived(limit > 0 ? ranked.slice(0, limit) : ranked);
</script>

{#if ranked.length}
  <section class="ranking" class:dark aria-label={title || t('response.ranking.title')} data-help="response">
    <h4><Icon name={title ? 'wrench' : 'alert'} size="1.1em" inline /> {title || t('response.ranking.title')} <span class="n">{t('response.ranking.count', { n: ranked.length })}</span></h4>
    <ol>
      {#each shown as e (e.name)}
        <li class:top={e.rank <= 3}>
          <span class="rank">{#if e.rank <= 3}<span class="medal m{e.rank}" title="{e.rank}."><Icon name="trophy" size="1.1em" inline /></span>{:else}{e.rank}.{/if}</span>
          <span class="name">{e.name}</span>
          <span class="score">{t('response.ranking.points', { n: e.score })}</span>
          <span class="time">{mmss(e.ms)}</span>
        </li>
      {/each}
    </ol>
    {#if shown.length < ranked.length}<p class="more">{t('response.ranking.more', { n: ranked.length - shown.length })}</p>{/if}
  </section>
{/if}

<style>
  .ranking {
    margin: 10px 0;
    padding: 8px 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface);
  }
  .ranking.dark {
    margin: 0;
    color: #e2e8f0;
    border-color: rgba(148, 163, 184, 0.35);
    background: rgba(15, 23, 42, 0.85);
  }
  h4 {
    margin: 0 0 6px;
    font-size: 0.9rem;
  }
  .n {
    font-weight: normal;
    opacity: 0.7;
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: 2.2em 1fr auto 3.5em;
    gap: 8px;
    align-items: baseline;
    padding: 2px 0;
  }
  li.top .name {
    font-weight: bold;
  }
  .rank {
    text-align: center;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .score {
    font-variant-numeric: tabular-nums;
  }
  .time {
    font-family: 'Courier New', Courier, monospace;
    text-align: right;
    opacity: 0.75;
  }
  .more {
    margin: 4px 0 0;
    font-size: 0.8rem;
    opacity: 0.7;
  }
  .medal.m1 {
    color: #d4a106;
  }
  .medal.m2 {
    color: #8a96a3;
  }
  .medal.m3 {
    color: #b0703a;
  }
</style>
