import { describe, expect, it } from 'vitest';
import { parseEmbedOptions } from './embed.svelte';

describe('Einbett-Modus: Optionen aus der Adresse', () => {
  const at = (query: string) => parseEmbedOptions(`https://embedded.leyonet.example/${query}`);

  it('ohne «?einbetten» ist der Modus aus', () => {
    expect(at('?profil=3')).toBeNull();
    expect(at('')).toBeNull();
  });

  it('Vorgaben: Profil 2, bearbeiten und speichern an, Sprache offen', () => {
    expect(at('?einbetten')).toEqual({ profile: 2, edit: true, save: true });
  });

  it('liest Profil, bearbeiten, speichern und Sprache', () => {
    expect(at('?einbetten&profil=4&bearbeiten=0&speichern=0&sprache=en')).toEqual({ profile: 4, edit: false, save: false, locale: 'en' });
  });

  it('nimmt ja/nein, aus/ein und einen Schalter ohne Wert', () => {
    expect(at('?einbetten&bearbeiten=nein&speichern=ja')).toMatchObject({ edit: false, save: true });
    expect(at('?einbetten&bearbeiten=aus')).toMatchObject({ edit: false });
    expect(at('?einbetten&speichern')).toMatchObject({ save: true });
  });

  it('weist ungültiges Profil und ungültige Sprache zurück (Vorgaben)', () => {
    expect(at('?einbetten&profil=9')).toEqual({ profile: 2, edit: true, save: true });
    expect(at('?einbetten&profil=abc&sprache=fr')).toEqual({ profile: 2, edit: true, save: true });
  });
});
