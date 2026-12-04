<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../../i18n';
  import { INCIDENT_ICONS } from '../../core';
  import { session } from '../state/session.svelte';
  import { editor } from '../state/editor.svelte';
  import { examMode } from '../state/exam.svelte';
  import { drill } from '../state/drill.svelte';

  /** Lernende: Die Lehrperson hat ein Sicherheits-Szenario gestartet. Welcher Angriff es ist, finden sie selbst heraus. */
  // Läuft der Abwehr-Einsatz zum Angriff der Klasse, sagt die Karte dasselbe; das Banner nur, wenn sie eingeklappt ist.
  const shown = $derived(!!session.attack && !session.watching && !examMode.active && !(drill.active && drill.source === 'class' && !drill.minimized));
  const effect = $derived(session.attackEffect);
  /** Physischer Vorfall (Brand usw.): bleibt stehen, bis die Lernenden ihn wegklicken. */
  // Läuft der Einsatz zum Vorfall, übernimmt die Karte (sie nennt die Geräte erst nach dem Erkennen).
  const incident = $derived(!session.watching && !examMode.active && !(drill.active && drill.mode === 'incident') ? session.incident : null);
  const names = $derived(incident ? incident.victims.join(', ') : '');
</script>

{#if incident}
  <div class="attack incident" role="alert">
    <strong><Icon name={INCIDENT_ICONS[incident.kind]} size="1.1em" inline /> {t(`incident.${incident.kind}.title`)}</strong>
    <span>{incident.victims.length ? t(`incident.${incident.kind}.text`, { names, n: incident.victims.length }) : t('incident.none')}</span>
    <button onclick={() => (session.incident = null)}>{t('incident.dismiss')}</button>
    {#if incident.victims.length}<span class="tip">{t(`incident.${incident.kind}.tip`)}</span>{/if}
  </div>
{/if}

{#if shown}
  <div class="attack" class:done={effect === 'blocked'} role="status">
    <strong><Icon name={effect === 'blocked' ? 'shield' : 'warning'} size="1.1em" inline /> {t(effect === 'blocked' ? 'attack.banner.blocked' : effect === 'noTarget' ? 'attack.banner.noTarget' : 'attack.banner.running')}</strong>
    <span>{t(effect === 'blocked' ? 'attack.banner.blockedHint' : effect === 'noTarget' ? 'attack.banner.noTargetHint' : 'attack.banner.runningHint')}</span>
    {#if effect !== 'blocked' && editor.mode === 'design'}<button onclick={() => editor.setMode('simulation')}>{t('attack.banner.look')}</button>{/if}
  </div>
{/if}

<style>
  .attack {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 6px 14px;
    font-size: 0.85rem;
    color: #fff;
    background: #8f1d24;
    border-bottom: 1px solid #6d141a;
  }
  .incident {
    background: #7a2e0b;
    border-color: #5c2208;
  }
  .tip {
    flex-basis: 100%;
    opacity: 0.9;
    font-size: 0.8rem;
  }
  .attack.done {
    background: #136a3c;
    border-color: #0e5430;
  }
  strong {
    font-family: 'Courier New', Courier, monospace;
  }
  button {
    margin-left: auto;
    min-height: 0;
    padding: 2px 10px;
  }
</style>
