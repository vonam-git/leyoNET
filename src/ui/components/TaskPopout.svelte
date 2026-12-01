<script lang="ts">
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { ui } from '../state/ui.svelte';
  import TaskBody from './TaskBody.svelte';

  /**
   * Inhalt des losgelösten Aufgabenfensters (eigenes Browserfenster, siehe taskPopout.ts).
   * Dieselbe Aufgabe mit denselben Ergebnissen wie im Hauptfenster; hell/dunkel folgt dem Hauptfenster.
   */
  let { doc, onback }: { doc: Document; onback: () => void } = $props();
  const tasks = $derived(editor.tasks);

  $effect(() => {
    const root = doc.documentElement;
    if (ui.theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = ui.theme;
  });
  $effect(() => {
    doc.title = tasks ? `${tasks.title} – leyoNET` : `${t('tasks.window')} – leyoNET`;
  });
</script>

<div class="popout">
  <header>
    <span class="label">{t('tasks.window')}</span>
    <button onclick={onback} title={t('tasks.attachHint')}>⇤ {t('tasks.attach')}</button>
  </header>
  <main class="content">
    {#if tasks}
      <TaskBody {tasks} large />
    {:else}
      <p class="muted">{t('tasks.popoutEmpty')}</p>
    {/if}
  </main>
</div>

<style>
  .popout {
    display: flex;
    flex-direction: column;
    height: 100vh;
    background: var(--surface);
    color: var(--text);
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px 8px 20px;
    border-bottom: 1px solid var(--border);
    background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  }
  .label {
    flex: 1;
    font-weight: 600;
    font-size: 0.85rem;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .content {
    flex: 1;
    overflow: auto;
    padding: 18px 24px 24px;
  }
  .muted {
    color: var(--muted);
  }
</style>
