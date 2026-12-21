import { describe, expect, it } from 'vitest';
import de from '../i18n/de.json';
import en from '../i18n/en.json';
import { HELP_TOPICS, LEAN_HELP_HIDDEN, leanHelpGroups } from './help';

describe('Hilfe im schlanken Modus', () => {
  it('blendet die ausgeblendeten Themen aus', () => {
    const shown = leanHelpGroups().flatMap((g) => g.topics);
    for (const hidden of LEAN_HELP_HIDDEN) expect(shown).not.toContain(hidden);
    // Grundlegende, weiter bedienbare Themen bleiben.
    for (const kept of ['shop', 'selection', 'advanced', 'simulation', 'sniffer']) expect(shown).toContain(kept);
    expect(shown.length).toBeGreaterThan(0);
  });

  it('nennt keine ausgeblendeten Themen und bringt den Einstieg in de und en', () => {
    for (const lang of [de as Record<string, string>, en as Record<string, string>]) {
      expect(lang['help.leanStart.title']).toBeTruthy();
      const body = lang['help.leanStart.body'];
      expect(body).toBeTruthy();
      // Verweise im Einstieg zeigen nur auf im schlanken Modus sichtbare Themen.
      for (const [, link] of body!.matchAll(/\[\[([\w.]+)\]\]/g)) {
        expect(HELP_TOPICS).toContain(link!);
        expect(LEAN_HELP_HIDDEN.has(link!)).toBe(false);
      }
    }
  });
});
