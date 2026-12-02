import { applyMeasure, attackEffect, drillScore, drillStars, MEASURE_FOR, MEASURES, pickDrillKind, prepareDrill, seeded, STRIDE, type AttackEffect, type AttackKind, type Drill, type Measure, type Origin, type Topology } from '../../core';
import { editor } from './editor.svelte';
import { session } from './session.svelte';

/**
 * Abwehr-Einsatz: Karte mit Zeitmesser und drei Schritten (Erkennen, Eindämmen, Bericht).
 * «training»: selbst gestartet (Werkzeuge → Abwehr-Training), der Angreifer läuft nur hier.
 * «class»: Angriff der Lehrperson; das Ergebnis geht mit dem nächsten Ping an den Server.
 */
/** «waiting»: Angriff der Lehrperson findet im Netz (noch) kein Ziel; die Karte wartet, bis er wirkt. */
export type Phase = 'loading' | 'waiting' | 'detect' | 'contain' | 'report' | 'done' | 'none';
export interface TimelineEntry {
  ms: number;
  key: string;
  params?: Record<string, string | number>;
}
export interface Feedback {
  ok: boolean;
  key: string;
  params?: Record<string, string | number>;
}

/** Wie lange ein Training höchstens sucht, bevor es aufgibt (Anzahl Angriffsarten). */
const STRIDE_NAMES = { S: 'Spoofing', T: 'Tampering', R: 'Repudiation', I: 'Information Disclosure', D: 'Denial of Service', E: 'Elevation of Privilege' } as const;
export const STRIDE_OPTIONS = Object.values(STRIDE_NAMES);

const delay = () => new Promise<void>((r) => setTimeout(r, 30));
const randomSeed = () => (crypto.getRandomValues(new Uint32Array(1))[0]! % 2 ** 31) || 1;

class DrillStore {
  /** Laufender Einsatz (null: keiner). */
  id = $state(0);
  source = $state<'training' | 'class'>('training');
  kind = $state<AttackKind | null>(null);
  drill = $state<Drill | null>(null);
  phase = $state<Phase>('none');
  started = $state(0);
  finished = $state(0);
  minimized = $state(false);
  busy = $state(false);
  feedback = $state<Feedback | null>(null);
  answer = $state<{ kind?: AttackKind; origin?: Origin }>({});
  wrong = $state({ detect: 0, measure: 0, stride: 0 });
  self = $state(false);
  timeline = $state<TimelineEntry[]>([]);
  measures = $state<Measure[]>([]);
  /** Training: Wirkung des Angriffs auf das aktuelle Netz (in der Klasse: session.attackEffect). */
  effect = $state<AttackEffect | null>(null);
  /** Federation in der Klasse (Verbund); offline das Netz selbst. */
  netOf: (t: Topology) => Topology = (t) => t;

  get active() {
    return this.phase !== 'none';
  }

  /** Angreifer für die Simulation (nur im Training; in der Klasse kommt er von der Lehrperson). */
  get trainingAttack(): { id: number; kind: AttackKind } | null {
    return this.active && this.source === 'training' && this.kind ? { id: this.id, kind: this.kind } : null;
  }

  get seconds() {
    return Math.round(((this.finished || Date.now()) - this.started) / 1000);
  }

  get score() {
    return drillScore({ detectWrong: this.wrong.detect, measureWrong: this.wrong.measure, strideWrong: this.wrong.stride, seconds: this.seconds, self: this.self });
  }

  get stars() {
    return drillStars(this.score);
  }

