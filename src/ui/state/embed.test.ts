import { describe, expect, it } from 'vitest';
import { EMBED_CAPABILITIES, parseEmbedOptions } from './embed.svelte';

describe('Einbett-Modus: Optionen aus der Adresse', () => {
  const at = (query: string) => parseEmbedOptions(`https://embedded.leyonet.example/${query}`);

  it('ohne «?einbetten» ist der Modus aus', () => {
    expect(at('?profil=3')).toBeNull();
    expect(at('')).toBeNull();
  });

  it('Vorgaben: Profil 2, bearbeiten und speichern an, schlank aus, Sprache offen', () => {
    expect(at('?einbetten')).toEqual({ profile: 2, edit: true, save: true, lean: false });
  });

  it('liest Profil, bearbeiten, speichern, schlank und Sprache', () => {
    expect(at('?einbetten&profil=4&bearbeiten=0&speichern=0&schlank=1&sprache=en')).toEqual({ profile: 4, edit: false, save: false, lean: true, locale: 'en' });
  });

  it('schlank nur bei «schlank=1» (Vorgabe aus)', () => {
    expect(at('?einbetten')?.lean).toBe(false);
    expect(at('?einbetten&schlank=1')?.lean).toBe(true);
    expect(at('?einbetten&schlank')?.lean).toBe(true);
    expect(at('?einbetten&schlank=0')?.lean).toBe(false);
  });

  it('nimmt ja/nein, aus/ein und einen Schalter ohne Wert', () => {
    expect(at('?einbetten&bearbeiten=nein&speichern=ja')).toMatchObject({ edit: false, save: true });
    expect(at('?einbetten&bearbeiten=aus')).toMatchObject({ edit: false });
    expect(at('?einbetten&speichern')).toMatchObject({ save: true });
  });

  it('weist ungültiges Profil und ungültige Sprache zurück (Vorgaben)', () => {
    expect(at('?einbetten&profil=9')).toEqual({ profile: 2, edit: true, save: true, lean: false });
    expect(at('?einbetten&profil=abc&sprache=fr')).toEqual({ profile: 2, edit: true, save: true, lean: false });
  });
});

describe('Einbett-Modus: gemeldete Fähigkeiten', () => {
  it('enthält die unterstützten Aktionen und Optionen', () => {
    for (const cap of ['laden', 'anfordern', 'projekt', 'fehler', 'markieren', 'nurLesen', 'ansicht', 'schlank', 'version']) {
      expect(EMBED_CAPABILITIES).toContain(cap);
    }
  });
});
