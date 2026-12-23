import { describe, expect, it } from 'vitest';
import { DirectoryClient, handleKerberos, handleLdap, makeTgt, preAuth } from './directory';
import type { DirectoryServerConfig } from '../model/types';
import type { KerberosMessage, LdapMessage } from './frames';

const config: DirectoryServerConfig = {
  realm: 'EXAMPLE',
  secret: 'kdc-geheim',
  users: [
    { user: 'anna', pass: 'Passwort-2026', groups: ['lernende', 'klasse-a'] },
    { user: 'root', pass: 'Admin-2026', groups: ['admins'] },
  ],
};

describe('LDAP-Server', () => {
  it('nimmt richtige Anmeldung an und gibt die Gruppen zurück', () => {
    const bind = handleLdap(config, { kind: 'ldap', op: 'bindRequest', id: 1, dn: 'anna', password: 'Passwort-2026' });
    expect(bind).toMatchObject({ op: 'bindResponse', result: 0 });
    const search = handleLdap(config, { kind: 'ldap', op: 'searchRequest', id: 2, filter: 'anna' });
    expect(search).toMatchObject({ op: 'searchResponse', result: 0, groups: ['lernende', 'klasse-a'] });
  });

  it('lehnt falsches Passwort und unbekannten Benutzer ab (beide invalidCredentials)', () => {
    expect(handleLdap(config, { kind: 'ldap', op: 'bindRequest', id: 1, dn: 'anna', password: 'falsch' })).toMatchObject({ result: 49 });
    expect(handleLdap(config, { kind: 'ldap', op: 'bindRequest', id: 1, dn: 'niemand', password: 'x' })).toMatchObject({ result: 49 });
  });

  it('meldet noSuchObject bei Suche nach unbekanntem Benutzer', () => {
    expect(handleLdap(config, { kind: 'ldap', op: 'searchRequest', id: 3, filter: 'niemand' })).toMatchObject({ result: 32 });
  });

  it('schweigt, wenn LDAP abgeschaltet ist', () => {
    expect(handleLdap({ ...config, ldap: false }, { kind: 'ldap', op: 'bindRequest', id: 1, dn: 'anna', password: 'Passwort-2026' })).toBeNull();
  });
});

describe('Kerberos-KDC', () => {
  it('gibt ein TGT, dann ein Service-Ticket (Single Sign-on)', () => {
    const as = handleKerberos(config, { kind: 'kerberos', op: 'asRequest', id: 1, user: 'anna', realm: 'EXAMPLE', preAuth: preAuth('EXAMPLE', 'anna', 'Passwort-2026') });
    expect(as).toMatchObject({ op: 'asReply', ticket: makeTgt('EXAMPLE', 'kdc-geheim', 'anna') });
    const tgs = handleKerberos(config, { kind: 'kerberos', op: 'tgsRequest', id: 2, user: 'anna', realm: 'EXAMPLE', service: 'anna', ticket: as!.ticket });
    expect(tgs).toMatchObject({ op: 'tgsReply' });
    expect(tgs!.ticket).toBeTruthy();
  });

  it('lehnt falsches Passwort (Pre-Auth) und unbekannten Benutzer ab', () => {
    expect(handleKerberos(config, { kind: 'kerberos', op: 'asRequest', id: 1, user: 'anna', realm: 'EXAMPLE', preAuth: 'falsch' })).toMatchObject({ op: 'error', code: 24 });
    expect(handleKerberos(config, { kind: 'kerberos', op: 'asRequest', id: 1, user: 'niemand', realm: 'EXAMPLE', preAuth: 'x' })).toMatchObject({ op: 'error', code: 6 });
  });

  it('lehnt ein gefälschtes TGT ab', () => {
    expect(handleKerberos(config, { kind: 'kerberos', op: 'tgsRequest', id: 2, user: 'anna', realm: 'EXAMPLE', service: 'anna', ticket: 'gefaelscht' })).toMatchObject({ op: 'error', code: 24 });
  });
});

/** Hilfs-«Netz»: der Client sendet an einen Server, dessen Antwort gleich zurückgereicht wird. */
function run(method: 'ldap' | 'kerberos', pass: string) {
  const sent: (LdapMessage | KerberosMessage)[] = [];
  let state = { phase: 'idle' } as ReturnType<DirectoryClient['state']>;
  const client = new DirectoryClient(
    { server: '192.0.2.10', realm: 'EXAMPLE', user: 'anna', pass, method },
    {
      send: (m) => {
        sent.push(m);
        const reply = m.kind === 'ldap' ? handleLdap(config, m) : handleKerberos(config, m);
        if (reply?.kind === 'ldap') client.onLdap(reply);
        else if (reply?.kind === 'kerberos') client.onKerberos(reply);
      },
      done: (s) => (state = s),
    },
  );
  client.start();
  return { sent, state: client.state(), done: state };
}

describe('Verzeichnis-Client', () => {
  it('meldet sich per LDAP an (bind + search) und erhält die Gruppen', () => {
    const { sent, state } = run('ldap', 'Passwort-2026');
    expect(sent.map((m) => (m as LdapMessage).op)).toEqual(['bindRequest', 'searchRequest']);
    expect(state.phase).toBe('ok');
    expect(state.groups).toEqual(['lernende', 'klasse-a']);
  });

  it('meldet sich per Kerberos an (AS + TGS)', () => {
    const { sent, state } = run('kerberos', 'Passwort-2026');
    expect(sent.map((m) => (m as KerberosMessage).op)).toEqual(['asRequest', 'tgsRequest']);
    expect(state.phase).toBe('ok');
    expect(state.tgt).toBeTruthy();
    expect(state.ticket).toBeTruthy();
  });

  it('scheitert mit falschem Passwort (LDAP und Kerberos)', () => {
    expect(run('ldap', 'falsch').state).toMatchObject({ phase: 'failed', error: 'directory.err.credentials' });
    expect(run('kerberos', 'falsch').state).toMatchObject({ phase: 'failed', error: 'directory.err.preauth' });
  });
});
