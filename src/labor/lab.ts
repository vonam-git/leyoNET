/**
 * Labor auf leyonet.ch: ein kleines, echtes leyoNET im Browser. Dieselbe Simulation, dieselbe
 * Befehlszeile und dieselben Paketdetails wie die App, aber ohne Entwurf: Netz wählen, zusehen,
 * Befehle eingeben, Einstellungen ändern, Fehler finden. Nichts wird gespeichert oder übertragen.
 */
import {
  DEVICE_SPECS,
  Simulation,
  complete,
  configureHost,
  dissect,
  execute,
  getDevice,
  hasCli,
  mediumOf,
  prompt as cliPrompt,
  startSession,
  type Cable,
  type CliSession,
  type ConsoleLine,
  type Device,
  type PacketLogEntry,
  type Topology,
} from '../core';
import { encapsulationView, hexView, markBytes, osiLayersView } from '../ui/aufbau';
import { iconShapes } from '../ui/deviceIcons';
import { protocolClass, protocolOf, toRow } from '../ui/packets';
import { goalReached } from './check';
import { clear, h, s, vnode } from './dom';
import { language, t } from './i18n';
import { SCENARIOS, deviceId, scenarioTopology, type LabAction, type Scenario } from './scenarios';
import { TASKS, TASK_TITLES, TEXTS, type LabText } from './texts';

type Speed = 'realtime' | 'slow' | 'slower';
/** Wie in der App (sim.svelte.ts): Zeitlupe dehnt nur Übertragungen, Pausen werden übersprungen. */
const SLOWDOWN: Record<Speed, number> = { realtime: 1, slow: 300, slower: 1000 };
const MAX_FRAME_MS = 100;
const IDLE_PAUSE_MS = 250;
const MAX_SKIP_MS = 2000;
/** Höchstens so viele Zeilen in Paketliste und Konsole (Dauerping, OSPF-Hellos). */
const MAX_ROWS = 400;
const MAX_LINES = 300;
const APP = 'https://app.leyonet.ch/';
/** Meldungen der Server-Dienste gehören nicht in die Konsole (wie in der App). */
const SERVICE_PREFIXES = ['dhcpServer.', 'dnsServer.', 'http.', 'smtp.', 'pop3.', 'imap.'];

const L = (key: LabText) => TEXTS[language()][key];
/** Kurzer Gerätetyp («Router», «PC»), wie die App neue Geräte benennt. */
const typeLabel = (type: string) => t(`defaultName.${type}`);

interface CliState {
  session: CliSession;
  lines: string[];
  /** Ausgabe eines Pings oder Traceroutes aus der Befehlszeile: ab dieser Konsolenzeile anhängen. */
  pingFrom: number | null;
}

export class Lab {
  readonly root: HTMLElement;
  #scenario: Scenario = SCENARIOS[0]!;
  #topology!: Topology;
  #sim!: Simulation;
  #speed: Speed = 'slow';
  #paused = false;
  #visible = true;
  #frame = 0;
  #last = 0;
  #idleSince = 0;
  #selected = '';
  #selectedPacket: number | null = null;
  #renderedRows = 0;
  #cli = new Map<string, CliState>();
  #cut = new Map<string, Cable>();
  #shownConsole: ConsoleLine | undefined;
  #shownBrowser = '';

