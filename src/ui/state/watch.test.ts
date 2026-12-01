import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyTopology, serializeProject, type TaskSet } from '../../core';
import { EDIT_IDLE_MS, session } from './session.svelte';
import { isLargeTask, taskKey } from './taskView.svelte';

/** Server-Antworten mit wählbarer Verzögerung je Session-Code. */
function fakeServer(delays: Record<string, number>) {
  const project = JSON.parse(serializeProject(emptyTopology(), null, []));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const code = /sessions\/([A-Z0-9-]+)/.exec(url)?.[1] ?? '';
      await new Promise((r) => setTimeout(r, delays[code] ?? 0));
      return new Response(JSON.stringify({ project, updated: 1, connected: true }), { status: 200 });
    }),
  );
}

afterEach(async () => {
  await session.stopWatch();
  vi.unstubAllGlobals();
});

describe('Session ansehen (Lehrperson, Klasse)', () => {
  it('der letzte Klick gewinnt, auch wenn die erste Session später antwortet', async () => {
    fakeServer({ 'AAAA-AAAA': 80, 'BBBB-BBBB': 5 });
    const loaded: string[] = [];
    const a = session.watch('AAAA-AAAA', () => loaded.push('A'), 'token');
    const b = session.watch('BBBB-BBBB', () => loaded.push('B'), 'token');
    expect(await b).toBe(true);
    expect(await a).toBe(false);
    await new Promise((r) => setTimeout(r, 120));
    expect(session.watching?.code).toBe('BBBB-BBBB');
    expect(loaded).toEqual(['B']);
  });

  it('auch wenn die zweite Session langsamer antwortet', async () => {
    fakeServer({ 'AAAA-AAAA': 5, 'BBBB-BBBB': 60 });
    const loaded: string[] = [];
    const a = session.watch('AAAA-AAAA', () => loaded.push('A'), 'token');
    const b = session.watch('BBBB-BBBB', () => loaded.push('B'), 'token');
    await Promise.all([a, b]);
    expect(session.watching?.code).toBe('BBBB-BBBB');
    expect(loaded).toEqual(['B']);
  });

  it('«Beenden» während des Öffnens bricht das Öffnen ab', async () => {
    fakeServer({ 'AAAA-AAAA': 40 });
    const a = session.watch('AAAA-AAAA', () => undefined, 'token');
    await session.stopWatch();
    expect(await a).toBe(false);
    expect(session.watching).toBeNull();
  });
});

describe('Session bearbeiten (Lehrperson, Klasse)', () => {
  it('gibt nach 30 Sekunden ohne Eingabe die Sperre frei und sieht nur noch zu', async () => {
    vi.useFakeTimers();
    try {
      const project = JSON.parse(serializeProject(emptyTopology(), null, []));
      const calls: { method: string; url: string; body: unknown }[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init?: RequestInit) => {
          calls.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : null });
          return new Response(JSON.stringify({ project, updated: 1, connected: true, ok: true }), { status: 200 });
        }),
      );
      let idle = 0;
      session.onEditIdle = () => idle++;
      expect(await session.watch('CCCC-CCCC', () => undefined, 'token', undefined, true)).toBe(true);
      expect(session.watching?.edit).toBe(true);
      // Mit Eingaben bleibt «Bearbeiten» offen.
      for (let i = 0; i < 4; i++) {
        await vi.advanceTimersByTimeAsync(EDIT_IDLE_MS / 2);
        session.noteInput();
      }
      expect(session.watching?.edit).toBe(true);
      // Ohne Eingabe: spätestens kurz nach 30 s wieder nur ansehen, Sperre beim Server freigegeben.
      await vi.advanceTimersByTimeAsync(EDIT_IDLE_MS + 2_500);
      expect(EDIT_IDLE_MS).toBe(30_000);
      expect(session.watching?.edit).toBe(false);
      expect(idle).toBe(1);
      const edits = calls.filter((c) => c.url.endsWith('/edit'));
      expect(edits.at(-1)?.body).toEqual({ active: false });
    } finally {
      session.onEditIdle = null;
      vi.useRealTimers();
    }
  });
});

describe('Aufgabenfenster', () => {
  it('erkennt dieselbe Aufgabe auch als neues Objekt (kein erneutes Aufspringen)', () => {
    const goals = Array.from({ length: 9 }, (_, i) => ({ id: `g${i}`, text: `Ziel ${i}`, check: { type: 'noStorm' } }));
    const first = { title: 'Gross', description: 'x', goals } as unknown as TaskSet;
    const again = JSON.parse(JSON.stringify({ ...first, answers: { g1: 'Antwort' } })) as TaskSet;
    expect(isLargeTask(first)).toBe(true);
    expect(taskKey(again)).toBe(taskKey(first));
    expect(taskKey({ ...first, title: 'Andere' })).not.toBe(taskKey(first));
  });
});
