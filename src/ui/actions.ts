import { chooseVariant, emptyTopology, parseProject, sealSubmission, serializeProject, toPcapng } from '../core';
import { t } from '../i18n';
import { usedFeatures } from './features';
import { errorText, featureName } from './labels';
import { configText, networkDocCsv } from './netdoc';
import { downloadText, projectFilename } from './persist/files';
import { dialogs } from './state/dialogs.svelte';
import { editor } from './state/editor.svelte';
import { simStore } from './state/sim.svelte';
import { ui } from './state/ui.svelte';
import { examMode } from './state/exam.svelte';
import { session, type ExamJoin } from './state/session.svelte';

/** Datei wählen lassen und als Text lesen (ohne Server, auch per file://). */
export function pickFile(accept: string): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        resolve({ name: file.name, text: await file.text() });
      } catch {
        editor.notify(t('error.readFailed'), 'error');
        resolve(null);
      }
    };
    input.click();
  });
}

/** Datei wählen lassen und als Bytes lesen (für Mitschnitte: pcap/pcapng, binär). */
export function pickBinaryFile(accept: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        resolve({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
      } catch {
        editor.notify(t('error.readFailed'), 'error');
        resolve(null);
      }
    };
    input.click();
  });
}

/** Mehrere Dateien wählen lassen und als Text lesen (für das Einlesen mehrerer Notfall-Abgaben). */
export function pickFiles(accept: string): Promise<{ name: string; text: string }[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = true;
    input.onchange = async () => {
      const files = [...(input.files ?? [])];
      try {
        resolve(await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() }))));
      } catch {
        editor.notify(t('error.readFailed'), 'error');
        resolve([]);
      }
    };
    input.click();
  });
}

/**
 * Prüfung über den Server abgeben (von Hand oder am Ende der Zeit). Der Server schliesst den Platz
 * und hält den Zeitpunkt fest. Danach beginnt hier eine neue, leere Arbeitsfläche ohne Verbindung
 * zur abgegebenen Session: Was jetzt noch geändert wird, erreicht die Abgabe nicht mehr.
 * false = die Abgabe kam nicht an (Arbeit bleibt stehen, erneut versuchen).
 */
export async function submitServerExam(): Promise<boolean> {
  const json = serializeProject(editor.topology, editor.tasks, editor.snapshots);
  const status = await session.submitExam(json);
  if (!status || status.state !== 'closed') return false;
  session.detach();
  editor.replace(emptyTopology(), { undoable: false, tasks: null, snapshots: [] });
  editor.notify(t('exam.mode.submittedNotice'));
  return true;
}

/**
 * Notfall: Verliert der Platz die Verbindung, lässt sich die Abgabe als versiegelte Datei
 * herunterladen (mit dem öffentlichen Schlüssel der Prüfung) und später im Cockpit einlesen.
 * Die Arbeit bleibt offen, es wird nichts beendet. false = die Prüfung hat keinen Schlüssel
 * (vor dieser leyoNET-Version erstellt) oder das Versiegeln ist fehlgeschlagen.
 */
export async function downloadServerExamFallback(): Promise<boolean> {
  const active = examMode.active;
  const seal = editor.tasks?.exam?.seal;
  if (!active?.server || !seal) {
    editor.notify(t('exam.mode.downloadUnavailable'), 'error');
    return false;
  }
  try {
    const project = JSON.parse(serializeProject(editor.topology, editor.tasks, editor.snapshots));
    const sealed = await sealSubmission({ examId: active.id, seat: active.server.seatCode, title: active.title, publicKey: seal, project });
    const base = `${active.title} ${active.variant ?? active.server.seatCode} Abgabe`.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'Abgabe';
    downloadText(`${base}.json`, JSON.stringify(sealed, null, 2) + '\n');
    editor.notify(t('exam.mode.downloadDone'));
    return true;
  } catch {
    editor.notify(t('exam.mode.downloadUnavailable'), 'error');
    return false;
  }
}

/**
 * Antwort auf «Prüfung beitreten» übernehmen: Aufgabe bzw. letzten Stand des Platzes laden und den
 * Prüfungsmodus (Server) beginnen. 'invalid' = keine Prüfungsdatei, 'closed' = nichts zu laden.
 */
export function applyExamJoin(data: ExamJoin, seatCode: string): 'ok' | 'closed' | 'invalid' {
  if (!data.session || !data.project) return 'closed';
  const parsed = parseProject(JSON.stringify(data.project));
  if (!parsed.ok || !parsed.tasks?.exam) return 'invalid';
  let topology = parsed.topology;
  let tasks = parsed.tasks;
  if (tasks.exam?.variants && data.variant) {
    const chosen = chooseVariant(tasks, data.variant);
    if (chosen) {
      tasks = chosen.tasks;
      topology = chosen.topology ?? topology;
    }
  }
  if (editor.acting) editor.setMode('design');
  editor.replace(topology, { undoable: false, tasks, snapshots: parsed.snapshots ?? [] });
  examMode.enterServer(tasks, seatCode.trim().toUpperCase(), data.exam);
  return 'ok';
}

/**
 * Nach der Abgabe bzw. am Ende der Zeit: nachfragen, ob die Lehrperson den Platz wieder geöffnet
 * hat. Wenn ja, lädt der Platz den abgegebenen Stand und es geht mit der restlichen Zeit weiter.
 */
