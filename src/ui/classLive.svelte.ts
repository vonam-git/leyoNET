import { untrack } from 'svelte';
import { applyIncident, attackEffect, evaluateTasks } from '../core';
import { t } from '../i18n';
import { editor } from './state/editor.svelte';
import { examMode } from './state/exam.svelte';
import { session } from './state/session.svelte';
import { showcase } from './state/showcase.svelte';
import { simStore } from './state/sim.svelte';
import { progressOf, taskView } from './state/taskView.svelte';
import { verbund } from './state/verbund.svelte';
import { drill } from './state/drill.svelte';
import { ui } from './state/ui.svelte';

/**
 * Klassen im Unterricht (Webversion):
 * - Fortschritt der Lernenden wird von selbst bestimmt (kurz nach jeder Änderung und wenn sich
 *   der Verbund ändert) und mit dem Lebenszeichen gemeldet; niemand muss «Prüfen» oder «Abgeben».
 * - Die Lehrperson sieht beim Ansehen oder Bearbeiten einer Session gleich, welche Ziele grün sind.
 * - Solange die Lehrperson eine Session bearbeitet, sehen die Lernenden nur zu und bekommen
 *   danach ihren Stand.
 * Muss beim Aufbau einer Komponente aufgerufen werden (benutzt $effect).
 */

/** Nach einer Änderung so lange warten, bevor der Fortschritt neu bestimmt wird. */
export const PROGRESS_DELAY_MS = 3000;
/** Nur der Verbund hat sich geändert (andere Standorte): höchstens so oft neu bestimmen. */
export const PROGRESS_VERBUND_MS = 20_000;

export function setupClassLive() {
  session.onRemote = (p) => {
    editor.replace(p.topology, { undoable: false, tasks: p.tasks ?? null, snapshots: p.snapshots ?? [] });
    editor.notify(t('classLive.teacherChanged'));
  };

  // Physischer Vorfall der Lehrperson: Geräte entfernen bzw. zurücksetzen. Nicht rückgängig zu machen
  // (wie im echten Leben); ein Snapshot (Backup) hilft. Beim Zusehen und in Prüfungen nie.
  // Mit der Funktion «Abwehr-Einsatz» öffnet sich die Karte zum Wiederherstellen.
  session.onIncident = (kind, count, seed, id) => {
    if (session.watching || examMode.active || showcase.active) return [];
    const before = editor.topology;
    const { topology, victims } = applyIncident(before, kind, count, seed);
    if (victims.length) editor.replace(topology, { undoable: false, tasks: editor.tasks, snapshots: editor.snapshots });
    if (victims.length && ui.has('tool.response') && !(drill.active && drill.mode === 'attack' && drill.phase !== 'done')) drill.startIncident('class', id, kind, victims, before);
    return victims;
  };

  // Vorfall: kurz nach jeder Änderung prüfen, ob die Geräte wieder so da sind wie vorher.
  $effect(() => {
    const { topology } = editor;
    if (drill.mode !== 'incident' || drill.phase !== 'contain') return;
    const timer = setTimeout(() => drill.noticeTopology(topology), 800);
    return () => clearTimeout(timer);
  });

  // Lehrperson bearbeitet: Lernende sehen nur zu (nicht beim eigenen Ansehen oder in einer Vorführung).
  $effect(() => {
    const editing = session.teacherEditing;
    untrack(() => {
      if (session.watching || showcase.active) return;
      if (editing) editor.setMode('design');
      editor.viewOnly = editing;
    });
  });

  // Abwehr-Einsatz: im Verbund mit den anderen Standorten prüfen.
  drill.netOf = (t) => verbund.federation(t)?.topology ?? t;

  // Neuer Angriff der Lehrperson: Einsatzkarte öffnen (mit Funktion «Abwehr-Einsatz»); Angriff beendet: Karte schliessen.
  $effect(() => {
    const attack = session.attack;
    untrack(() => {
      if (session.watching || examMode.active || showcase.active || !session.classCode) return;
      if (attack && attack.id !== drill.classAttackId && ui.has('tool.response')) void drill.startClass(attack);
      else if (!attack && drill.source === 'class' && drill.active && drill.phase !== 'done') drill.close();
    });
  });

  // Einsatz: Wirkt der Angriff nach einer eigenen Änderung nicht mehr, ist er selbst eingedämmt.
  $effect(() => {
    const effect = session.attackEffect;
    untrack(() => {
      if (drill.source === 'class') drill.noticeEffect(effect);
    });
  });
  $effect(() => {
    const { topology } = editor;
    const attack = drill.trainingAttack;
    const phase = drill.phase;
    if (!attack || phase !== 'contain') return;
    const timer = setTimeout(() => {
      try {
        const effect = attackEffect(drill.netOf(topology), attack.kind);
        drill.effect = effect;
        drill.noticeEffect(effect);
      } catch {
        /* beim nächsten Mal */
      }
    }, PROGRESS_DELAY_MS);
    return () => clearTimeout(timer);
  });

  // Angriff der Lehrperson: kurz nach jeder Änderung prüfen, ob er noch wirkt.
  $effect(() => {
    const { topology } = editor;
    const attack = session.attack;
    const v = verbund.version;
    if (!attack || !session.classCode || session.watching || examMode.active) return;
    const timer = setTimeout(() => {
      try {
        session.attackEffect = attackEffect(verbund.federation(topology)?.topology ?? topology, attack.kind);
      } catch {
        /* beim nächsten Mal */
      }
    }, PROGRESS_DELAY_MS);
    void v;
    return () => clearTimeout(timer);
  });

  // Fortschritt der eigenen Klassen-Session.
  let lastRun = 0;
  let lastKey: unknown = null;
  $effect(() => {
    const { topology, tasks } = editor;
    const v = verbund.version;
    const inClass = !!session.classCode && !session.watching && !examMode.active && !session.teacherEditing;
    if (!inClass) return;
    if (!tasks || tasks.noSelfCheck || tasks.goals.length === 0) {
      session.progress = null;
      return;
    }
    const own = topology !== lastKey;
    // Nur der Verbund ist neu: nicht bei jeder Abfrage rechnen.
    if (!own && Date.now() - lastRun < PROGRESS_VERBUND_MS) return;
    const timer = setTimeout(
      () => {
        lastRun = Date.now();
        lastKey = topology;
        try {
          session.progress = progressOf(evaluateTasks(verbund.simTopology(topology), tasks, simStore.sim?.getPacketLog() ?? []));
        } catch {
          /* beim nächsten Mal */
        }
      },
      own ? PROGRESS_DELAY_MS : 0,
    );
    void v;
    return () => clearTimeout(timer);
  });

  // Lehrperson sieht einer Klassen-Session zu: Ziele gleich prüfen und anzeigen (für die Fehlersuche am Beamer).
  $effect(() => {
    const { topology, tasks } = editor;
    const w = session.watching;
    // Nur die angemeldete Lehrperson, und nie bei Aufgaben ohne Selbstkontrolle (sonst sähen Lernende über «Ansehen» die Gründe).
    if (!w || !w.admin || !w.classCode || !tasks || tasks.noSelfCheck || tasks.goals.length === 0) return;
    void topology;
    const timer = setTimeout(() => untrack(() => taskView.check(tasks)), 600);
    return () => clearTimeout(timer);
  });
}
