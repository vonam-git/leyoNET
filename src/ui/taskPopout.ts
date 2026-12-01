import { mount, unmount } from 'svelte';
import { t } from '../i18n';
import TaskPopout from './components/TaskPopout.svelte';
import { taskView } from './state/taskView.svelte';

/**
 * Aufgabe loslösen: ein eigenes Browserfenster (gleicher Ursprung, leeres Dokument), in das die
 * Aufgabe mit denselben Zuständen eingehängt wird. So lässt es sich auf einen zweiten Bildschirm
 * legen und bleibt live: Prüfen, Ergebnisse und Antworten sind dieselben wie im Hauptfenster.
 * Kein eigener Code im Fenster, keine Netzwerkanfrage; die Stile werden aus dem Hauptfenster kopiert.
 */
let win: Window | null = null;
let app: Record<string, unknown> | null = null;
let poll: ReturnType<typeof setInterval> | undefined;

const NAME = 'leyonet-aufgabe';

/**
 * Loslösen geht im Browser (Webversion und Einzeldatei). Die Desktop-App (Tauri) öffnet mit
 * window.open je nach System kein eigenes Fenster (macOS ignoriert es), darum dort nicht anbieten.
 */
export const canDetach = typeof window !== 'undefined' && !('__TAURI_INTERNALS__' in window);

function cleanup() {
  clearInterval(poll);
  if (app) {
    try {
      void unmount(app);
    } catch {
      /* Fenster schon weg */
    }
  }
  app = null;
  win = null;
  taskView.detached = false;
  taskView.focusDetached = null;
}

/** Stile des Hauptfensters übernehmen (eingebettete und verlinkte, mit voller Adresse). */
function copyStyles(doc: Document) {
  for (const el of document.querySelectorAll<HTMLStyleElement | HTMLLinkElement>('style, link[rel="stylesheet"]')) {
    const copy = doc.importNode(el, true) as HTMLStyleElement | HTMLLinkElement;
    if (copy instanceof doc.defaultView!.HTMLLinkElement && el instanceof HTMLLinkElement) copy.href = el.href;
    doc.head.appendChild(copy);
  }
}

/** Gibt false zurück, wenn der Browser das Fenster nicht öffnen lässt (Popup-Sperre). */
export function detachTask(): boolean {
  if (win && !win.closed) {
    win.focus();
    return true;
  }
  const width = Math.min(900, Math.max(480, Math.round(screen.availWidth * 0.4)));
  const height = Math.min(1100, Math.max(500, Math.round(screen.availHeight * 0.85)));
  const opened = window.open('', NAME, `popup,width=${width},height=${height}`);
  if (!opened) return false;
  let doc: Document;
  try {
    doc = opened.document;
    doc.head.replaceChildren();
    doc.body.replaceChildren();
  } catch {
    // Kein Zugriff (z.B. fremder Inhalt unter diesem Namen): nicht verwenden.
    opened.close();
    return false;
  }
  win = opened;
  doc.title = `${t('tasks.window')} – leyoNET`;
  doc.documentElement.lang = document.documentElement.lang;
  const meta = doc.createElement('meta');
  meta.name = 'viewport';
  meta.content = 'width=device-width, initial-scale=1';
  doc.head.appendChild(meta);
  copyStyles(doc);
  doc.body.style.margin = '0';
  app = mount(TaskPopout, {
    target: doc.body,
    props: {
      doc,
      onback: () => {
        const w = win;
        cleanup();
        w?.close();
        taskView.show();
      },
    },
  });
  taskView.detached = true;
  taskView.open = false;
  taskView.focusDetached = () => win?.focus();
  // Fenster zu (Kreuz, Tastenkürzel): Aufgabe gehört wieder ins Hauptfenster.
  opened.addEventListener('pagehide', cleanup);
  poll = setInterval(() => {
    if (!win || win.closed) cleanup();
  }, 1000);
  opened.focus();
  return true;
}

/** Hauptfenster wird geschlossen oder neu geladen: das losgelöste Fenster mitnehmen. */
export function closeDetachedTask() {
  const w = win;
  cleanup();
  w?.close();
}
