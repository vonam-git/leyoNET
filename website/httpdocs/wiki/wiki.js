/* leyoNET Wiki: Suche in der Seitenleiste. Daten aus suche.js, ohne Abruf, ohne Speicherung. */
(() => {
  'use strict';
  const data = window.LEYONET_WIKI || [];
  const EN = document.documentElement.lang.startsWith('en');
  const form = document.querySelector('.wiki-search');
  if (!form) return;
  const input = form.querySelector('input');
  const list = form.querySelector('.wiki-hits');
  // Klein, ohne Akzente; Bindestrich und Schrägstrich wie Leerzeichen («Root-Bridge» = «Root Bridge»).
  const norm = (s) =>
    (s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[-/]+/g, ' ')
      .replace(/\s+/g, ' ');
  const index = data.map((d) => ({ ...d, nt: norm(d.t), ns: norm(d.s), nw: norm(d.w), nk: norm(d.k), nx: norm(d.x) }));
  const count = (text, w) => {
    let n = 0;
    for (let i = text.indexOf(w); i >= 0 && n < 6; i = text.indexOf(w, i + w.length)) n++;
    return n;
  };
  // Wertung: Seitentitel und Stichwörter vor Abschnittstitel vor Text; Wortanfang zählt mehr.
  const score = (d, words) =>
    words.reduce((sum, w) => {
      const start = new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
      return (
        sum +
        (d.ns ? 0 : (d.nt.includes(w) ? 12 : 0) + (start.test(d.nt) ? 6 : 0)) +
        (d.nw.includes(w) ? 14 : 0) +
        (d.ns.includes(w) ? 10 : 0) +
        (start.test(d.ns) ? 4 : 0) +
        (d.nk.includes(w) ? 2 : 0) +
        count(d.nx, w)
      );
    }, 0);
  // Ausschnitt um den ersten Treffer im Text.
  const snippet = (d, words) => {
    const w = words.find((x) => d.nx.includes(x));
    if (!w) return d.k;
    const at = d.nx.indexOf(w);
    const from = Math.max(0, d.x.lastIndexOf(' ', Math.max(0, at - 50)));
    const text = d.x.slice(from, from + 130).trim();
    return `${from > 0 ? '… ' : ''}${text}${from + 130 < d.x.length ? ' …' : ''}`;
  };

  const show = (q) => {
    list.textContent = '';
    const words = norm(q).split(' ').filter(Boolean);
    if (!words.length) {
      list.hidden = true;
      return;
    }
    const all = (d) => words.every((w) => d.nt.includes(w) || d.ns.includes(w) || d.nw.includes(w) || d.nk.includes(w) || d.nx.includes(w));
    const ranked = index
      .filter(all)
      .map((d) => ({ d, score: score(d, words) }))
      .sort((a, b) => b.score - a.score);
    // Höchstens zwei Treffer je Seite, damit verschiedene Seiten sichtbar bleiben.
    const perPage = new Map();
    const hits = [];
    for (const h of ranked) {
      const page = h.d.u.split('#')[0];
      const n = perPage.get(page) || 0;
      if (n >= 2) continue;
      perPage.set(page, n + 1);
      hits.push(h);
      if (hits.length >= 8) break;
    }
    if (!hits.length) {
      const li = document.createElement('li');
      li.textContent = EN ? 'Nothing found.' : 'Nichts gefunden.';
      li.className = 'muted';
      list.append(li);
    }
    for (const { d } of hits) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = d.u;
      a.textContent = d.s ? `${d.t} › ${d.s}` : d.t;
      const small = document.createElement('small');
      small.textContent = `${d.a} · ${snippet(d, words)}`;
      a.append(small);
      li.append(a);
      list.append(li);
    }
    list.hidden = false;
  };

  input.addEventListener('input', () => show(input.value));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const first = list.querySelector('a');
    if (first) location.href = first.href;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      input.value = '';
      show('');
    } else if (e.key === 'ArrowDown') {
      const first = list.querySelector('a');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  list.addEventListener('keydown', (e) => {
    const links = [...list.querySelectorAll('a')];
    const i = links.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && i < links.length - 1) {
      e.preventDefault();
      links[i + 1].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      (i > 0 ? links[i - 1] : input).focus();
    }
  });
  // Suche aus der Adresse (index.html?q=…).
  const q = new URLSearchParams(location.search).get('q');
  if (q) {
    input.value = q;
    show(q);
  }
  // Mit «/» ins Suchfeld.
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement === document.body) {
      e.preventDefault();
      input.focus();
    }
  });
})();

/* Rahmen und Pakete: Bytes markieren und Schritt für Schritt einpacken (wie in der App). */
(() => {
  'use strict';
  const EN = document.documentElement.lang.startsWith('en');
  const L = (de, en) => (EN ? en : de);
  // Zeigen oder Fokus auf ein Feld: seine Bytes in der Hex-Ansicht derselben Abbildung markieren.
  for (const figure of document.querySelectorAll('.lx-packet')) {
    let active = null;
    const mark = (e) => {
      const field = e.target.closest('[data-start]');
      if (!field || !figure.contains(field)) return;
      if (active) active.classList.remove('on');
      active = field;
      field.classList.add('on');
      const start = Number(field.dataset.start);
      const end = start + Number(field.dataset.len);
      for (const b of figure.querySelectorAll('[data-i]')) {
        const i = Number(b.dataset.i);
        b.classList.toggle('hl', i >= start && i < end);
      }
    };
    figure.addEventListener('mouseover', mark);
    figure.addEventListener('focusin', mark);
  }

  // Kapselung: Hülle um Hülle einpacken, von den Daten bis zu den Bits auf der Leitung.
  for (const figure of document.querySelectorAll('.lx-steps')) {
    const grid = figure.querySelector('.lx-encap');
    if (!grid) continue;
    const rowOf = (cell) => Number((/\blx-r(\d+)\b/.exec(cell.className) || [])[1] || 0);
    const cells = [...grid.children];
    const rows = Math.max(...cells.map(rowOf));
    let shown = rows;
    const bar = document.createElement('div');
    bar.className = 'lx-steps-bar';
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'btn btn-small btn-ink';
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'btn btn-small';
    all.textContent = L('Alles zeigen', 'Show all');
    const status = document.createElement('span');
    status.className = 'lx-muted';
    status.setAttribute('aria-live', 'polite');
    const update = () => {
      for (const c of cells) c.classList.toggle('later', rowOf(c) > shown);
      next.textContent = shown >= rows ? L('Von vorn einpacken', 'Wrap again from the start') : L('Nächste Hülle einpacken', 'Wrap the next layer');
      const label = cells.find((c) => rowOf(c) === shown && c.classList.contains('lx-encap-label'));
      status.textContent = shown >= rows ? '' : `${L('Schicht', 'Layer')} ${label ? label.textContent.replace(/^(\d)/, '$1 · ') : ''}`;
      all.hidden = shown >= rows;
    };
    next.addEventListener('click', () => {
      shown = shown >= rows ? 1 : shown + 1;
      update();
    });
    all.addEventListener('click', () => {
      shown = rows;
      update();
    });
    bar.append(next, all, status);
    figure.insertBefore(bar, figure.firstChild);
    update();
  }
})();
