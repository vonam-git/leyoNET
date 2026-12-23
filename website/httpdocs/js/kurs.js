/* leyoNET IPv6-Kurs: Einheiten als Reiter, «Erledigt» je Aufgabe, Fortschritt im Browser.
   Gespeichert wird nur im eigenen Browser (localStorage, Schlüssel «leyonet.kurs.ipv6»):
   welche Aufgaben abgehakt sind und welcher Reiter offen war. Nichts geht an einen Server,
   keine Cookies. Ohne Skript stehen alle Einheiten untereinander. */
(() => {
  'use strict';
  const nav = document.querySelector('.kurs-nav');
  const units = [...document.querySelectorAll('.kurs-unit')];
  if (!nav || !units.length) return;
  const EN = document.documentElement.lang.startsWith('en');
  const L = (de, en) => (EN ? en : de);
  const KEY = 'leyonet.kurs.' + (['telefonie', 'wlan', 'ipv4', 'elektronik'].find((k) => location.pathname.includes(k)) || 'ipv6');
  const ID = /^e[1-9]-(u|r|c)\d{1,2}$|^e[1-9]-labor$/;

  // --- Speicher (fehlt er oder ist er gesperrt, gilt der Fortschritt nur bis zum Neuladen) ---------
  const load = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      const done = Array.isArray(raw.done) ? raw.done.filter((x) => typeof x === 'string' && ID.test(x)).slice(0, 300) : [];
      const tab = typeof raw.tab === 'string' && /^(einheit-[1-9]|lehrpersonen)$/.test(raw.tab) ? raw.tab : null;
      return { done: new Set(done), tab };
    } catch {
      return { done: new Set(), tab: null };
    }
  };
  const state = load();
  // Gespeichert wird erst, wenn etwas abgehakt ist; ohne Häkchen bleibt der Speicher leer.
  const save = () => {
    try {
      if (!state.done.size) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify({ v: 1, done: [...state.done], tab: state.tab }));
    } catch {
      /* Speicher voll oder gesperrt: dann eben nur bis zum Neuladen. */
    }
  };

  // --- «Erledigt» an jede Aufgabe ---------------------------------------------------------------------
  const tick = (host, id, label) => {
    const wrap = document.createElement('label');
    wrap.className = 'kurs-done';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.id = id;
    box.checked = state.done.has(id);
    const text = document.createElement('span');
    text.textContent = label;
    wrap.append(box, text);
    host.append(wrap);
    host.classList.toggle('is-done', box.checked);
    box.addEventListener('change', () => {
      if (box.checked) state.done.add(id);
      else state.done.delete(id);
      host.classList.toggle('is-done', box.checked);
      save();
      update();
    });
    return box;
  };
  const boxes = new Map();
  units.forEach((unit, i) => {
    const n = i + 1;
    const list = [];
    const steps = [...unit.querySelectorAll('.kurs-step')];
    const work = steps.find((s) => !s.classList.contains('reflexion') && s.querySelector('.labor'));
    const reflect = steps.find((s) => s.classList.contains('reflexion'));
    if (work) work.querySelectorAll(':scope > ol.uebungen > li').forEach((li, k) => list.push(tick(li, `e${n}-u${k + 1}`, L('Erledigt', 'Done'))));
    const lab = unit.querySelector('.labor');
    if (lab) list.push(tick(lab.firstElementChild || lab, `e${n}-labor`, L('Laborarbeit erledigt', 'Lab done')));
    if (reflect) reflect.querySelectorAll(':scope > ol.uebungen > li').forEach((li, k) => list.push(tick(li, `e${n}-r${k + 1}`, L('Erledigt', 'Done'))));
    // Selbsteinschätzung (Häkchenliste) ebenfalls merken.
    unit.querySelectorAll('.check-list input[type="checkbox"]').forEach((input, k) => {
      const id = `e${n}-c${k + 1}`;
      input.checked = state.done.has(id);
      input.addEventListener('change', () => {
        if (input.checked) state.done.add(id);
        else state.done.delete(id);
        save();
      });
    });
    boxes.set(unit.id, list);
  });

  // --- Reiter ------------------------------------------------------------------------------------------
  document.body.classList.add('kurs-tabbed');
  const teachers = document.getElementById('lehrpersonen');
  const panels = [...units, ...(teachers ? [teachers] : [])];
  const links = [...nav.querySelectorAll('a[href^="#"]')].filter((a) => panels.some((p) => `#${p.id}` === a.getAttribute('href')));
  const badges = new Map();
  for (const a of links) {
    const id = a.getAttribute('href').slice(1);
    if (!boxes.has(id)) continue;
    const badge = document.createElement('small');
    badge.className = 'kurs-tab-progress';
    a.append(badge);
    badges.set(id, badge);
  }
  // Gesamtfortschritt unter den Zahlen im Kopf.
  const summary = document.createElement('p');
  summary.className = 'kurs-progress';
  const summaryText = document.createElement('span');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'link-button';
  reset.textContent = L('Fortschritt zurücksetzen', 'Reset progress');
  reset.addEventListener('click', () => {
    if (!confirm(L('Alle Häkchen in diesem Kurs entfernen?', 'Remove all ticks in this course?'))) return;
    state.done.clear();
    for (const list of boxes.values()) for (const b of list) {
      b.checked = false;
      b.closest('.is-done')?.classList.remove('is-done');
    }
    document.querySelectorAll('.check-list input[type="checkbox"]').forEach((c) => (c.checked = false));
    save();
    update();
  });
  summary.append(summaryText, ' ', reset);
  document.querySelector('.kurs-facts')?.after(summary);

  function update() {
    let all = 0;
    let done = 0;
    for (const [id, list] of boxes) {
      const d = list.filter((b) => b.checked).length;
      all += list.length;
      done += d;
      const badge = badges.get(id);
      if (badge) {
        badge.textContent = list.length && d === list.length ? '✓' : `${d}/${list.length}`;
        badge.classList.toggle('complete', list.length > 0 && d === list.length);
        badge.setAttribute('aria-label', L(`${d} von ${list.length} erledigt`, `${d} of ${list.length} done`));
      }
    }
    summaryText.textContent = L(`Dein Fortschritt: ${done} von ${all} Aufgaben erledigt (nur in diesem Browser gespeichert).`, `Your progress: ${done} of ${all} tasks done (saved in this browser only).`);
    reset.hidden = done === 0;
  }

  const show = (id, scroll) => {
    if (!panels.some((p) => p.id === id)) id = units[0].id;
    for (const p of panels) p.hidden = p.id !== id;
    for (const a of links) {
      const on = a.getAttribute('href') === `#${id}`;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    state.tab = id;
    save();
    if (scroll) nav.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  // Alle Verweise auf eine Einheit (Reiter, Übersicht, «Weiter», «Kurs starten») öffnen ihren Reiter.
  document.addEventListener('click', (event) => {
    const a = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    if (!a) return;
    const id = a.getAttribute('href').slice(1);
    if (!panels.some((p) => p.id === id)) return;
    event.preventDefault();
    history.replaceState(null, '', `#${id}`);
    show(id, true);
  });
  // Adresse mit Anker (#einheit-3, auch #video-3 innerhalb einer Einheit) öffnet den passenden Reiter.
  const openHash = () => {
    const target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    const holder = target ? panels.find((p) => p.contains(target)) : null;
    if (!holder) return false;
    show(holder.id, false);
    if (target !== holder) target.scrollIntoView();
    else nav.scrollIntoView();
    return true;
  };
  window.addEventListener('hashchange', openHash);
  if (!openHash()) show(state.tab || units[0].id, false);
  update();
})();
