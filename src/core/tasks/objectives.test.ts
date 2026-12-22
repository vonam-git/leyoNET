import { describe, expect, it } from 'vitest';
import { learningObjectives, type ObjectiveLabels } from './objectives';

const labels: ObjectiveLabels = {
  heading: 'Lernziele',
  intro: 'Das musst du können.',
  general: 'Allgemein',
  total: 'Total',
  points: (n) => `${n} Punkte`,
};

describe('learningObjectives', () => {
  it('gruppiert nach Teil und zeigt Punkte', () => {
    const md = learningObjectives(
      'Prüfung 1',
      [
        { text: 'IP-Adresse vergeben', section: 'Bern', points: 3 },
        { text: 'Standardgateway setzen', section: 'Bern', points: 2 },
        { text: 'Route eintragen', section: 'Zürich', points: 4 },
      ],
      labels,
    );
    expect(md).toContain('# Prüfung 1 – Lernziele');
    expect(md).toContain('## Bern');
    expect(md).toContain('## Zürich');
    expect(md).toContain('- IP-Adresse vergeben (3 Punkte)');
    expect(md).toContain('**Total: 9 Punkte**');
    // Teil Bern kommt vor Zürich (Reihenfolge des ersten Vorkommens).
    expect(md.indexOf('Bern')).toBeLessThan(md.indexOf('Zürich'));
  });

  it('ohne Teile keine Teil-Überschriften', () => {
    const md = learningObjectives('P', [{ text: 'A' }, { text: 'B' }], labels);
    expect(md).not.toContain('##');
    expect(md).toContain('- A');
    expect(md).toContain('- B');
  });

  it('ohne Punkte keine Punkte und keine Summe', () => {
    const md = learningObjectives('P', [{ text: 'A' }, { text: 'B' }], labels);
    expect(md).not.toContain('Punkte');
    expect(md).not.toContain('Total');
  });

  it('Ziele ohne Teil landen unter «Allgemein», wenn andere einen Teil haben', () => {
    const md = learningObjectives('P', [{ text: 'A', section: 'Teil 1' }, { text: 'B' }], labels);
    expect(md).toContain('## Teil 1');
    expect(md).toContain('## Allgemein');
  });

  it('übernimmt weder Check noch Hinweis (nur der übergebene Text erscheint)', () => {
    const md = learningObjectives('P', [{ text: 'Nur dieser Text' }], labels);
    expect(md).toContain('Nur dieser Text');
    expect(md.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(1);
  });
});
