<script lang="ts">
  import { convert, costOf } from '../../core';
  import { t } from '../../i18n';
  import { simStore } from '../state/sim.svelte';
  import { command, keyLabel } from '../commands.svelte';
  import { adminToken } from '../state/admin.svelte';
  import { dialogs } from '../state/dialogs.svelte';
  import { editor } from '../state/editor.svelte';
  import { session } from '../state/session.svelte';
  import { examMode } from '../state/exam.svelte';
  import { embed } from '../state/embed.svelte';
  import { ui } from '../state/ui.svelte';
  import Icon from './Icon.svelte';

  /** Werkzeugleiste: die häufigsten Befehle als Symbole, rechts Modus, Kosten und Session. */
  const cost = $derived(ui.has('tool.costs') ? costOf(editor.topology).total : 0);
  const money = (chf: number) => new Intl.NumberFormat('de-CH', { maximumFractionDigits: 0 }).format(convert(chf, ui.currency));

  function tip(id: string): string {
    const c = command(id);
    if (!c) return '';
    return c.keys?.[0] ? `${c.label()} (${keyLabel(c.keys[0])})` : c.label();
  }

  function run(id: string) {
    command(id)?.run();
  }

  function enabled(id: string) {
    return command(id)?.enabled?.() ?? true;
  }

  function shown(id: string) {
    return command(id)?.visible?.() ?? true;
  }
</script>

