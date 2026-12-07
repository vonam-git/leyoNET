import { describe, expect, it } from 'vitest';
import { DraftSync, mergeDraft } from './draftSync';

describe('Entwürfe abgleichen (angefangene Eingaben bleiben)', () => {
  it('übernimmt nur Felder, deren gespeicherter Wert sich geändert hat', () => {
    const previous = { ip: '192.168.1.11', gateway: '' };
    const draft = { ip: '192.168.1.11', gateway: '192.168.1.' };
    expect(mergeDraft(draft, { ip: '192.168.1.11', gateway: '' }, previous)).toEqual(draft);
    expect(mergeDraft(draft, { ip: '192.168.1.12', gateway: '' }, previous)).toEqual({ ip: '192.168.1.12', gateway: '192.168.1.' });
    expect(mergeDraft(draft, { ip: '192.168.1.11', gateway: '192.168.1.1' }, previous)).toEqual({ ip: '192.168.1.11', gateway: '192.168.1.1' });
  });

  it('Listen und verschachtelte Objekte Feld für Feld, neue Einträge aus dem Gespeicherten', () => {
    const previous = [{ ip: '10.0.0.1', mask: '/24' }, { ip: '', mask: '' }];
    const draft = [{ ip: '10.0.0.1', mask: '/24' }, { ip: '10.1.', mask: '' }];
    const saved = [{ ip: '10.0.0.2', mask: '/24' }, { ip: '', mask: '' }, { ip: '', mask: '' }];
    expect(mergeDraft(draft, saved, previous)).toEqual([{ ip: '10.0.0.2', mask: '/24' }, { ip: '10.1.', mask: '' }, { ip: '', mask: '' }]);
    expect(mergeDraft({ on: true, f: { a: 'x' } }, { on: false, f: { a: '' } }, { on: false, f: { a: '' } })).toEqual({ on: true, f: { a: 'x' } });
  });

  it('anderes Gerät: alles Gespeicherte; Änderung meldet «changed»', () => {
    const sync = new DraftSync<{ gateway: string }>();
    expect(sync.sync('a', { gateway: '' }, { gateway: '' })).toEqual({ draft: { gateway: '' }, changed: true });
    expect(sync.sync('a', { gateway: '10.' }, { gateway: '' })).toEqual({ draft: { gateway: '10.' }, changed: false });
    expect(sync.sync('a', { gateway: '10.' }, { gateway: '10.0.0.1' })).toEqual({ draft: { gateway: '10.0.0.1' }, changed: true });
    expect(sync.sync('b', { gateway: '10.0.0.1' }, { gateway: '' })).toEqual({ draft: { gateway: '' }, changed: true });
  });
});