export async function checkExamReopened(): Promise<boolean> {
  const server = examMode.active?.server;
  if (!server || server.state !== 'closed') return false;
  try {
    const data = await session.joinExam(server.seatCode);
    if (data.exam.state !== 'open') return false;
    if (applyExamJoin(data, server.seatCode) !== 'ok') return false;
    editor.notify(t('exam.mode.reopened'));
    return true;
  } catch {
    return false;
  }
}

/** Speichern: zuerst nach dem Projektnamen fragen (vorausgefüllt). */
export function saveProject() {
  dialogs.show('save');
}

/** Projektdatei herunterladen, Dateiname aus dem Projektnamen. */
export function downloadProject() {
  const filename = projectFilename(new Date(), editor.topology.title);
  downloadText(filename, serializeProject(editor.topology, editor.tasks, editor.snapshots));
  editor.notify(t('status.saved', { file: filename }));
}

/** Funktionen einschalten, die das Projekt verwendet, und kurz darauf hinweisen. */
/**
 * Schaltet die Funktionen ein, die das Projekt nutzt. `message` ist die
 * eigentliche Meldung (z.B. «geladen»); der Hinweis wird angehängt, damit
 * keine Meldung die andere verdrängt.
 */
export function ensureProjectFeatures(message?: string) {
  const { enabled, blocked } = ui.ensure(usedFeatures(editor.topology));
  const parts = [message, enabled.length ? t('features.autoEnabled', { list: enabled.map(featureName).join(', ') }) : '', blocked.length ? t('features.blocked', { list: blocked.map(featureName).join(', ') }) : ''].filter(Boolean);
  if (parts.length) editor.notify(parts.join(' '), blocked.length ? 'error' : 'info');
}

export async function openProject() {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  const parsed = parseProject(file.text);
  if (!parsed.ok) {
    editor.notify(errorText(parsed.error), 'error');
    return;
  }
  // Während einer Prüfung: nur dieselbe Prüfung (z.B. die eigene Zwischenspeicherung) öffnen.
  if (!examMode.allows(parsed.tasks)) {
    editor.notify(t('exam.mode.otherFile'), 'error');
    return;
  }
  if (editor.acting) editor.setMode('design');
  // Prüfungsdatei mit mehreren Varianten: zuerst den Platz wählen.
  if (parsed.tasks?.exam?.variants) {
    dialogs.examStart = { topology: parsed.topology, tasks: parsed.tasks, snapshots: parsed.snapshots ?? [] };
    dialogs.show('examStart');
    return;
  }
  // Ohne gespeicherten Namen: Dateiname als Projektname (ausser dem automatischen «netzwerk-Datum»).
  const fromFile = file.name.replace(/\.json$/i, '');
  const topology = parsed.topology.title || /^netzwerk-\d{4}-\d{2}-\d{2}/.test(fromFile) ? parsed.topology : { title: fromFile.slice(0, 80), ...parsed.topology };
  editor.replace(topology, { undoable: true, tasks: parsed.tasks ?? null, snapshots: parsed.snapshots ?? [] });
  if (parsed.tasks?.exam) examMode.enter(parsed.tasks);
  ensureProjectFeatures(t(parsed.tasks ? 'status.loadedTask' : 'status.loaded', { file: file.name, title: parsed.tasks?.title ?? '' }));
}

/** Paketmitschnitt für Wireshark. */
/** Adressplan und Verbindungen als CSV (mit BOM, damit Excel die Umlaute richtig liest). */
export function exportNetDoc() {
  if (editor.topology.devices.length === 0) return editor.notify(t('netdoc.empty'), 'error');
  const filename = projectFilename(new Date(), editor.topology.title).replace(/\.json$/, '-dokumentation.csv');
  downloadText(filename, '\ufeff' + networkDocCsv(editor.topology), 'text/csv');
  editor.notify(t('status.saved', { file: filename }));
}

/** Konfiguration aller Geräte mit Befehlszeile als Textdatei. */
export function exportConfigText() {
  const text = configText(editor.topology);
  if (!text) return editor.notify(t('netdoc.noCli'), 'error');
  const filename = projectFilename(new Date(), editor.topology.title).replace(/\.json$/, '-konfiguration.txt');
  downloadText(filename, text, 'text/plain');
  editor.notify(t('status.saved', { file: filename }));
}

export function exportPcap() {
  const sim = simStore.sim;
  const log = sim?.getPacketLog() ?? [];
  if (!sim || log.length === 0) {
    editor.notify(t('pcap.empty'), 'error');
    return;
  }
  const bytes = toPcapng(sim.topology, log);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = projectFilename(new Date(), editor.topology.title).replace(/\.json$/, '.pcapng');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  editor.notify(t('pcap.saved', { count: log.length }));
}

export async function loadFeatureFile() {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  const applied = ui.applyFile(file.text);
  editor.notify(applied ? t('features.loaded', { title: applied.title ?? file.name }) : t('features.invalidFile'), applied ? 'info' : 'error');
}

/** Gesperrte Auswahl mit der Datei der Lehrperson freigeben. */
export async function unlockFeatureFile() {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  const ok = ui.unlockWith(file.text);
  editor.notify(t(ok ? 'features.unlocked' : 'features.unlockFailed'), ok ? 'info' : 'error');
}

export function saveFeatureFile(lock = false, title = '') {
  downloadText('funktionen.json', ui.exportFile({ lock, title }));
}
