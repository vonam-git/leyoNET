import { describe, expect, it } from 'vitest';
import { createMemoryStorage, installStorageFallback } from './safeStorage';

describe('Speicher-Rückfall in der Sandbox', () => {
  it('der Arbeitsspeicher-Ersatz erfüllt die Storage-Schnittstelle', () => {
    const s = createMemoryStorage();
    expect(s.getItem('x')).toBeNull();
    s.setItem('x', '1');
    expect(s.getItem('x')).toBe('1');
    expect(s.length).toBe(1);
    expect(s.key(0)).toBe('x');
    s.removeItem('x');
    expect(s.getItem('x')).toBeNull();
    s.setItem('a', '1');
    s.clear();
    expect(s.length).toBe(0);
  });

  it('ersetzt einen werfenden localStorage durch den Arbeitsspeicher-Ersatz', () => {
    const win = {} as Window & typeof globalThis;
    for (const name of ['localStorage', 'sessionStorage'] as const) {
      Object.defineProperty(win, name, {
        configurable: true,
        get() {
          throw new Error('SecurityError'); // wie im iframe ohne allow-same-origin
        },
      });
    }
    installStorageFallback(win);
    // Nach dem Rückfall werfen die Zugriffe nicht mehr und merken sich Werte.
    win.localStorage.setItem('a', '1');
    expect(win.localStorage.getItem('a')).toBe('1');
    win.sessionStorage.setItem('b', '2');
    expect(win.sessionStorage.getItem('b')).toBe('2');
  });

  it('lässt einen benutzbaren Speicher unangetastet', () => {
    const real = createMemoryStorage();
    real.setItem('keep', 'yes');
    const win = {} as Window & typeof globalThis;
    Object.defineProperty(win, 'localStorage', { configurable: true, value: real });
    Object.defineProperty(win, 'sessionStorage', { configurable: true, value: createMemoryStorage() });
    installStorageFallback(win);
    expect(win.localStorage).toBe(real);
    expect(win.localStorage.getItem('keep')).toBe('yes');
  });
});
