/**
 * Einstieg des Labors auf leyonet.ch (gebaut nach website/httpdocs/js/labor.js, siehe
 * vite.labor.config.ts). Jedes Element mit data-labor wird zum Labor; data-scenario wählt das Netz.
 * leyoNET – AGPL-3.0-or-later – Quellcode: https://github.com/vonam-git/leyoNET
 */
import { setLanguage } from './i18n';
import { Lab } from './lab';

setLanguage(document.documentElement.lang || 'de');
for (const root of document.querySelectorAll<HTMLElement>('[data-labor]')) {
  if (!root.dataset.ready) {
    root.dataset.ready = '1';
    new Lab(root);
  }
}
