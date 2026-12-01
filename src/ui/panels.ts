import { t } from '../i18n';
import { editor } from './state/editor.svelte';
import { ui, type PanelName } from './state/ui.svelte';

/**
 * Seitenbereich über den Knopf in seiner Kopfzeile einfahren und sagen, wie man ihn
 * zurückholt. Der Griff am Rand der Zeichenfläche erscheint erst bei eingefahrenem
 * Bereich: Früher lag er direkt neben dem Trenner zum Verbreitern, und wer den Rand
 * etwas zu weit innen packte, fuhr den Bereich aus Versehen ein.
 */
export function hidePanel(name: Exclude<PanelName, 'bottom'>) {
  if (!ui.panels[name]) return;
  ui.togglePanel(name);
  editor.notify(t(name === 'left' ? 'panel.hiddenLeft' : 'panel.hiddenRight'));
}