  #note(key: string, params?: TimelineEntry['params']) {
    this.timeline = [...this.timeline, { ms: Date.now() - this.started, key, ...(params ? { params } : {}) }];
  }

  #reset(source: 'training' | 'class') {
    this.id++;
    this.source = source;
    this.drill = null;
    this.feedback = null;
    this.answer = {};
    this.wrong = { detect: 0, measure: 0, stride: 0 };
    this.self = false;
    this.timeline = [];
    this.effect = null;
    this.finished = 0;
    this.minimized = false;
    this.started = Date.now();
  }

  /** Selbst gestartetes Training: einen Angriff suchen, der in diesem Netz wirkt. */
  async startTraining(): Promise<boolean> {
    this.#reset('training');
    this.phase = 'loading';
    this.busy = true;
    const id = this.id;
    const net = this.netOf(editor.topology);
    const seed = randomSeed();
    // Jede Art in einem eigenen Schritt, damit die Oberfläche dazwischen zeichnen kann.
    const tried = new Map<AttackKind, boolean>();
    for (const kind of seeded(seed).shuffle(['arpSpoof', 'synFlood', 'sshGuess', 'dhcpRogue', 'macFlood'] as AttackKind[])) {
      await delay();
      if (id !== this.id) return false;
      tried.set(kind, attackEffect(net, kind) === 'effective');
      if (tried.get(kind)) break;
    }
    const kind = pickDrillKind(net, seed, (k) => tried.get(k) ?? false);
    if (!kind) {
      this.busy = false;
      this.phase = 'none';
      return false;
    }
    await this.#begin(kind, seed, id);
    return true;
  }

  /** Angriff der Lehrperson (neu angekommen). */
  async startClass(attack: { id: number; kind: AttackKind }) {
    this.#reset('class');
    this.phase = 'loading';
    this.busy = true;
    this.#classAttack = attack.id;
    this.kind = attack.kind;
    const id = this.id;
    await delay();
    if (id !== this.id) return;
    // Ohne Ziel (z.B. kein Webserver beim SYN-Flood) gäbe es nichts zu erkennen und jede Änderung sähe wie Abwehr aus.
    if (attackEffect(this.netOf(editor.topology), attack.kind) === 'noTarget') {
      this.busy = false;
      this.phase = 'waiting';
      return;
    }
    await this.#begin(attack.kind, attack.id * 7919 + 1, id);
  }

  #classAttack = 0;
  get classAttackId() {
    return this.#classAttack;
  }

  async #begin(kind: AttackKind, seed: number, id: number) {
    this.kind = kind;
    await delay();
    if (id !== this.id) return;
    const drill = prepareDrill(this.netOf(editor.topology), kind, seed);
    if (id !== this.id) return;
    this.drill = drill ?? { kind, origin: 'inside', options: [kind], evidence: [{ device: '', time: 0, key: `response.symptom.${kind}` }] };
    // Sechs Massnahmen: die richtige, zwei andere echte, drei Irrwege.
    const rnd = seeded(seed + 1);
    const right = MEASURE_FOR[kind];
    const real = rnd.shuffle(MEASURES.slice(0, 6).filter((m) => m !== right)).slice(0, 2);
    const wrong = rnd.shuffle(MEASURES.slice(6)).slice(0, 3);
    this.measures = rnd.shuffle([right, ...real, ...wrong]);
    this.started = Date.now();
    this.busy = false;
    this.phase = 'detect';
    this.#note('response.tl.alarm');
  }

  /** Erkennen: Art und Herkunft. Beide richtig: weiter zum Eindämmen. */
  answerDetect(kind?: AttackKind, origin?: Origin) {
    if (this.phase !== 'detect' || !this.drill) return;
    if (kind) {
      if (kind === this.drill.kind) {
        this.answer = { ...this.answer, kind };
        this.feedback = null;
      } else {
        this.wrong.detect++;
        this.feedback = { ok: false, key: 'response.wrongKind', params: { kind: `attack.kind.${kind}` } };
      }
    }
    if (origin) {
      if (origin === this.drill.origin) {
        this.answer = { ...this.answer, origin };
        this.feedback = null;
      } else {
        this.wrong.detect++;
        this.feedback = { ok: false, key: `response.wrongOrigin.${origin}` };
      }
    }
    if (this.answer.kind && this.answer.origin) {
      this.#note('response.tl.detected', { kind: `attack.kind.${this.drill.kind}` });
      this.phase = 'contain';
    }
  }

  /** Eindämmen mit einer Massnahme: wird in der Simulation geprüft, nur eine wirksame wird übernommen. */
  async tryMeasure(measure: Measure) {
    if (this.phase !== 'contain' || !this.kind || this.busy) return;
    // Lehrperson bearbeitet die Session (oder nur Zusehen): nichts am Netz ändern.
    if (editor.viewOnly) {
      this.feedback = { ok: false, key: 'response.viewOnly' };
      return;
    }
    const kind = this.kind;
    const before = editor.topology;
    const applied = applyMeasure(before, measure);
    if (applied === before) {
      this.wrong.measure++;
      this.feedback = { ok: false, key: `response.measure.${measure}.why` };
      this.#note('response.tl.tried', { measure: `response.measure.${measure}.name` });
      return;
    }
    this.busy = true;
    this.feedback = null;
    await delay();
    const id = this.id;
    const effect = attackEffect(this.netOf(applied), kind);
    this.busy = false;
    if (id !== this.id || editor.topology !== before || editor.viewOnly) return;
    if (effect !== 'effective') {
      editor.apply({ ok: true, value: applied });
      this.feedback = { ok: true, key: `response.measure.${measure}.done` };
      this.#contained('response.tl.measure', { measure: `response.measure.${measure}.name` });
    } else {
      this.wrong.measure++;
      this.feedback = { ok: false, key: 'response.notHelping', params: { why: `response.measure.${measure}.why` } };
      this.#note('response.tl.tried', { measure: `response.measure.${measure}.name` });
    }
  }

  /** Das Netz hat sich geändert und der Angriff wirkt nicht mehr: selbst eingerichtet. */
  noticeEffect(effect: AttackEffect | null) {
    // Wartet die Karte und wirkt der Angriff jetzt (Netz weitergebaut): Einsatz beginnen.
    if (this.phase === 'waiting' && effect === 'effective' && this.kind) {
      this.phase = 'loading';
      this.busy = true;
      void this.#begin(this.kind, this.#classAttack * 7919 + 1, this.id);
      return;
    }
    // Selbst eingedämmt zählt nur, wenn der Angriff abgewehrt ist. «Kein Ziel» heisst meist: Dienst oder Gerät
    // entfernt (kein Schutz); nur beim SSH-Raten ist «SSH aus» eine echte Abwehr.
    const stopped = effect === 'blocked' || (effect === 'noTarget' && this.kind === 'sshGuess');
    if (this.phase === 'contain' && stopped && !this.busy) {
      this.self = true;
      this.feedback = { ok: true, key: 'response.selfDone' };
      this.#contained('response.tl.self');
    }
  }

  #contained(key: string, params?: TimelineEntry['params']) {
    this.#note(key, params);
    this.phase = 'report';
  }

  /** Bericht: STRIDE-Kategorie. */
  answerStride(option: string) {
    if (this.phase !== 'report' || !this.kind) return;
    if (option !== STRIDE_NAMES[STRIDE[this.kind]]) {
      this.wrong.stride++;
      this.feedback = { ok: false, key: 'response.wrongStride' };
      return;
    }
    this.feedback = null;
    this.finished = Date.now();
    this.#note('response.tl.report');
    this.phase = 'done';
    if (this.source === 'class') session.attackResponse = { id: this.#classAttack, score: this.score, ms: this.finished - this.started };
  }

  close() {
    this.id++;
    this.phase = 'none';
    this.kind = null;
    this.drill = null;
    this.busy = false;
  }
}

export const drill = new DrillStore();
