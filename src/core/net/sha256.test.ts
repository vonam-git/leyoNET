import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { digestResponse, sha256Hex } from './sha256';

describe('SHA-256 (FIPS 180-4)', () => {
  it('stimmt mit den bekannten Prüfwerten und mit node:crypto überein', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    for (const s of ['a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'Grüezi 😀 leyoNET', 'x'.repeat(1000)]) expect(sha256Hex(s)).toBe(createHash('sha256').update(s).digest('hex'));
  });

  it('Digest-Antwort nach RFC 8760: hängt von Passwort, Nonce und Methode ab', () => {
    const base = { username: 'muster', realm: 'leyonet', password: 'geheim', method: 'REGISTER', uri: 'sip:198.51.100.10', nonce: 'abc' };
    const r = digestResponse(base);
    expect(r).toMatch(/^[0-9a-f]{64}$/);
    expect(digestResponse({ ...base, password: 'falsch' })).not.toBe(r);
    expect(digestResponse({ ...base, nonce: 'abd' })).not.toBe(r);
    expect(digestResponse({ ...base, method: 'INVITE' })).not.toBe(r);
  });
});
