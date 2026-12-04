/* leyoNET Lehrmaterial (lehrmaterial.html): Schulungsvideos für Lehrpersonen, geschützt mit dem
   Code aus der Admin-Konsole. Der Code geht nur an app.leyonet.ch; zurück kommen ein Token
   (höchstens 6 Stunden gültig) und die Liste der Videos. Code und Token bleiben nur im
   Arbeitsspeicher dieser Seite: kein Cookie, kein Speicher im Browser, nach dem Neuladen weg.
   Alles wird mit createElement/textContent aufgebaut, nie aus HTML-Text. */
(() => {
  'use strict';
  const login = document.querySelector('[data-lm-login]');
  const list = document.querySelector('[data-lm-list]');
  if (!login || !list) return;
  const EN = document.documentElement.lang.startsWith('en');
  const L = (de, en) => (EN ? en : de);
  const lang = EN ? 'en' : 'de';
  // Fester Server; nur beim Ausprobieren auf dem eigenen Rechner per ?api=http://127.0.0.1:<port>.
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const wanted = new URLSearchParams(location.search).get('api') || '';
  const API = local && /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(wanted) ? wanted : 'https://app.leyonet.ch';
  const FILE = /^[a-z0-9][a-z0-9-]{0,58}\.(mp4|webm|vtt|webp|jpg|png|pdf)$/;

  const input = login.querySelector('#lm-code');
  const button = login.querySelector('[data-lm-open]');
  const status = login.querySelector('[data-lm-status]');
  login.hidden = false;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const pick = (v) => (v && typeof v === 'object' && typeof v[lang] === 'string' ? v[lang] : '');
  const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  let busy = false;
  async function open() {
    const code = input.value.trim();
    if (busy || !code) return;
    busy = true;
    button.disabled = true;
    status.textContent = L('Prüfe den Code …', 'Checking the code …');
    try {
      // text/plain: einfache Anfrage ohne Vorabprüfung; der Server erlaubt nur leyonet.ch.
      const res = await fetch(`${API}/api/lehrmaterial/zugang`, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ code: code.slice(0, 40) }), credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (res.status === 403) throw new Error(L('Der Code stimmt nicht. Den aktuellen Code zeigt die Admin-Konsole unter «Lehrmaterial».', 'The code is not correct. The admin console shows the current code under “Teaching material”.'));
      if (res.status === 429) throw new Error(L('Zu viele Versuche. Bitte in einer Minute nochmals.', 'Too many attempts. Please try again in a minute.'));
      if (!res.ok) throw new Error(L('Der Server ist gerade nicht erreichbar.', 'The server cannot be reached right now.'));
      const data = await res.json();
      if (typeof data.token !== 'string' || !/^\d{13}\.[A-Za-z0-9_-]{32}$/.test(data.token) || !Array.isArray(data.videos)) throw new Error(L('Unerwartete Antwort vom Server.', 'Unexpected reply from the server.'));
      input.value = '';
      show(data.token, data.videos);
      status.textContent = data.videos.length ? '' : L('Zugang offen. Noch sind keine Videos hochgeladen.', 'Access granted. No videos have been uploaded yet.');
      login.hidden = data.videos.length > 0;
    } catch (error) {
      status.textContent = error instanceof Error && error.message && !/fetch/i.test(error.message) ? error.message : L('Der Server ist gerade nicht erreichbar.', 'The server cannot be reached right now.');
    } finally {
      busy = false;
      button.disabled = false;
    }
  }
  button.addEventListener('click', open);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') open();
  });

  function show(token, videos) {
    const url = (name) => `${API}/api/lehrmaterial/datei/${encodeURIComponent(name)}?t=${encodeURIComponent(token)}`;
    list.replaceChildren();
    let group = null;
    let groupName = null;
    videos.slice(0, 100).forEach((v, i) => {
      if (!v || typeof v.datei !== 'string' || !FILE.test(v.datei)) return;
      const g = pick(v.gruppe);
      if (!group || g !== groupName) {
        groupName = g;
        if (g) list.append(el('h2', 'lm-group', g));
        group = el('div', 'lm-videos');
        list.append(group);
      }
      const art = el('article', 'lern-video lm-video');
      art.id = `lm-${i + 1}`;
      const stage = el('div', 'lern-stage');
      const video = el('video');
      video.controls = true;
      video.preload = 'metadata';
      video.playsInline = true;
      // Untertitel von einem anderen Server brauchen CORS (ohne Anmeldedaten).
      video.crossOrigin = 'anonymous';
      if (typeof v.poster === 'string' && FILE.test(v.poster)) video.poster = url(v.poster);
      video.src = url(v.datei);
      for (const l of ['de', 'en']) {
        const f = v.untertitel && v.untertitel[l];
        if (typeof f !== 'string' || !FILE.test(f)) continue;
        const track = el('track');
        track.kind = 'subtitles';
        track.srclang = l;
        track.label = l === 'de' ? 'Deutsch' : 'English';
        track.src = url(f);
        video.append(track);
      }
      const title = pick(v.titel) || v.datei;
      video.setAttribute('aria-label', title);
      stage.append(video);
      const info = el('div', 'lern-info');
      const h = el('h3', '', title);
      info.append(h);
      if (Number.isFinite(v.dauer)) info.append(el('p', 'lern-len', clock(v.dauer)));
      const text = pick(v.text);
      if (text) info.append(el('p', '', text));
      if (Array.isArray(v.kapitel) && v.kapitel.length) {
        const ol = el('ol', 'lm-chapters');
        for (const k of v.kapitel.slice(0, 40)) {
          if (!Number.isFinite(k.t)) continue;
          const li = el('li');
          const b = el('button', 'link-button', `${clock(k.t)} ${pick(k)}`);
          b.type = 'button';
          b.addEventListener('click', () => {
            video.currentTime = k.t;
            void video.play().catch(() => undefined);
          });
          li.append(b);
          ol.append(li);
        }
        info.append(ol);
      }
      const extras = Array.isArray(v.material) ? v.material.filter((m) => m && typeof m.datei === 'string' && FILE.test(m.datei)) : [];
      if (extras.length) {
        const ul = el('ul', 'lm-material');
        for (const m of extras.slice(0, 10)) {
          const li = el('li');
          const a = el('a', 'link', pick(m) || m.datei);
          a.href = url(m.datei);
          a.rel = 'noopener noreferrer';
          a.target = '_blank';
          li.append(a);
          ul.append(li);
        }
        info.append(ul);
      }
      art.append(stage, info);
      group.append(art);
    });
    list.hidden = false;
    list.querySelector('h2, h3')?.scrollIntoView({ block: 'start' });
  }
})();