<div class="toolbar" role="toolbar" aria-label={t('toolbar.label')}>
  <div class="group">
    <button class="icon" onclick={() => run('edit.undo')} disabled={!enabled('edit.undo')} title={tip('edit.undo')} aria-label={t('menu.edit.undo')}><Icon name="undo" /></button>
    <button class="icon" onclick={() => run('edit.redo')} disabled={!enabled('edit.redo')} title={tip('edit.redo')} aria-label={t('menu.edit.redo')}><Icon name="redo" /></button>
  </div>
  {#if !embed.lean}
    <div class="group">
      <input
        class="title"
        value={editor.topology.title ?? ''}
        maxlength="80"
        placeholder={t('save.placeholder')}
        aria-label={t('save.name')}
        title={t('save.nameHint')}
        onchange={(e) => editor.setTitle(e.currentTarget.value)}
        onkeydown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.currentTarget.value = editor.topology.title ?? '';
            e.currentTarget.blur();
          }
        }}
      />
    </div>
  {/if}
  <div class="group" role="radiogroup" aria-label={t('toolbar.tools')}>
    <button class="icon" role="radio" aria-checked={editor.tool === 'select'} onclick={() => editor.setTool('select')} title={tip('edit.select')} aria-label={t('menu.edit.select')}><Icon name="pointer" /></button>
    <button class="icon" role="radio" aria-checked={editor.tool === 'cable'} disabled={!editor.editable} onclick={() => run('edit.cable')} title={tip('edit.cable')} aria-label={t('menu.edit.cable')}>
      <Icon name="cable" />
    </button>
    {#if shown('edit.area')}
      <button class="icon" role="radio" aria-checked={editor.tool === 'area'} disabled={!editor.editable} onclick={() => run('edit.area')} title={tip('edit.area')} aria-label={t('menu.edit.area')}><Icon name="area" /></button>
    {/if}
  </div>
  <div class="group">
    <button class="icon" onclick={() => run('view.zoomOut')} title={tip('view.zoomOut')} aria-label={t('menu.view.zoomOut')}><Icon name="zoomOut" /></button>
    <span class="zoom" aria-live="polite">{Math.round(editor.view.scale * 100)} %</span>
    <button class="icon" onclick={() => run('view.zoomIn')} title={tip('view.zoomIn')} aria-label={t('menu.view.zoomIn')}><Icon name="zoomIn" /></button>
    <button class="icon" onclick={() => run('view.fit')} title={tip('view.fit')} aria-label={t('menu.view.fit')}><Icon name="fit" /></button>
  </div>
  <div class="group">
    {#if shown('view.rack')}
      <button class="icon" onclick={() => run('view.rack')} title={tip('view.rack')} aria-label={t('menu.view.rack')}><Icon name="rack" /></button>
    {/if}
    {#if shown('file.snapshots')}
      <button class="icon badge-host" onclick={() => run('file.snapshots')} title={tip('file.snapshots')} aria-label={t('menu.file.snapshots')}>
        <Icon name="snapshot" />
        {#if editor.snapshots.length}<span class="badge">{editor.snapshots.length}</span>{/if}
      </button>
    {/if}
    {#if shown('tool.ipcalc')}
      <button class="icon" onclick={() => run('tool.ipcalc')} title={tip('tool.ipcalc')} aria-label={t('menu.tool.ipcalc')}><Icon name="calc" /></button>
    {/if}
    {#if shown('sim.cli') && !embed.lean}
      <button class="icon" onclick={() => run('sim.cli')} disabled={!enabled('sim.cli')} title={tip('sim.cli')} aria-label={t('cli.open')}><Icon name="terminal" /></button>
    {/if}
    {#if shown('file.demos')}
      <button class="icon" onclick={() => run('file.demos')} title={tip('file.demos')} aria-label={t('menu.file.demos')}><Icon name="play" /></button>
    {/if}
    <button class="icon" onclick={() => run('help.help')} title={tip('help.help')} aria-label={t('menu.help.help')}><Icon name="help" /></button>
    {#if embed.lean}
      <button class="icon" onclick={() => run('help.about')} title={t('toolbar.about')} aria-label={t('toolbar.about')}><Icon name="book" /></button>
    {/if}
  </div>

  <span class="spacer"></span>

  {#if ui.has('tool.costs') && !embed.lean}
    <button class="chip cost" onclick={() => dialogs.show('costs')} title={t('costs.hint')}>
      <Icon name="coins" size={16} />
      {ui.currency} {money(cost)}
    </button>
  {/if}
  {#if ui.has('net.ipv6') || editor.ipMode !== 'ipv4'}
    <div class="ipmode" role="radiogroup" aria-label={t('ipMode.label')} title={t('ipMode.hint')} data-help="ipv6">
      {#each ['ipv4', 'dual', 'ipv6'] as const as mode (mode)}
        <button role="radio" aria-checked={editor.ipMode === mode} disabled={!editor.editable && editor.ipMode !== mode} onclick={() => editor.setIpMode(mode)} title={t(`ipMode.${mode}.hint`)}>{t(`ipMode.${mode}`)}</button>
      {/each}
    </div>
  {/if}
  {#if !embed.lean}
    <button class="chip" onclick={() => dialogs.show('features')} title={t('features.chipHint')}>
      <Icon name={ui.locked ? 'lock' : 'layers'} size={16} />
      {ui.profile === 'custom' ? t('profile.custom') : t(`profile.short.${ui.profile}`)}
    </button>
  {/if}
  {#if ui.online && !embed.lean}
    <button class="chip session" class:problem={!!session.problem} onclick={() => dialogs.show('session')} title={session.problem ? t(`session.problem.${session.problem}`) : t('session.buttonHint')}>
      {#if session.problem}<Icon name="warning" size="1.1em" inline />{/if}
      {session.code ? t('session.button', { code: session.code }) : t('session.buttonNone')}{#if session.classCode && !session.watching}&nbsp;· <Icon name="school" size="1.1em" inline /> {session.classLabel ?? t('session.inClass')}{/if}{#if session.site && !session.watching}&nbsp;· {t('verbund.seatN', { seat: session.site.seat })}{/if}
    </button>
    {#if session.classCode && session.code && !session.watching && !examMode.active}
      <button class="chip help" class:asked={session.help} aria-pressed={session.help} onclick={() => void session.requestHelp(!session.help)} title={t(session.help ? 'classLive.help.cancelHint' : 'classLive.help.askHint')}>
        <Icon name="hand" size="1.1em" inline /> {t(session.help ? 'classLive.help.asked' : 'classLive.help.ask')}
      </button>
    {/if}
  {/if}
  <!-- Schneller Weg in die Admin-Konsole. Sicher bleibt es, weil die Schaltfläche nur das Anmeldefenster öffnet:
       kein Passwort und kein Token im Browser-Speicher, in der Prüfung gesperrt, ohne Admin auf dem Server versteckt. -->
  {#if shown('tool.admin') && session.config?.admin}
    <button class="chip admin" class:signed={!!adminToken.value} disabled={!enabled('tool.admin')} onclick={() => run('tool.admin')} title="{t(adminToken.value ? 'admin.chipSigned' : 'admin.chipHint')} ({keyLabel('Alt+A')})">
      <Icon name="lock" size={16} />
      {t('admin.chip')}{#if adminToken.value}&nbsp;✓{/if}
    </button>
  {/if}
  <div class="modes" role="radiogroup" aria-label={t('mode.label')}>
    {#if ui.allowed('design')}
      <button role="radio" aria-checked={editor.mode === 'design'} onclick={() => editor.setMode('design')} title="{t('mode.design.hint')} ({keyLabel('M')})">
        <Icon name="pointer" size={15} />
        {t('mode.design')}
      </button>
    {/if}
    {#if ui.allowed('simulation')}
      <button role="radio" aria-checked={editor.mode === 'simulation'} onclick={() => editor.setMode('simulation')} title="{t('mode.simulation.hint')} ({keyLabel('M')})">
        <Icon name="play" size={15} />
        {t('mode.simulation')}
        {#if simStore.keepState}<span class="keep-badge" title={t('sim.keepStateHint')}><Icon name="lock" size={12} inline /> {t('sim.keepStateShort')}</span>{/if}
      </button>
    {/if}
  </div>
</div>

<style>
  .keep-badge {
    margin-left: 4px;
    padding: 0 6px;
    font-size: 0.72rem;
    font-weight: 700;
    color: #fff;
    background: #7c3aed;
    border-radius: 8px;
    white-space: nowrap;
  }
  .chip.help.asked {
    background: #c026d3;
    border-color: #c026d3;
    color: #fff;
  }
  .chip.problem {
    color: var(--danger);
    border-color: var(--danger);
  }
  .title {
    width: clamp(110px, 14vw, 200px);
    padding: 3px 8px;
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--text);
    background: transparent;
    border: 1px solid transparent;
    border-radius: 6px;
  }
  .title:hover,
  .title:focus {
    background: var(--surface);
    border-color: var(--border);
  }
  .toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 6px 10px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .group {
    display: flex;
    align-items: center;
    gap: 2px;
    padding-right: 10px;
    border-right: 1px solid var(--border);
  }
  .group:last-of-type {
    border-right: none;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 30px;
    padding: 0;
    border: 1px solid transparent;
    background: none;
    border-radius: 7px;
    color: var(--text);
    position: relative;
  }
  .icon:hover:not(:disabled) {
    background: var(--surface-2);
    border-color: var(--border);
  }
  .icon[aria-checked='true'] {
    background: var(--selected-soft);
    border-color: var(--accent);
    color: var(--accent);
  }
  .icon:disabled {
    opacity: 0.35;
  }
  .badge {
    position: absolute;
    top: -3px;
    right: -3px;
    min-width: 15px;
    height: 15px;
    padding: 0 3px;
    border-radius: 8px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 0.62rem;
    line-height: 15px;
  }
  .zoom {
    min-width: 4.5ch;
    text-align: center;
    font-size: 0.8rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .spacer {
    flex: 1;
  }
  .chip.admin.signed {
    border-color: var(--distribution);
    color: var(--distribution);
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 0.8rem;
    white-space: nowrap;
  }
  .ipmode {
    display: flex;
    border: 1px solid var(--border);
    border-radius: 999px;
    overflow: hidden;
  }
  .ipmode button {
    padding: 3px 9px;
    font-size: 0.75rem;
    border: none;
    border-radius: 0;
    background: transparent;
    white-space: nowrap;
  }
  .ipmode button[aria-checked='true'] {
    color: var(--on-accent);
    background: var(--accent);
    font-weight: 600;
  }
  .cost {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .session {
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  }
  .modes {
    display: flex;
    padding: 2px;
    gap: 2px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 9px;
  }
  .modes button {
    display: flex;
    align-items: center;
    gap: 6px;
    border: none;
    border-radius: 7px;
    padding: 5px 12px;
    background: none;
    font-weight: 600;
  }
  .modes button[aria-checked='true'] {
    background: var(--accent);
    color: var(--on-accent);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.2);
  }
</style>