  // Bausteine der Oberfläche
  #select = h('select', { class: 'lab-select' });
  #playBtn = h('button', { type: 'button', class: 'btn btn-ink btn-small' });
  #speedSelect = h('select', { class: 'lab-speed' });
  #clock = h('span', { class: 'lab-clock', 'aria-live': 'off' });
  #appLink = h('a', { class: 'btn btn-line btn-small', href: APP });
  #about = h('p', { class: 'lab-about' });
  #task = h('div', { class: 'lab-task', hidden: true });
  #actions = h('div', { class: 'lab-actions', role: 'group' });
  #svg = s('svg', { class: 'lab-topo', role: 'group' }) as SVGSVGElement;
  #dots = s('g', { class: 'lab-dots' });
  #stageHint = h('p', { class: 'lab-hint' });
  #side = h('aside', { class: 'lab-side', 'aria-live': 'polite' });
  #rows = h('tbody');
  #packetsBox = h('div', { class: 'lab-packets', tabindex: 0 });
  #empty = h('p', { class: 'lab-empty' });
  #details = h('div', { class: 'lab-details' });
  // Gerätefenster (rechts): wird je nach Gerät neu gebaut
  #term: HTMLElement | null = null;
  #browserBox: HTMLElement | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    clear(root);
    root.classList.add('lab');
    this.#build();
    const wanted = SCENARIOS.find((x) => x.id === root.dataset.scenario) ?? SCENARIOS[0]!;
    this.load(wanted);
    // Nur rechnen, solange das Labor zu sehen ist (spart Akku).
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        this.#visible = entries.some((e) => e.isIntersecting);
        if (this.#visible) this.#kick();
      }).observe(root);
    }
  }

  // --- Aufbau ----------------------------------------------------------------------

  #build() {
    const lang = language();
    const demos = h('optgroup', { label: L('groupDemo') });
    const tasks = h('optgroup', { label: L('groupTask') });
    for (const sc of SCENARIOS) {
      const title = sc.challenge ? TASK_TITLES[lang][sc.id as keyof (typeof TASK_TITLES)['de']] : t(`demo.${sc.demo}.title`);
      (sc.challenge ? tasks : demos).append(h('option', { value: sc.id }, sc.fresh ? `${title} (${L('fresh')})` : title));
    }
    this.#select.append(demos, tasks);
    this.#select.addEventListener('change', () => this.load(SCENARIOS.find((x) => x.id === this.#select.value) ?? SCENARIOS[0]!));

    for (const sp of ['realtime', 'slow', 'slower'] as Speed[]) {
      const key = sp === 'realtime' ? 'speedRealtime' : sp === 'slow' ? 'speedSlow' : 'speedSlower';
      this.#speedSelect.append(h('option', { value: sp, selected: sp === this.#speed }, L(key)));
    }
    this.#speedSelect.addEventListener('change', () => {
      this.#speed = this.#speedSelect.value as Speed;
    });
    this.#playBtn.addEventListener('click', () => {
      this.#paused = !this.#paused;
      this.#updatePlay();
      this.#kick();
    });
    const skip = h('button', { type: 'button', class: 'btn btn-line btn-small', title: L('skipTitle') }, L('skip'));
    skip.addEventListener('click', () => {
      this.#fastForward(this.#sim.now + 5000);
      this.#kick();
    });
    const reset = h('button', { type: 'button', class: 'btn btn-line btn-small' }, L('reset'));
    reset.addEventListener('click', () => this.load(this.#scenario));
    this.#appLink.textContent = L('openApp');
    this.#appLink.target = '_blank';
    this.#appLink.rel = 'noopener';

    const bar = h(
      'div',
      { class: 'lab-bar' },
      h('label', { class: 'lab-field' }, h('span', {}, L('pick')), this.#select),
      h('span', { class: 'lab-controls' }, this.#playBtn, skip, reset, h('label', { class: 'lab-field' }, h('span', {}, L('speed')), this.#speedSelect)),
      h('span', { class: 'lab-clock-wrap' }, `${L('time')} `, this.#clock),
      this.#appLink,
    );

    this.#svg.setAttribute('aria-label', L('devices'));
    const stage = h('div', { class: 'lab-stage' }, this.#svg, this.#stageHint);

    const head = h('tr', {}, ...(['colNo', 'colTime', 'colRoute', 'colProto', 'colInfo'] as LabText[]).map((k) => h('th', { scope: 'col' }, L(k))));
    this.#packetsBox.setAttribute('aria-label', L('packets'));
    this.#packetsBox.append(h('table', {}, h('thead', {}, head), this.#rows), this.#empty);
    this.#empty.textContent = L('packetsEmpty');
    this.#rows.addEventListener('click', (e) => {
      const tr = (e.target as Element).closest('tr');
      if (tr?.dataset.id) this.#showPacket(Number(tr.dataset.id));
    });
    this.#rows.addEventListener('keydown', (e) => {
      const tr = (e.target as Element).closest('tr');
      if (tr?.dataset.id && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        this.#showPacket(Number(tr.dataset.id));
      }
    });
    // Feld zeigen: Bytes in der Hex-Ansicht markieren (wie in App und Wiki).
    const mark = (e: Event) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-start]');
      if (!target || !this.#details.contains(target)) return;
      markBytes(this.#details, Number(target.dataset.start), Number(target.dataset.len));
    };
    this.#details.addEventListener('mouseover', mark);
    this.#details.addEventListener('focusin', mark);

    this.root.append(
      bar,
      this.#about,
      this.#task,
      this.#actions,
      h('div', { class: 'lab-main' }, stage, this.#side),
      h(
        'div',
        { class: 'lab-bottom' },
        h('div', { class: 'lab-panel', role: 'region', 'aria-label': L('packets') }, h('h3', {}, L('packets')), this.#packetsBox),
        h('div', { class: 'lab-panel', role: 'region', 'aria-label': L('details') }, h('h3', {}, L('details')), this.#details),
      ),
      h('p', { class: 'lab-foot' }, L('footer')),
    );
  }

  /** Szenario laden: frische Simulation, Zeichnung, Knöpfe, Aufgabe. */
  load(scenario: Scenario) {
    this.#scenario = scenario;
    this.#select.value = scenario.id;
    this.#topology = scenarioTopology(scenario);
    this.#sim = new Simulation(this.#topology);
    this.#cli.clear();
    this.#cut.clear();
    this.#renderedRows = 0;
    this.#selectedPacket = null;
    this.#paused = false;
    this.#updatePlay();
    clear(this.#rows);
    this.#empty.hidden = false;
    this.#showDetailsHint();

    const lang = language();
    this.#about.textContent = t(`demo.${scenario.demo}.text`);
    this.#appLink.href = `${APP}?schaufenster=${encodeURIComponent(scenario.demo)}`;
    this.#stageHint.textContent = scenario.cut ? `${L('deviceHint')} ${L('cutHint')}` : L('deviceHint');
    this.#buildTask(lang);
    this.#buildActions();
    this.#drawTopology();
    this.#select$(deviceId(this.#topology, scenario.focus) ?? this.#topology.devices[0]!.id);
    if (scenario.warmup) this.#fastForward(scenario.warmup);
    this.#kick();
  }

  /** Ohne Animation bis `time` rechnen (viele Ereignisse: in Portionen wie im Demo-Test). */
  #fastForward(time: number) {
    while (this.#sim.now < time && this.#sim.runUntil(time) > 0);
    this.#sim.advanceClock(time);
    this.#refresh();
  }

  #buildTask(lang: 'de' | 'en') {
    const sc = this.#scenario;
    clear(this.#task);
    this.#task.hidden = !sc.challenge;
    if (!sc.challenge) return;
    const info = TASKS[lang][sc.id as keyof (typeof TASKS)['de']];
    const result = h('p', { class: 'lab-result', role: 'status' });
    const btn = h('button', { type: 'button', class: 'btn btn-ink btn-small' }, L('check'));
    btn.addEventListener('click', () => {
      result.textContent = L('checking');
      result.className = 'lab-result';
      // Erst zeichnen lassen, dann rechnen (die Prüfung läuft einige Sekunden Simulationszeit).
      setTimeout(() => {
        const ok = goalReached(this.#topology, sc.challenge!.goal);
        result.textContent = ok ? L('solved') : `${L('notSolved')}${info.hint}`;
        result.className = `lab-result ${ok ? 'ok' : 'no'}`;
      }, 30);
    });
    this.#task.append(h('p', {}, h('strong', {}, `${L('task')}: `), info.text), h('div', { class: 'lab-task-row' }, btn, result));
  }

  #buildActions() {
    clear(this.#actions);
    this.#actions.setAttribute('aria-label', L('quick'));
    this.#actions.append(h('span', { class: 'lab-actions-label' }, L('quick')));
    for (const action of this.#scenario.actions) {
      const label = 'command' in action ? action.command : 'browse' in action ? action.browse.replace(/^https?:\/\//, '') : action.cli.at(-1)!;
      const btn = h('button', { type: 'button', class: 'lab-chip' }, h('b', {}, action.device), ` ${label}`);
      btn.addEventListener('click', () => this.#run(action));
      this.#actions.append(btn);
    }
  }

  // --- Zeichnung -------------------------------------------------------------------

  #drawTopology() {
    const svg = this.#svg;
    clear(svg);
    const devices = this.#topology.devices;
    const xs = devices.map((d) => d.position.x);
    const ys = devices.map((d) => d.position.y);
    const minX = Math.min(...xs) - 90;
    const maxX = Math.max(...xs) + 90;
    const minY = Math.min(...ys) - 50;
    const maxY = Math.max(...ys) + 75;
    svg.setAttribute('viewBox', `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);

    const cables = s('g', { class: 'lab-cables' });
    for (const cable of [...this.#topology.cables, ...this.#cut.values()]) {
      const a = getDevice(this.#topology, cable.a.device);
      const b = getDevice(this.#topology, cable.b.device);
      if (!a || !b) continue;
      const isCut = this.#cut.has(cable.id);
      const line = s('line', {
        class: `lab-cable m-${mediumOf(cable)}${isCut ? ' cut' : ''}${this.#scenario.cut ? ' cuttable' : ''}`,
        x1: a.position.x,
        y1: a.position.y,
        x2: b.position.x,
        y2: b.position.y,
      });
      if (this.#scenario.cut) {
        line.setAttribute('tabindex', '0');
        line.setAttribute('role', 'button');
        line.setAttribute('aria-label', `${a.name} – ${b.name}: ${isCut ? L('cableCut') : L('cutHint')}`);
        const toggle = () => this.#toggleCable(cable);
        line.addEventListener('click', toggle);
        line.addEventListener('keydown', (e) => {
          if ((e as KeyboardEvent).key === 'Enter') toggle();
        });
      }
      cables.append(line);
    }
    svg.append(cables);

    const group = s('g', { class: 'lab-devices' });
    for (const device of devices) {
      const role = DEVICE_SPECS[device.type].role;
      const ip = device.interfaces.find((i) => i.ip)?.ip ?? device.svis?.find((v) => v.ip)?.ip ?? '';
      const g = s(
        'g',
        { class: `lab-dev role-${role}${device.id === this.#selected ? ' on' : ''}`, transform: `translate(${device.position.x} ${device.position.y})`, tabindex: 0, role: 'button', 'aria-label': `${device.name} (${typeLabel(device.type)})`, 'data-id': device.id },
        s('rect', { class: 'lab-dev-bg', x: -34, y: -30, width: 68, height: 60, rx: 10 }),
        s('g', { class: 'dev-icon' }, ...iconShapes(device.type).map((shape) => s(shape.tag, { ...(shape.cls ? { class: shape.cls } : {}), ...shape.attrs }))),
        s('text', { class: 'lab-name', y: 46, 'text-anchor': 'middle' }, device.name),
        ip ? s('text', { class: 'lab-ip', y: 60, 'text-anchor': 'middle' }, ip) : null,
      );
      g.addEventListener('click', () => this.#select$(device.id));
      g.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
          e.preventDefault();
          this.#select$(device.id);
        }
      });
      group.append(g);
    }
    svg.append(group, this.#dots);
  }

  #toggleCable(cable: Cable) {
    if (this.#cut.has(cable.id)) {
      this.#cut.delete(cable.id);
      this.#topology = { ...this.#topology, cables: [...this.#topology.cables, cable] };
    } else {
      this.#cut.set(cable.id, cable);
      this.#topology = { ...this.#topology, cables: this.#topology.cables.filter((c) => c.id !== cable.id) };
    }
    this.#sim.updateTopology(this.#topology);
    this.#drawTopology();
    this.#kick();
  }

  #drawDots() {
    const sim = this.#sim;
    clear(this.#dots);
    for (const entry of sim.getInFlight()) {
      const from = getDevice(this.#topology, entry.from.device);
      const to = getDevice(this.#topology, entry.to.device);
      if (!from || !to) continue;
      const raw = Math.min(1, Math.max(0, (sim.now - entry.sent) / Math.max(entry.arrives - entry.sent, 1e-9)));
      const p = from.position;
      const q = to.position;
      const length = Math.hypot(q.x - p.x, q.y - p.y);
      const edge = length > 90 ? 34 / length : 0;
      const k = edge + (1 - 2 * edge) * raw;
      const proto = protocolOf(entry.frame);
      this.#dots.append(
        s('circle', { class: `lab-dot proto-${protocolClass(proto)}`, r: 8, cx: p.x + (q.x - p.x) * k, cy: p.y + (q.y - p.y) * k }, s('title', {}, proto)),
      );
    }
  }

  // --- Ablauf ----------------------------------------------------------------------

  #updatePlay() {
    this.#playBtn.textContent = this.#paused ? L('resume') : L('pause');
    this.#playBtn.setAttribute('aria-pressed', String(this.#paused));
  }

  #kick() {
    if (this.#frame || !this.#visible) return;
    this.#last = performance.now();
    this.#frame = requestAnimationFrame(this.#loop);
  }

  #advance(elapsed: number, now: number): number {
    const sim = this.#sim;
    if (this.#speed === 'realtime') return sim.runUntil(sim.now + elapsed);
    if (sim.getInFlight().length > 0) {
      this.#idleSince = now;
      return sim.runUntil(sim.now + elapsed / SLOWDOWN[this.#speed]);
    }
    const next = sim.nextEventTime();
    if (next === undefined || next - sim.now > MAX_SKIP_MS) return sim.runUntil(sim.now + elapsed);
    if (now - this.#idleSince < IDLE_PAUSE_MS) return 0;
    this.#idleSince = now;
    return sim.runUntil(next);
  }

  #loop = (now: number) => {
    this.#frame = 0;
    const elapsed = Math.min(now - this.#last, MAX_FRAME_MS);
    this.#last = now;
    const processed = this.#paused ? 0 : this.#advance(elapsed, now);
    this.#drawDots();
    if (processed > 0) this.#refresh();
    this.#clock.textContent = `${(this.#sim.now / 1000).toFixed(3)} s`;
    if (this.#visible && !document.hidden) this.#frame = requestAnimationFrame(this.#loop);
  };

  /** Neue Pakete, Konsole und Browser des gewählten Geräts nachführen. */
  #refresh() {
    const log = this.#sim.getPacketLog();
    if (log.length < this.#renderedRows) {
      clear(this.#rows);
      this.#renderedRows = 0;
    }
    const box = this.#packetsBox;
    const follow = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    for (const entry of log.slice(this.#renderedRows)) this.#rows.append(this.#row(entry));
    this.#renderedRows = log.length;
    while (this.#rows.childElementCount > MAX_ROWS) this.#rows.firstElementChild!.remove();
    this.#empty.hidden = log.length > 0;
    if (follow) box.scrollTop = box.scrollHeight;
    this.#updateTerminal();
  }

  #row(entry: PacketLogEntry): HTMLTableRowElement {
    const row = toRow(this.#topology, entry);
    const tr = h(
      'tr',
      { class: `proto-${protocolClass(row.protocol)}${row.lost ? ' lost' : ''}${entry.id === this.#selectedPacket ? ' on' : ''}`, 'data-id': entry.id, tabindex: 0 },
      h('td', {}, String(row.id)),
      h('td', {}, row.time),
      h('td', {}, row.route),
      h('td', { class: 'lab-proto' }, row.protocol),
      h('td', {}, row.info),
    );
    return tr;
  }

  #showDetailsHint() {
    clear(this.#details);
    this.#details.append(h('p', { class: 'lab-hint' }, L('detailsHint')));
  }

  #showPacket(id: number) {
    const entry = this.#sim.getPacketLog().find((e) => e.id === id);
    if (!entry) return;
    this.#selectedPacket = id;
    for (const tr of this.#rows.querySelectorAll('tr.on')) tr.classList.remove('on');
    this.#rows.querySelector(`tr[data-id="${id}"]`)?.classList.add('on');
    const cable = this.#topology.cables.find((c) => c.id === entry.cable) ?? this.#cut.get(entry.cable);
    const wire = dissect(entry.frame, cable ? mediumOf(cable) : 'tp');
    clear(this.#details);
    const row = toRow(this.#topology, entry);
    this.#details.append(
      h('p', { class: 'lab-detail-head' }, h('strong', {}, `${row.id} · ${row.protocol}`), ` ${row.route}`),
      vnode(osiLayersView(wire, t, { showEmpty: false, formats: true })),
      vnode(encapsulationView(wire, t)),
    );
    if (wire.bytes.length > 0) this.#details.append(h('h4', {}, L('hex')), vnode(hexView(wire.bytes, L('hex'))));
  }

  // --- Geräte ----------------------------------------------------------------------

  #select$(id: string) {
    this.#selected = id;
    for (const g of this.#svg.querySelectorAll('.lab-dev')) g.classList.toggle('on', g.getAttribute('data-id') === id);
    this.#buildSide();
  }

  #device(): Device | undefined {
    return getDevice(this.#topology, this.#selected);
  }

  #buildSide() {
    const side = this.#side;
    clear(side);
    this.#term = null;
    this.#browserBox = null;
    this.#shownConsole = undefined;
    this.#shownBrowser = '';
    const device = this.#device();
    if (!device) return;
    const role = DEVICE_SPECS[device.type].role;
    side.append(
      h(
        'header',
        { class: 'lab-side-head' },
        (() => {
          const icon = s('svg', { class: `dev-icon role-${role}`, viewBox: '-28 -24 56 48', width: 40, height: 34, 'aria-hidden': 'true' });
          for (const shape of iconShapes(device.type)) icon.append(s(shape.tag, { ...(shape.cls ? { class: shape.cls } : {}), ...shape.attrs }));
          return icon;
        })(),
        h('div', {}, h('strong', {}, device.name), h('span', {}, typeLabel(device.type))),
      ),
    );
    if (hasCli(device.type)) this.#buildCli(device);
    else if (role === 'endpoint') this.#buildHost(device);
    else side.append(h('p', { class: 'lab-hint' }, L('noCli')));
  }

  /** Endgerät: Einstellungen, Konsole, Browser. */
  #buildHost(device: Device) {
    if (!device.dhcp && !device.dhcpServer) {
      const iface = device.interfaces[0];
      const field = (name: string, label: string, value: string) =>
        h('label', { class: 'lab-input' }, h('span', {}, label), h('input', { name, value, spellcheck: 'false', autocomplete: 'off', inputmode: 'decimal' }));
      const msg = h('p', { class: 'lab-form-msg', role: 'status' });
      const form = h(
        'form',
        { class: 'lab-host' },
        h('h4', {}, L('host')),
        field('ip', L('ip'), iface?.ip ?? ''),
        field('mask', L('mask'), iface?.mask ?? ''),
        field('gateway', L('gateway'), device.gateway ?? ''),
        field('dns', L('dns'), device.dns ?? ''),
        h('button', { type: 'submit', class: 'btn btn-line btn-small' }, L('apply')),
        msg,
      );
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const data = new FormData(form);
        const get = (k: string) => String(data.get(k) ?? '').slice(0, 64);
        const result = configureHost(this.#topology, device.id, { ip: get('ip'), mask: get('mask'), gateway: get('gateway'), dns: get('dns') });
        if (!result.ok) {
          msg.textContent = t(`error.${result.error.code}`, result.error.params);
          msg.className = 'lab-form-msg no';
          return;
        }
        this.#topology = result.value;
        this.#sim.updateTopology(this.#topology);
        msg.textContent = L('applied');
        msg.className = 'lab-form-msg ok';
        this.#drawTopology();
        this.#kick();
      });
      this.#side.append(form);
    }
    this.#browserBox = h('div', { class: 'lab-browser', hidden: true });
    this.#term = h('div', { class: 'lab-term', role: 'log', tabindex: 0 });
    const input = h('input', { class: 'lab-term-input', 'aria-label': L('console'), spellcheck: 'false', autocomplete: 'off', maxlength: 200 });
    const form = h('form', { class: 'lab-term-form' }, h('span', { class: 'lab-prompt' }, 'C:\\>'), input);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const line = input.value.trim();
      input.value = '';
      if (line) this.#hostCommand(device.id, line);
    });
    this.#side.append(this.#browserBox, h('h4', {}, L('console')), this.#term, form, h('p', { class: 'lab-hint' }, L('consoleHint')));
    this.#updateTerminal();
  }

  #hostCommand(id: string, line: string) {
    if (/^(cls|clear)$/i.test(line)) this.#sim.clearConsole(id);
    else this.#sim.runCommand(id, line);
    this.#paused = false;
    this.#updatePlay();
    this.#refresh();
    this.#kick();
  }

  /** Router, Switch, Firewall, WLC, Access Point: Befehlszeile wie in der App. */
  #buildCli(device: Device) {
    const state = this.#cliState(device);
    this.#term = h('div', { class: 'lab-term lab-cli', role: 'log', tabindex: 0 });
    const promptEl = h('span', { class: 'lab-prompt' });
    const input = h('input', { class: 'lab-term-input', 'aria-label': L('cli'), spellcheck: 'false', autocomplete: 'off', maxlength: 200 });
    const form = h('form', { class: 'lab-term-form' }, promptEl, input);
    const sync = () => {
      promptEl.textContent = cliPrompt(this.#topology, state.session);
      this.#updateTerminal();
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const line = input.value;
      input.value = '';
      this.#cliRun(device.id, line);
      sync();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const done = complete(state.session, input.value, this.#env(device.id));
        if (done !== null) input.value = done;
      } else if (e.key === '?') {
        e.preventDefault();
        this.#cliRun(device.id, `${input.value}?`, input.value);
        sync();
      }
    });
    this.#side.append(h('h4', {}, L('cli')), this.#term, form, h('p', { class: 'lab-hint' }, L('cliHint')));
    sync();
  }

  #cliState(device: Device): CliState {
    let state = this.#cli.get(device.id);
    if (!state) {
      const start = startSession(device);
      state = { session: start.session, lines: start.lines, pingFrom: null };
      this.#cli.set(device.id, state);
    }
    return state;
  }

  #env(id: string) {
    return { topology: this.#topology, state: this.#sim.getDeviceState(id), now: this.#sim.now };
  }

  /** Eine Zeile in der Befehlszeile ausführen (auch für die Knöpfe). */
  #cliRun(id: string, line: string, echo = line) {
    const device = getDevice(this.#topology, id);
    if (!device) return;
    const state = this.#cliState(device);
    const before = cliPrompt(this.#topology, state.session);
    const result = execute(state.session, line, this.#env(id));
    state.lines.push(`${before}${echo}`, ...result.lines);
    if (result.topology) {
      this.#topology = result.topology;
      this.#sim.updateTopology(this.#topology);
      this.#drawTopology();
    }
    if (result.action) {
      const a = result.action;
      state.pingFrom = this.#sim.getDeviceState(id).console.length;
      if (a.kind === 'tftp') {
        const { kind: _k, ...request } = a;
        this.#sim.tftp(id, request);
      } else if (a.kind === 'ping') this.#sim.ping(id, a.target, 1, a.vrf, { ...(a.count ? { count: a.count } : {}), ...(a.source ? { source: a.source } : {}) });
      else this.#sim.traceroute(id, a.target, 1, a.vrf);
      this.#paused = false;
      this.#updatePlay();
      this.#kick();
    }
    state.session = result.close ? startSession(device).session : result.session;
    if (state.lines.length > MAX_LINES) state.lines.splice(0, state.lines.length - MAX_LINES);
  }

  /** Konsole bzw. Befehlszeile des gewählten Geräts neu zeichnen, wenn sich etwas geändert hat. */
  #updateTerminal() {
    const term = this.#term;
    const device = this.#device();
    if (!term || !device) return;
    const follow = term.scrollTop + term.clientHeight >= term.scrollHeight - 24;
    const state = this.#sim.getDeviceState(device.id);
    if (hasCli(device.type)) {
      const cli = this.#cliState(device);
      // Ausgabe von ping/traceroute aus der Simulation anhängen.
      if (cli.pingFrom !== null) {
        const fresh = state.console.slice(cli.pingFrom);
        cli.pingFrom = state.console.length;
        for (const l of fresh) if (l.code !== 'cmd.echo') cli.lines.push(t(`console.${l.code}`, l.params));
        if (fresh.some((l) => l.code === 'ping.summary' || l.code === 'tracert.done' || l.code.startsWith('tftp.'))) cli.pingFrom = null;
      }
      if (term.childElementCount === cli.lines.length && term.lastElementChild?.textContent === cli.lines.at(-1)) return;
      clear(term);
      for (const line of cli.lines) term.append(h('div', {}, line));
    } else {
      const lines = state.console.filter((l) => !SERVICE_PREFIXES.some((p) => l.code.startsWith(p))).slice(-MAX_LINES);
      if (lines.at(-1) !== this.#shownConsole || (lines.length === 0 && term.childElementCount > 0)) {
        this.#shownConsole = lines.at(-1);
        clear(term);
        for (const l of lines) {
          term.append(
            l.code === 'cmd.echo'
              ? h('div', { class: 'echo' }, h('span', { class: 'lab-prompt' }, 'C:\\>'), ` ${l.params?.line ?? ''}`)
              : h('div', { class: /fail|error|timeout|unreachable|denied|refused/i.test(l.code) ? 'bad' : '' }, t(`console.${l.code}`, l.params)),
          );
        }
      }
      this.#updateBrowser(state.browser);
    }
    if (follow) term.scrollTop = term.scrollHeight;
  }

  #updateBrowser(browser: ReturnType<Simulation['getDeviceState']>['browser']) {
    const box = this.#browserBox;
    if (!box || !browser) return;
    const key = `${browser.url}|${browser.status}|${browser.steps.length}`;
    if (key === this.#shownBrowser) return;
    this.#shownBrowser = key;
    box.hidden = false;
    clear(box);
    const body = browser.response?.body ?? '';
    // Nur Text der Seite, nie HTML einsetzen.
    const title = /<title>([^<]*)<\/title>/i.exec(body)?.[1] ?? '';
    const text = body
      .replace(/<(script|style|title)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 400);
    box.append(
      h('h4', {}, L('browser')),
      h('div', { class: 'lab-url' }, browser.url),
      ...(browser.response ? [h('div', { class: 'lab-page' }, title ? h('strong', {}, title) : null, h('p', {}, text))] : []),
      h('ol', { class: 'lab-steps' }, ...browser.steps.slice(-8).map((st) => h('li', {}, t(`console.${st.code}`, st.params)))),
    );
  }

  /** Knopf: Gerät wählen und Befehl ausführen. */
  #run(action: LabAction) {
    const id = deviceId(this.#topology, action.device);
    if (!id) return;
    if (id !== this.#selected) this.#select$(id);
    if ('command' in action) this.#hostCommand(id, action.command);
    else if ('browse' in action) {
      this.#sim.browse(id, action.browse);
      this.#paused = false;
      this.#updatePlay();
      this.#kick();
    } else {
      const device = getDevice(this.#topology, id)!;
      const state = this.#cliState(device);
      // Aus einem Untermodus erst zurück in den privilegierten Modus.
      if (state.session.mode !== 'user' && state.session.mode !== 'enable') this.#cliRun(id, 'end');
      for (const line of action.cli) {
        if (line === 'enable' && state.session.mode === 'enable') continue;
        this.#cliRun(id, line);
      }
      this.#buildSide();
    }
    this.#refresh();
  }
}
