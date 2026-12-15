import { applyMeasure, attackEffect, backupCovers, DRILL_KINDS, drillScore, drillStars, INCIDENT_STRIDE, MEASURE_FOR, MEASURES, pickDrillKind, prepareDrill, recoveryStatus, restoreBackup, RECOVERY_MEASURES, seeded, STRIDE, type AttackEffect, type AttackKind, type Drill, type IncidentKind, type Measure, type Origin, type RecoveryMeasure, type RecoveryStatus, type Topology } from '../../core';
import { editor } from './editor.svelte';
import { session } from './session.svelte';

/**
 * Abwehr-Einsatz: Karte mit Zeitmesser und drei Schritten (Erkennen, Eindämmen, Bericht).
 * «training»: selbst gestartet (Werkzeuge → Abwehr-Training), der Angreifer läuft nur hier.
 * «class»: Angriff der Lehrperson; das Ergebnis geht mit dem nächsten Ping an den Server.
 * Physische Vorfälle (Brand, Überspannung, Diebstahl, Bad USB) laufen als «incident»: Erkennen heisst
 * hier, die betroffenen Geräte finden; Eindämmen heisst Wiederherstellen (Backup oder von Hand).
 */
export interface IncidentDrill {
  kind: IncidentKind;
  victims: string[];
  /** Netz vor dem Vorfall: Massstab für «wiederhergestellt». */
  before: Topology;
  /** Zeitpunkt des Vorfalls (Backups müssen älter sein). */
  at: number;
}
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
  /** «attack»: Angriff im Netz; «incident»: physischer Vorfall. */
  mode = $state<'attack' | 'incident'>('attack');
  incident = $state.raw<IncidentDrill | null>(null);
  /** Vorfall: Geräte zur Auswahl beim Erkennen und die gewählten. */
  victimOptions = $state<string[]>([]);
  picked = $state<string[]>([]);
  recoveryMeasures = $state<RecoveryMeasure[]>([]);
  recovery = $state<RecoveryStatus | null>(null);
  #usedBackup = false;
  /** Federation in der Klasse (Verbund); offline das Netz selbst. */
  netOf: (t: Topology) => Topology = (t) => t;

  get active() {
    return this.phase !== 'none';
  }

  /** Angreifer für die Simulation (nur im Training; in der Klasse kommt er von der Lehrperson). */
  get trainingAttack(): { id: number; kind: AttackKind } | null {
    return this.active && this.mode === 'attack' && this.source === 'training' && this.kind ? { id: this.id, kind: this.kind } : null;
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

  #reset(source: 'training' | 'class', mode: 'attack' | 'incident' = 'attack') {
    this.id++;
    this.source = source;
    this.mode = mode;
    if (mode === 'attack') this.incident = null;
    this.picked = [];
    this.recovery = null;
    this.#usedBackup = false;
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
    for (const kind of seeded(seed).shuffle([...DRILL_KINDS])) {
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
    const right = MEASURE_FOR[kind]!;
    const real = rnd.shuffle(MEASURES.slice(0, 6).filter((m) => m !== right)).slice(0, 2);
    const wrong = rnd.shuffle(MEASURES.slice(6)).slice(0, 3);
    this.measures = rnd.shuffle([right, ...real, ...wrong]);
    this.started = Date.now();
    this.busy = false;
    this.phase = 'detect';
    this.#note('response.tl.alarm');
  }

  /**
   * Physischer Vorfall (selbst geübt oder von der Lehrperson): Einsatz gleich beginnen. `before` ist das Netz
   * vor dem Vorfall. Ohne betroffene Geräte gibt es nichts zu tun.
   */
  startIncident(source: 'training' | 'class', id: number, kind: IncidentKind, victims: string[], before: Topology) {
    if (!victims.length) return;
    this.#reset(source, 'incident');
    this.#classIncident = id;
    this.kind = null;
    this.incident = { kind, victims, before, at: Date.now() };
    const rnd = seeded(Math.abs(id) % 2 ** 31 || 1);
    // Zur Auswahl: die betroffenen und bis zu vier andere Geräte, die vorher im Netz standen.
    const others = before.devices.filter((d) => !victims.includes(d.name) && d.type !== 'internet' && d.variant !== 'attacker' && !d.verbund && !d.verbundProvider).map((d) => d.name);
    this.victimOptions = rnd.shuffle([...victims, ...rnd.shuffle(others).slice(0, Math.max(3, 6 - victims.length))]);
    const wrong = rnd.shuffle(RECOVERY_MEASURES.slice(2)).slice(0, 2);
    this.recoveryMeasures = rnd.shuffle([...RECOVERY_MEASURES.slice(0, 2), ...wrong]);
    this.busy = false;
    this.phase = 'detect';
    this.#note('response.tl.incident', { kind: `incident.${kind}.title` });
  }

  #classIncident = 0;
  get classIncidentId() {
    return this.#classIncident;
  }

  togglePick(name: string) {
    if (this.phase !== 'detect') return;
    this.picked = this.picked.includes(name) ? this.picked.filter((n) => n !== name) : [...this.picked, name];
  }

  /** Vorfall erkennen: genau die betroffenen Geräte gewählt? */
  answerVictims() {
    if (this.phase !== 'detect' || !this.incident) return;
    const want = new Set(this.incident.victims);
    if (this.picked.length !== want.size || !this.picked.every((n) => want.has(n))) {
      this.wrong.detect++;
      this.feedback = { ok: false, key: 'response.incident.wrongVictims' };
      return;
    }
    this.feedback = null;
    this.#note('response.tl.found', { n: want.size });
    this.phase = 'contain';
  }

  /** Neuester Snapshot von vor dem Vorfall, der alle betroffenen Geräte enthält. */
  #backup() {
    const inc = this.incident;
    if (!inc) return undefined;
    return editor.snapshots.filter((s) => Date.parse(s.created) <= inc.at && backupCovers(s.topology, inc.before, inc.victims)).at(-1);
  }

  /** Wiederherstellen: Backup zurückspielen oder ein Irrweg. */
  tryRecovery(measure: RecoveryMeasure) {
    const inc = this.incident;
    if (this.phase !== 'contain' || !inc || this.busy) return;
    if (editor.viewOnly) {
      this.feedback = { ok: false, key: 'response.viewOnly' };
      return;
    }
    const name = `response.recover.${measure}.name`;
    if (measure !== 'restoreBackup') {
      this.wrong.measure++;
      this.feedback = { ok: false, key: `response.recover.${measure}.why` };
      this.#note('response.tl.tried', { measure: name });
      return;
    }
    const backup = this.#backup();
    if (!backup) {
      // Kein Fehler der Lernenden, aber eine Lehre: ohne Backup bleibt nur das Neu-Einrichten.
      this.feedback = { ok: false, key: 'response.incident.noBackup' };
      this.#note('response.tl.noBackup');
      return;
    }
    const restored = restoreBackup(editor.topology, backup.topology, inc.victims);
    if (restored !== editor.topology) editor.apply({ ok: true, value: restored });
    this.#usedBackup = true;
    const status = recoveryStatus(inc.before, restored, inc.victims);
    this.recovery = status;
    if (status.open.length) {
      this.feedback = { ok: false, key: 'response.incident.partly', params: { backup: backup.name, open: status.open.join(', ') } };
      this.#note('response.tl.measure', { measure: name });
      return;
    }
    this.feedback = { ok: true, key: 'response.recover.restoreBackup.done', params: { backup: backup.name } };
    this.#contained('response.tl.measure', { measure: name });
  }

  /** Vorfall: Netz geändert; sind alle Geräte wieder da wie vorher, ist der Einsatz eingedämmt. */
  noticeTopology(topology: Topology) {
    const inc = this.incident;
    if (this.mode !== 'incident' || this.phase !== 'contain' || !inc || this.busy) return;
    const status = recoveryStatus(inc.before, topology, inc.victims);
    this.recovery = status;
    if (status.open.length) return;
    this.self = !this.#usedBackup;
    this.feedback = { ok: true, key: this.self ? 'response.incident.selfDone' : 'response.incident.done' };
    this.#contained(this.self ? 'response.tl.rebuilt' : 'response.tl.restored');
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
    if (this.mode !== 'attack') return;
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
    if (this.phase !== 'report') return;
    const letter = this.mode === 'incident' ? (this.incident ? INCIDENT_STRIDE[this.incident.kind] : null) : this.kind ? STRIDE[this.kind] : null;
    if (!letter) return;
    if (option !== STRIDE_NAMES[letter]) {
      this.wrong.stride++;
      this.feedback = { ok: false, key: 'response.wrongStride' };
      return;
    }
    this.feedback = null;
    this.finished = Date.now();
    this.#note('response.tl.report');
    this.phase = 'done';
    if (this.source === 'class' && this.mode === 'incident') session.incidentResponse = { id: this.#classIncident, score: this.score, ms: this.finished - this.started };
    else if (this.source === 'class') session.attackResponse = { id: this.#classAttack, score: this.score, ms: this.finished - this.started };
  }

  close() {
    // Die Meldung oben ist mit der Karte erledigt.
    if (this.mode === 'incident' && this.incident) session.incident = null;
    this.id++;
    this.phase = 'none';
    this.kind = null;
    this.drill = null;
    this.incident = null;
    this.busy = false;
  }
}

export const drill = new DrillStore();
