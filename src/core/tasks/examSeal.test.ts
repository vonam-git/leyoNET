import { describe, expect, it } from 'vitest';
import { emptyTopology } from '../model/topology';
import { buildExam } from './exam';
import { generateSealKeys, parseSealed, sealSubmission, unsealSubmission } from './examSeal';

describe('Notfall-Abgabe versiegeln', () => {
  const project = { meta: { format: 'netzwerk-simulator' }, topology: { devices: [{ id: 'a', name: 'PC 1' }] }, tasks: { exam: { id: 'P-ABCD1234', variant: '07' } } };

  it('versiegelt mit dem öffentlichen und entsiegelt mit dem privaten Schlüssel', async () => {
    const keys = await generateSealKeys();
    const sealed = await sealSubmission({ examId: 'P-ABCD1234', seat: 'SEAT0007', title: 'Modul 117', publicKey: keys.public, project });
    expect(sealed.meta.format).toBe('netzwerk-simulator-abgabe');
    expect(sealed.exam).toBe('P-ABCD1234');
    expect(sealed.seat).toBe('SEAT0007');
    // Das Projekt steht nirgends im Klartext in der Datei.
    expect(JSON.stringify(sealed)).not.toContain('PC 1');
    const out = await unsealSubmission(sealed, keys.private);
    expect(out.examId).toBe('P-ABCD1234');
    expect(out.seat).toBe('SEAT0007');
    expect(out.project).toEqual(project);
  });

  it('entsiegelt nicht mit einem fremden privaten Schlüssel', async () => {
    const a = await generateSealKeys();
    const b = await generateSealKeys();
    const sealed = await sealSubmission({ examId: 'P-1', seat: 'S1', publicKey: a.public, project });
    await expect(unsealSubmission(sealed, b.private)).rejects.toThrow();
  });

  it('erkennt eine Verfälschung (GCM-Prüfsumme) und einen vertauschten Platz (AAD)', async () => {
    const keys = await generateSealKeys();
    const sealed = await sealSubmission({ examId: 'P-1', seat: 'S1', publicKey: keys.public, project });
    const tampered = { ...sealed, ct: sealed.ct.slice(0, -2) + (sealed.ct.endsWith('00') ? '01' : '00') };
    await expect(unsealSubmission(tampered, keys.private)).rejects.toThrow();
    const swapped = { ...sealed, seat: 'S2' };
    await expect(unsealSubmission(swapped, keys.private)).rejects.toThrow();
  });

  it('buildExam legt den öffentlichen Schlüssel in die Lernenden-Datei, den privaten in den Schlüssel', async () => {
    const tasks = { title: 'LB', goals: [{ id: 'g1', text: 'Ziel', check: { type: 'answer' as const, prompt: 'x', accept: ['y'] } }] };
    const { learner, key } = await buildExam({ id: 'P-SEAL', title: 'LB', code: 'ABCD', totalLabel: 'Total', variants: [{ id: '01', tasks, topology: emptyTopology() }] });
    const pub = learner.tasks.exam!.seal;
    expect(pub).toBeTruthy();
    expect(key.seal).toBeTruthy();
    // Der private Schlüssel steckt NICHT in der Lernenden-Datei.
    expect(JSON.stringify(learner)).not.toContain(key.seal!);
    const sealed = await sealSubmission({ examId: 'P-SEAL', seat: 'SEAT01', publicKey: pub!, project: { ok: true } });
    const out = await unsealSubmission(sealed, key.seal!);
    expect(out.project).toEqual({ ok: true });
  });

  it('parseSealed prüft die Hülle und weist Fremdes ab', async () => {
    const keys = await generateSealKeys();
    const sealed = await sealSubmission({ examId: 'P-1', seat: 'S1', publicKey: keys.public, project });
    const text = JSON.stringify(sealed);
    expect(parseSealed(text)?.exam).toBe('P-1');
    expect(parseSealed('kein json {')).toBeNull();
    expect(parseSealed(JSON.stringify({ meta: { format: 'anderes' } }))).toBeNull();
    expect(parseSealed(JSON.stringify({ ...sealed, ct: 'xyz' }))).toBeNull();
    // Nach parseSealed lässt sich die Hülle weiterhin entsiegeln.
    const parsed = parseSealed(text)!;
    expect((await unsealSubmission(parsed, keys.private)).project).toEqual(project);
  });
});
