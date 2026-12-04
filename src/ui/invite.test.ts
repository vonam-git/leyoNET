import { afterEach, describe, expect, it, vi } from 'vitest';
import { exerciseLink, takeExerciseLink } from './invite';

/** Kleine Attrappe für Adresszeile und Verlauf (die Tests laufen ohne Browser). */
function browser(href: string) {
  const state = { href };
  vi.stubGlobal('window', {
    location: state,
    history: { replaceState: (_: unknown, __: string, url: string) => (state.href = new URL(url, state.href).href) },
  });
  return state;
}

describe('Direktlink zu einer Übung (?uebung=…)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const known = (id: string) => id === 'ipv6-gk-1';

  it('nimmt bekannte Übungen an und entfernt den Parameter aus der Adresse', () => {
    const state = browser('https://app.leyonet.ch/?uebung=ipv6-gk-1&x=1#y');
    expect(takeExerciseLink(known)).toBe('ipv6-gk-1');
    expect(state.href).toBe('https://app.leyonet.ch/?x=1#y');
    expect(takeExerciseLink(known)).toBeNull();
  });

  it('lehnt Unbekanntes und Manipuliertes ab', () => {
    for (const id of ['gibt-es-nicht', 'IPV6-GK-1', '<script>', 'ipv6-gk-1/../x', 'a'.repeat(61), '']) {
      browser(`https://app.leyonet.ch/?uebung=${encodeURIComponent(id)}`);
      expect(takeExerciseLink(known), id).toBeNull();
    }
  });

  it('baut den Link', () => {
    expect(exerciseLink('https://app.leyonet.ch/', 'ipv6-gk-6')).toBe('https://app.leyonet.ch/?uebung=ipv6-gk-6');
  });
});
