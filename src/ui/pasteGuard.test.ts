import { describe, expect, it } from 'vitest';
import { fitPasted } from './pasteGuard';

describe('Einfügen absichern (Safe Exam Browser)', () => {
  it('kürzt auf maxlength und macht einzeilige Felder einzeilig', () => {
    expect(fitPasted('Aufgabe 1\nBereich Bern', 80, false)).toBe('Aufgabe 1 Bereich Bern');
    expect(fitPasted('x'.repeat(200), 80, false)).toHaveLength(80);
    expect(fitPasted('a\nb', -1, true)).toBe('a\nb');
    expect(fitPasted('kurz', 80, false)).toBe('kurz');
  });
});
