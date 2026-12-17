/* ============================================================================
 * GBZ Admin — private owner console for Ghassan Bin Zia.
 * Firebase v13.5.1 (modular ESM via gstatic CDN). No innerHTML anywhere.
 * Client check: uid === OWNER_UID && emailVerified. Server check: firestore.rules isOwner().
 * ========================================================================== */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, signOut
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  getFirestore, doc, collection, collectionGroup, query, orderBy, limit, onSnapshot, getDoc, getDocs,
  setDoc, updateDoc, deleteDoc, writeBatch, increment, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { firebaseConfig, OWNER_UID, PUBLIC_SITE_URL } from './firebase-config.js';

const CATEGORIES = ['Apps', 'Games', 'PC Software', 'Web Apps', 'Tools & Scripts', 'Documents/PDFs', 'Archives/Files', 'Other'];
const LICENSES = ['Free', 'Open Source', 'Beta', 'Pro', 'Resource'];
const FORMATS = ['APK', 'AAB', 'XAPK', 'EXE', 'MSI', 'DMG', 'DEB', 'ZIP', 'RAR', '7Z', 'PDF', 'WEB', 'MP4', 'MP3', 'TXT', 'SH', 'ISO'];
const FORMAT_MAP = {
  apk: 'APK', aab: 'AAB', xapk: 'XAPK', exe: 'EXE', msi: 'MSI', dmg: 'DMG', deb: 'DEB', rpm: 'RPM', zip: 'ZIP', rar: 'RAR', '7z': '7Z',
  tar: 'TAR', gz: 'GZ', pdf: 'PDF', html: 'WEB', htm: 'WEB', mp4: 'MP4', mp3: 'MP3', txt: 'TXT', sh: 'SH', ps1: 'PS1', bat: 'BAT',
  py: 'PY', js: 'JS', iso: 'ISO', jar: 'JAR', appimage: 'APPIMAGE', pkg: 'PKG', epub: 'EPUB', docx: 'DOCX', csv: 'CSV', json: 'JSON'
};
const OWNER_NAME = 'Ghassan Bin Zia';

/* --------------------------------------------------------------- helpers */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

function safeHttpsUrl(u) {
  if (typeof u !== 'string') return '';
  const s = u.trim();
  if (!s || s.length > 2048 || /[\s<>"'`\\]/.test(s)) return '';
  try {
    const p = new URL(s);
    return p.protocol === 'https:' && p.hostname ? p.href : '';
  } catch (e) { return ''; }
}
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = String(v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'href') { const u = safeHttpsUrl(v); if (u) el.setAttribute('href', u); }
      else if (k === 'src') { const u = safeHttpsUrl(v); if (u) el.setAttribute('src', u); }
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : String(c));
  };
  kids.forEach(add);
  return el;
}
const fmtNum = (n) => new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0));
const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : 0);
const fmtDT = (ms) => (ms ? new Date(ms).toLocaleString() : 'just now');
const todayStr = () => new Date().toISOString().slice(0, 10);
function slugify(s, loose) {
  let o = String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 99);
  if (!loose) o = o.replace(/-+$/, '');
  return o;
}
function detectFormat(url) {
  try {
    const m = /\.([a-z0-9]{1,10})$/i.exec(new URL(url).pathname);
    if (!m) return 'FILE';
    return FORMAT_MAP[m[1].toLowerCase()] || m[1].toUpperCase();
  } catch (e) { return 'FILE'; }
}
function toast(msg, kind = 'info') {
  const t = h('div', { class: 'toast ' + kind, role: 'status', text: msg });
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4200);
}
const errText = (e) => (e && e.message ? String(e.message).slice(0, 220) : 'Unexpected error');
function saveFile(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = h('a', { download: name });
  a.href = url;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function openModal(title, body, narrow = false) {
  const root = $('#modal-root');
  const close = () => { backdrop.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape' && root.lastElementChild === backdrop) close(); };
  const backdrop = h('div', { class: 'modal-backdrop' },
    h('div', { class: 'modal' + (narrow ? ' narrow' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal-head' }, h('h2', { text: title }), h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: close, 'aria-label': 'Close' }, '✕')),
      body));
  document.addEventListener('keydown', onKey);
  root.append(backdrop);
  return { close };
}

/* safe markdown preview (mirrors the public store's renderer) */
function inlineMd(text) {
  const frag = document.createDocumentFragment();
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\n]+)\*|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|(https:\/\/[^\s<]+)/g;
  let last = 0;
  let m;
  const mk = (u, label) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer nofollow', text: label });
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    if (m[1] !== undefined) frag.append(h('code', { text: m[1] }));
    else if (m[2] !== undefined) frag.append(h('strong', { text: m[2] }));
    else if (m[3] !== undefined) frag.append(h('em', { text: m[3] }));
    else if (m[4] !== undefined) { const u = safeHttpsUrl(m[5]); frag.append(u ? mk(u, m[4]) : m[0]); }
    else { const u = safeHttpsUrl(m[6]); frag.append(u ? mk(u, m[6]) : m[6]); }
    last = re.lastIndex;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}
function renderMarkdown(src) {
  const root = h('div', { class: 'md' });
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const isBlock = (l) => /^(```|#{1,3}\s|>\s?|\s*[-*]\s+|\s*\d+\.\s+|-{3,}\s*$|\*{3,}\s*$)/.test(l);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^```/.test(line)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
      i++;
      root.append(h('pre', null, h('code', { text: buf.join('\n') })));
      continue;
    }
    const hm = /^(#{1,3})\s+(.+)$/.exec(line);
    if (hm) { root.append(h('h' + (hm[1].length + 2), null, inlineMd(hm[2]))); i++; continue; }
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) { root.append(h('hr')); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, '')); i++; }
      root.append(h('blockquote', null, inlineMd(buf.join(' '))));
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const ul = h('ul');
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { ul.append(h('li', null, inlineMd(lines[i].replace(/^\s*[-*]\s+/, '')))); i++; }
      root.append(ul);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = h('ol');
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { ol.append(h('li', null, inlineMd(lines[i].replace(/^\s*\d+\.\s+/, '')))); i++; }
      root.append(ol);
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !isBlock(lines[i])) { buf.push(lines[i]); i++; }
    if (!buf.length) { buf.push(line); i++; }
    const p = h('p');
    buf.forEach((l, idx) => { if (idx) p.append(h('br')); p.append(inlineMd(l)); });
    root.append(p);
  }
  return root;
}

/* ------------------------------------------------------------------ state */
const CONFIGURED = !/REPLACE_WITH|YOUR_/i.test(JSON.stringify(firebaseConfig));
const OWNER_SET = !/REPLACE_WITH/i.test(OWNER_UID);
let auth = null;
let db = null;
const S = { user: null, stats: null, apps: [], appComments: [], guest: [], reports: [], settings: null };
let unsubs = [];
let active = 'dashboard';
let modTab = 'all';
let repTab = 'open';
let listQ = '';
const drafts = new Map();
let replyOpen = null;
let denied = '';

const setGateMsg = (msg, ok = false) => { const el = $('#gate-msg'); el.textContent = msg; el.classList.toggle('ok', ok); };

/* -------------------------------------------------------------------- auth */
function showGate() {
  $('#app').hidden = true;
  $('#gate').hidden = false;
  $('#g-extra').replaceChildren();
  setGateMsg(denied);
}
function showAdmin() {
  $('#gate').hidden = true;
  $('#app').hidden = false;
}
function authError(e) {
  const c = e && e.code ? String(e.code) : '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Incorrect email or password.';
  if (c.includes('popup-closed')) return 'Sign-in window closed.';
  if (c.includes('unauthorized-domain')) return 'Add this domain (localhost / your host) to Firebase Auth > Settings > Authorized domains.';
  return errText(e);
}
function wireGate() {
  $('#g-google').addEventListener('click', async () => {
    denied = '';
    setGateMsg('');
    try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { setGateMsg(authError(e)); }
  });
  $('#g-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    denied = '';
    setGateMsg('');
    try { await signInWithEmailAndPassword(auth, $('#g-email').value.trim(), $('#g-pass').value); } catch (ex) { setGateMsg(authError(ex)); }
  });
  $('#g-reset').addEventListener('click', async () => {
    const email = $('#g-email').value.trim();
    if (!email) { setGateMsg('Enter your email first, then press “Forgot password?”.'); return; }
    try { await sendPasswordResetEmail(auth, email); setGateMsg('Password reset email sent.', true); } catch (ex) { setGateMsg(authError(ex)); }
  });
  $('#signout').addEventListener('click', () => signOut(auth));
}

function onUser(u) {
  stopAll();
  if (!u) { S.user = null; showGate(); return; }
  if (!OWNER_SET) {
    showGate();
    setGateMsg('Setup: copy your UID below into OWNER_UID (firebase-config.js) and into firestore.rules.', true);
    $('#g-extra').replaceChildren(h('div', { class: 'gate-extra-box' }, h('strong', { text: 'Your account UID' }), h('code', { text: u.uid }),
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: async () => { try { await navigator.clipboard.writeText(u.uid); toast('UID copied', 'success'); } catch (e) { toast('Copy failed', 'error'); } } }, 'Copy UID'),
      ' ', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => signOut(auth) }, 'Sign out')));
    return;
  }
  if (u.uid !== OWNER_UID) {
    denied = 'Access Denied — Unauthorized Account';
    signOut(auth).catch(() => undefined);
    showGate();
    return;
  }
  if (!u.emailVerified) {
    showGate();
    setGateMsg('Your email is not verified. Rules require a verified owner email.');
    $('#g-extra').replaceChildren(h('div', { class: 'gate-extra-box' },
      h('p', { text: 'Send a verification email, open the link, then reload this page.' }),
      h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: async () => { try { await sendEmailVerification(u); toast('Verification email sent', 'success'); } catch (e) { toast(errText(e), 'error'); } } }, 'Send verification email'),
      ' ', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: async () => { await u.reload(); location.reload(); } }, 'I verified — reload'),
      ' ', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => signOut(auth) }, 'Sign out')));
    return;
  }
  S.user = u;
  $('#who').textContent = u.email || u.displayName || u.uid;
  showAdmin();
  startData();
  switchSection(active);
}

/* -------------------------------------------------------------------- data */
function stopAll() { unsubs.forEach((f) => f()); unsubs = []; }
let rafPending = false;
function scheduleUpdate() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    updateBadges();
    if (views[active] && views[active].update) views[active].update();
  });
}
function startData() {
  const onErr = (what) => (e) => toast(`${what}: ${errText(e)}`, 'error');
  unsubs.push(onSnapshot(doc(db, 'stats', 'global'), (s) => { S.stats = s.exists() ? s.data() : null; scheduleUpdate(); }, onErr('stats')));
  unsubs.push(onSnapshot(collection(db, 'apps'), (s) => {
    S.apps = s.docs.map((d) => ({ slug: d.id, ...d.data(), _created: toMs(d.data().createdAt), _updated: toMs(d.data().updatedAt) }));
    scheduleUpdate();
  }, onErr('apps')));
  unsubs.push(onSnapshot(query(collectionGroup(db, 'comments'), orderBy('createdAt', 'desc'), limit(500)), (s) => {
    S.appComments = s.docs.map((d) => ({ id: d.id, ref: d.ref, source: d.ref.parent.parent.id, ...d.data() }));
    scheduleUpdate();
  }, onErr('comments (create the collection-group index from firestore.indexes.json if prompted)')));
  unsubs.push(onSnapshot(query(collection(db, 'guestbook'), orderBy('createdAt', 'desc'), limit(300)), (s) => {
    S.guest = s.docs.map((d) => ({ id: d.id, ref: d.ref, source: 'guestbook', ...d.data() }));
    scheduleUpdate();
  }, onErr('guestbook')));
  unsubs.push(onSnapshot(query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(300)), (s) => {
    S.reports = s.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
    scheduleUpdate();
  }, onErr('reports')));
}
const allComments = () => [...S.appComments, ...S.guest];
function unansweredList(items) {
  const answered = new Set();
  items.forEach((c) => { if (c.isDeveloper === true && c.parentId) answered.add(c.source + '/' + c.parentId); });
  return items.filter((c) => !c.parentId && c.isDeveloper !== true && !answered.has(c.source + '/' + c.id));
}
function updateBadges() {
  const un = unansweredList(allComments()).length;
  const open = S.reports.filter((r) => r.status === 'open').length;
  const a = $('#nb-comments');
  const b = $('#nb-reports');
  a.textContent = String(un); a.hidden = un === 0;
  b.textContent = String(open); b.hidden = open === 0;
}

/* ---------------------------------------------------------------- views */
const views = {};
const titles = { dashboard: 'Dashboard', listings: 'App & File Listings', moderation: 'Community Moderation', reports: 'Broken Link / DMCA Reports', settings: 'Store Settings & SEO Utilities' };
function switchSection(name) {
  active = name;
  $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.sec === name));
  $('#sec-title').textContent = titles[name];
  const host = $('#content');
  host.replaceChildren();
  views[name].mount(host);
  if (views[name].update) views[name].update();
  updateBadges();
}

/* ---- Dashboard ---- */
const kpiEls = {};
views.dashboard = {
  mount(host) {
    const defs = [['visitors', 'Total Visitors'], ['downloads', 'Total Downloads'], ['published', 'Published Listings'], ['drafts', 'Draft Listings'], ['comments', 'Total Comments'], ['unanswered', 'Unanswered Comments'], ['reports', 'Open Reports']];
    const grid = h('div', { class: 'kpis' }, defs.map(([k, label]) => {
      kpiEls[k] = h('strong', { text: '0' });
      return h('div', { class: 'kpi glass' + (k === 'unanswered' || k === 'reports' ? ' warn' : '') }, h('span', { text: label }), kpiEls[k]);
    }));
    const canvas = h('canvas', { id: 'chart', role: 'img', 'aria-label': 'Top downloaded apps bar chart' });
    host.append(grid, h('section', { class: 'panel glass' }, h('h2', { text: 'Top downloaded apps' }), canvas));
    views.dashboard.canvas = canvas;
  },
  update() {
    const st = S.stats || {};
    const set = (k, v) => { if (kpiEls[k]) kpiEls[k].textContent = fmtNum(v); };
    set('visitors', st.totalVisitors);
    set('downloads', st.totalDownloads);
    set('published', S.apps.filter((a) => a.status === 'published').length);
    set('drafts', S.apps.filter((a) => a.status !== 'published').length);
    set('comments', allComments().length);
    set('unanswered', unansweredList(allComments()).length);
    set('reports', S.reports.filter((r) => r.status === 'open').length);
    drawChart();
  }
};
function drawChart() {
  const canvas = views.dashboard.canvas;
  if (!canvas || !canvas.isConnected) return;
  const data = S.apps.slice().sort((a, b) => (b.downloads || 0) - (a.downloads || 0)).slice(0, 8);
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const hh = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(hh * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, hh);
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  if (!data.length) {
    ctx.fillStyle = '#9aa6c4';
    ctx.textAlign = 'center';
    ctx.fillText('No listings yet — publish your first app to see downloads here.', w / 2, hh / 2);
    return;
  }
  const max = Math.max(1, ...data.map((a) => a.downloads || 0));
  const labelW = Math.min(180, w * 0.32);
  const valW = 70;
  const rowH = (hh - 10) / data.length;
  data.forEach((a, i) => {
    const y = 5 + i * rowH + rowH / 2;
    const barH = Math.min(26, rowH * 0.6);
    const bw = Math.max(4, ((w - labelW - valW - 10) * (a.downloads || 0)) / max);
    ctx.fillStyle = '#c3cbe3';
    ctx.textAlign = 'left';
    let t = a.title || a.slug;
    while (ctx.measureText(t).width > labelW - 12 && t.length > 3) t = t.slice(0, -2);
    ctx.fillText(t === (a.title || a.slug) ? t : t + '…', 4, y);
    const g = ctx.createLinearGradient(labelW, 0, labelW + bw, 0);
    g.addColorStop(0, '#00e5ff');
    g.addColorStop(1, '#7c5cff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(labelW, y - barH / 2, bw, barH, 8);
    ctx.fill();
    ctx.fillStyle = '#eef2ff';
    ctx.fillText(fmtNum(a.downloads || 0), labelW + bw + 8, y);
  });
}
window.addEventListener('resize', () => { if (active === 'dashboard') drawChart(); });

/* ---- Listings ---- */
views.listings = {
  mount(host) {
    const search = h('input', { type: 'search', placeholder: 'Search listings…', 'aria-label': 'Search listings' });
    search.value = listQ;
    search.addEventListener('input', () => { listQ = search.value; views.listings.update(); });
    views.listings.body = h('tbody');
    host.append(
      h('div', { class: 'toolbar' }, search, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openEditor('new') }, '+ New listing')),
      h('div', { class: 'table-wrap glass' }, h('table', null,
        h('thead', null, h('tr', null, ['App', 'Status', 'Category', 'Version', 'Downloads', 'Rating', 'Comments', 'Actions'].map((t) => h('th', { text: t })))),
        views.listings.body)));
  },
  update() {
    const body = views.listings.body;
    if (!body || !body.isConnected) return;
    const q = listQ.trim().toLowerCase();
    const list = S.apps.filter((a) => !q || `${a.title} ${a.slug} ${a.category}`.toLowerCase().includes(q)).sort((a, b) => b._updated - a._updated);
    if (!list.length) { body.replaceChildren(h('tr', null, h('td', { colspan: 8, class: 'empty', text: S.apps.length ? 'No listings match your search.' : 'No listings yet. Click “New listing” to publish your first app or file.' }))); return; }
    body.replaceChildren(...list.map((a) => {
      const icon = safeHttpsUrl(a.iconUrl);
      const pub = a.status === 'published';
      const avg = a.ratingCount > 0 ? (a.ratingSum / a.ratingCount).toFixed(1) + ` (${a.ratingCount})` : '—';
      return h('tr', null,
        h('td', null, h('div', { class: 'app-cell' }, icon ? h('img', { src: icon, alt: '', loading: 'lazy' }) : h('span', { class: 'ph', text: (a.title || '?').charAt(0).toUpperCase() }),
          h('div', null, h('strong', { text: a.title }), h('div', { class: 'muted small', text: a.slug + (a.featured ? ' • ★ featured' : '') + (a.verified ? ' • verified' : '') })))),
        h('td', null, h('span', { class: 'badge ' + (pub ? 'pub' : 'draft'), text: pub ? 'Published' : 'Draft' })),
        h('td', { text: a.category || '' }),
        h('td', { text: a.version || '—' }),
        h('td', { text: fmtNum(a.downloads) }),
        h('td', { text: avg }),
        h('td', { text: fmtNum(a.commentCount) }),
        h('td', null, h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => openEditor('edit', a) }, 'Edit'),
          h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => openPublishUpdate(a) }, 'Publish update'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => openEditor('duplicate', a) }, 'Duplicate'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => toggleStatus(a) }, pub ? 'Unpublish' : 'Publish'),
          h('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: () => deleteApp(a) }, 'Delete'))));
    }));
  }
};
async function toggleStatus(a) {
  try {
    await updateDoc(doc(db, 'apps', a.slug), { status: a.status === 'published' ? 'draft' : 'published', updatedAt: serverTimestamp() });
    toast(a.status === 'published' ? 'Listing unpublished' : 'Listing published', 'success');
  } catch (e) { toast(errText(e), 'error'); }
}
async function deleteApp(a) {
  if (!window.confirm(`Permanently delete “${a.title}” and ALL its comments and ratings? This cannot be undone.`)) return;
  try {
    const subs = [];
    (await getDocs(collection(db, 'apps', a.slug, 'comments'))).forEach((d) => subs.push(d.ref));
    (await getDocs(collection(db, 'apps', a.slug, 'ratings'))).forEach((d) => subs.push(d.ref));
    for (let i = 0; i < subs.length; i += 400) {
      const b = writeBatch(db);
      subs.slice(i, i + 400).forEach((r) => b.delete(r));
      await b.commit();
    }
    await deleteDoc(doc(db, 'apps', a.slug));
    toast('Listing deleted', 'success');
  } catch (e) { toast(errText(e), 'error'); }
}

/* ---- dynamic list editors ---- */
function strList(values, placeholder) {
  const rows = h('div');
  const add = (val) => {
    const input = h('input', { type: 'text', placeholder, maxlength: 2048 });
    input.value = val || '';
    const row = h('div', { class: 'dyn-row' }, input, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => row.remove(), 'aria-label': 'Remove' }, '✕'));
    rows.append(row);
  };
  (values || []).forEach(add);
  const el = h('div', null, rows, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => add('') }, '+ Add'));
  return { el, get: () => $$('input', rows).map((i) => i.value.trim()).filter(Boolean) };
}
function changelogList(entries) {
  const rows = h('div');
  const add = (e) => {
    const date = h('input', { type: 'date', 'aria-label': 'Date' });
    date.value = (e && e.date) || todayStr();
    const ver = h('input', { type: 'text', placeholder: 'Version', maxlength: 40, 'aria-label': 'Version' });
    ver.value = (e && e.version) || '';
    const notes = h('textarea', { rows: 2, placeholder: 'What changed? (basic markdown allowed)', maxlength: 4000, 'aria-label': 'Notes' });
    notes.value = (e && e.notes) || '';
    const row = h('div', { class: 'dyn-row cl' }, date, ver, notes, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => row.remove(), 'aria-label': 'Remove entry' }, '✕'));
    row._f = { date, ver, notes };
    rows.append(row);
  };
  (entries || []).forEach(add);
  const el = h('div', null, rows, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => add(null) }, '+ Add changelog entry'));
  return {
    el,
    get: () => Array.from(rows.children).map((r) => ({ date: r._f.date.value, version: r._f.ver.value.trim(), notes: r._f.notes.value.trim() })).filter((c) => c.notes || c.version)
  };
}
function field(label, control, hint, cls = '') {
  return h('label', { class: 'field ' + cls }, h('span', { text: label }), control, hint && h('small', { text: hint }));
}
function inputEl(type, value, props) {
  const el = h('input', { type, ...props });
  el.value = value == null ? '' : String(value);
  return el;
}
function selectEl(options, value) {
  const el = h('select', null, options.map((o) => h('option', { value: o, text: o })));
  el.value = options.includes(value) ? value : options[0];
  return el;
}

/* ---- Editor ---- */
function openEditor(mode, src) {
  const isEdit = mode === 'edit';
  const d = src || {};
  const f = {};
  let slugTouched = isEdit;
  let title = d.title || '';
  let slug = d.slug || '';
  if (mode === 'duplicate') { title = (d.title || '') + ' (Copy)'; slug = slugify(d.slug + '-copy'); }
  f.title = inputEl('text', title, { maxlength: 120, required: true });
  f.slug = inputEl('text', slug, { maxlength: 99, required: true, pattern: '[a-z0-9][a-z0-9\\-]*' });
  if (isEdit) f.slug.disabled = true;
  f.category = selectEl(CATEGORIES, d.category);
  f.tags = inputEl('text', (d.tags || []).join(', '), { placeholder: 'tool, offline, utility' });
  f.tagline = inputEl('text', d.tagline, { maxlength: 300 });
  f.description = h('textarea', { rows: 9, maxlength: 20000, placeholder: 'Full description. Basic markdown: # headings, **bold**, *italic*, - lists, `code`, [text](https://link). Raw HTML is never rendered.' });
  f.description.value = d.description || '';
  f.format = inputEl('text', d.formatAuto === false ? d.format : '', { maxlength: 12, list: 'fmt-list' });
  f.license = selectEl(LICENSES, d.license);
  f.version = inputEl('text', d.version, { maxlength: 40, placeholder: '1.0.0' });
  f.minOS = inputEl('text', d.minOS, { maxlength: 200, placeholder: 'Android 8.0+ / Windows 10+' });
  f.fileSize = inputEl('text', d.fileSize, { maxlength: 40, placeholder: '48.2 MB' });
  f.downloadUrl = inputEl('text', d.downloadUrl, { maxlength: 2048, required: true, placeholder: 'https://github.com/USER/REPO/releases/download/v1.0.0/app.apk' });
  f.sha256 = inputEl('text', d.sha256, { maxlength: 64, placeholder: '64 hex characters (optional)' });
  f.iconUrl = inputEl('text', d.iconUrl, { maxlength: 2048, placeholder: 'https://… (square PNG/WebP)' });
  f.bannerUrl = inputEl('text', d.bannerUrl, { maxlength: 2048, placeholder: 'https://… (16:5 recommended)' });
  f.featured = h('input', { type: 'checkbox' });
  f.featured.checked = d.featured === true;
  f.verified = h('input', { type: 'checkbox' });
  f.verified.checked = d.verified === true;
  f.status = selectEl(['published', 'draft'], mode === 'duplicate' ? 'draft' : d.status);
  const mirrors = strList(d.mirrors, 'https://mirror.example.com/file.apk');
  const shots = strList(d.screenshots, 'https://… screenshot URL');
  const changelog = changelogList(d.changelog);
  const fmtHint = h('small', { class: 'muted' });
  const paintFmt = () => {
    const det = detectFormat(safeHttpsUrl(f.downloadUrl.value) || f.downloadUrl.value);
    fmtHint.textContent = f.format.value.trim() ? `Override: ${f.format.value.trim().toUpperCase()}` : `Auto-detected: ${det}`;
  };
  f.downloadUrl.addEventListener('input', paintFmt);
  f.format.addEventListener('input', paintFmt);
  paintFmt();
  if (!isEdit) {
    f.title.addEventListener('input', () => { if (!slugTouched) f.slug.value = slugify(f.title.value, true); });
    f.slug.addEventListener('input', () => { slugTouched = true; f.slug.value = slugify(f.slug.value, true); });
  }
  const preview = h('div', { class: 'preview' });
  const paintPreview = () => preview.replaceChildren(renderMarkdown(f.description.value || '*Preview appears here*'));
  f.description.addEventListener('input', paintPreview);
  paintPreview();
  const err = h('p', { class: 'form-error', role: 'alert' });
  let modal;

  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      try {
        const data = collect();
        const ref = doc(db, 'apps', data.slug);
        const { slug: sl, ...payload } = data;
        if (!isEdit) {
          if ((await getDoc(ref)).exists()) throw new Error(`The slug “${sl}” is already used. Choose another.`);
          await setDoc(ref, { ...payload, downloads: 0, commentCount: 0, ratingSum: 0, ratingCount: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        } else {
          await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
        }
        toast(isEdit ? 'Listing saved' : 'Listing created', 'success');
        modal.close();
      } catch (ex) { err.textContent = errText(ex); }
    }
  },
  h('datalist', { id: 'fmt-list' }, FORMATS.map((x) => h('option', { value: x }))),
  h('fieldset', null, h('legend', { text: 'Basics' }),
    h('div', { class: 'grid2' }, field('Title *', f.title), field('Slug (URL id) *', f.slug, isEdit ? 'Locked after creation.' : 'Auto-generated, editable. a–z, 0–9 and hyphens only.')),
    h('div', { class: 'grid2' }, field('Category', f.category), field('Tags (comma separated)', f.tags)),
    field('Short tagline', f.tagline),
    field('Full description', f.description, 'Safe formatted text — HTML is escaped, never injected.'), preview),
  h('fieldset', null, h('legend', { text: 'Release' }),
    h('div', { class: 'grid3' }, field('Version', f.version), field('License / type', f.license), field('File size', f.fileSize)),
    h('div', { class: 'grid2' }, field('Minimum OS / requirements', f.minOS), field('File format override (optional)', f.format, null), ),
    fmtHint),
  h('fieldset', null, h('legend', { text: 'Downloads' }),
    field('Primary HTTPS download URL *', f.downloadUrl, 'GitHub Releases, Cloudflare R2 or any direct HTTPS CDN link (< 2 GiB).'),
    h('div', { class: 'field' }, h('span', { text: 'Mirror download URLs (optional)' }), mirrors.el),
    field('SHA-256 checksum (optional)', f.sha256)),
  h('fieldset', null, h('legend', { text: 'Media' }),
    h('div', { class: 'grid2' }, field('Icon URL', f.iconUrl), field('Banner URL', f.bannerUrl)),
    h('div', { class: 'field' }, h('span', { text: 'Screenshot URLs' }), shots.el)),
  h('fieldset', null, h('legend', { text: 'Changelog' }), changelog.el),
  h('fieldset', null, h('legend', { text: 'Visibility' }),
    h('div', { class: 'grid3' }, field('Status', f.status), field('Featured in spotlight', f.featured, null, 'check'), field('Verified by GBZ', f.verified, null, 'check'))),
  err,
  h('div', { class: 'modal-foot' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => modal.close() }, 'Cancel'), h('button', { type: 'submit', class: 'btn btn-primary' }, isEdit ? 'Save changes' : 'Create listing')));

  function collect() {
    const sl = slugify(f.slug.value);
    if (!/^[a-z0-9][a-z0-9-]{0,98}$/.test(sl)) throw new Error('Slug must be URL-safe (a–z, 0–9, hyphens).');
    const t = f.title.value.trim();
    if (!t) throw new Error('Title is required.');
    const url = safeHttpsUrl(f.downloadUrl.value);
    if (!url) throw new Error('Primary download URL must be a valid https:// link.');
    const checkUrl = (v, label) => { if (!v) return ''; const u = safeHttpsUrl(v); if (!u) throw new Error(`${label} must be a valid https:// URL.`); return u; };
    const sha = f.sha256.value.trim().toLowerCase();
    if (sha && !/^[a-f0-9]{64}$/.test(sha)) throw new Error('SHA-256 must be exactly 64 hex characters.');
    const override = f.format.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return {
      slug: sl,
      title: t,
      tagline: f.tagline.value.trim().slice(0, 300),
      description: f.description.value.trim().slice(0, 20000),
      category: f.category.value,
      tags: f.tags.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20),
      format: override || detectFormat(url),
      formatAuto: !override,
      license: f.license.value,
      version: f.version.value.trim(),
      changelog: changelog.get(),
      minOS: f.minOS.value.trim(),
      fileSize: f.fileSize.value.trim(),
      downloadUrl: url,
      mirrors: mirrors.get().map((u) => checkUrl(u, 'Mirror URL')),
      sha256: sha,
      iconUrl: checkUrl(f.iconUrl.value.trim(), 'Icon URL'),
      bannerUrl: checkUrl(f.bannerUrl.value.trim(), 'Banner URL'),
      screenshots: shots.get().map((u) => checkUrl(u, 'Screenshot URL')),
      featured: f.featured.checked,
      verified: f.verified.checked,
      status: f.status.value
    };
  }
  modal = openModal(isEdit ? `Edit — ${d.title}` : mode === 'duplicate' ? 'Duplicate listing' : 'New listing', form);
}

/* ---- One-click Publish Update ---- */
function bumpVersion(v) {
  const m = /^(.*?)(\d+)(\D*)$/.exec(v || '');
  if (!m) return v ? v + '.1' : '1.0.0';
  return m[1] + (Number(m[2]) + 1) + m[3];
}
function openPublishUpdate(app) {
  const version = inputEl('text', bumpVersion(app.version), { maxlength: 40, required: true });
  const date = inputEl('date', todayStr());
  const notes = h('textarea', { rows: 4, maxlength: 4000, required: true, placeholder: '- Fixed crash on startup\n- New dark mode' });
  const url = inputEl('text', app.downloadUrl, { maxlength: 2048, required: true });
  const sha = inputEl('text', '', { maxlength: 64, placeholder: 'New SHA-256 (leave empty to clear)' });
  const size = inputEl('text', app.fileSize, { maxlength: 40 });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let modal;
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      try {
        const u = safeHttpsUrl(url.value);
        if (!u) throw new Error('Download URL must be a valid https:// link.');
        const hash = sha.value.trim().toLowerCase();
        if (hash && !/^[a-f0-9]{64}$/.test(hash)) throw new Error('SHA-256 must be exactly 64 hex characters.');
        const entry = { date: date.value || todayStr(), version: version.value.trim(), notes: notes.value.trim() };
        const payload = {
          version: entry.version,
          changelog: [entry, ...(Array.isArray(app.changelog) ? app.changelog : [])].slice(0, 100),
          downloadUrl: u,
          sha256: hash,
          fileSize: size.value.trim(),
          updatedAt: serverTimestamp()
        };
        if (app.formatAuto !== false) { payload.format = detectFormat(u); payload.formatAuto = true; }
        // Only these fields are written: downloads, comments, ratings and createdAt are preserved untouched.
        await updateDoc(doc(db, 'apps', app.slug), payload);
        toast(`Update ${entry.version} published`, 'success');
        modal.close();
      } catch (ex) { err.textContent = errText(ex); }
    }
  },
  h('p', { class: 'muted', text: `Current: v${app.version || '—'} • ${fmtNum(app.downloads)} downloads, ${fmtNum(app.commentCount)} comments and all ratings are preserved.` }),
  h('div', { class: 'grid2' }, field('New version *', version), field('Release date', date)),
  field('Changelog note *', notes), field('New download URL *', url),
  h('div', { class: 'grid2' }, field('New SHA-256', sha), field('New file size', size)),
  err,
  h('div', { class: 'modal-foot' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => modal.close() }, 'Cancel'), h('button', { type: 'submit', class: 'btn btn-primary' }, 'Publish update')));
  modal = openModal(`Publish update — ${app.title}`, form, true);
}

/* ---- Moderation ---- */
views.moderation = {
  mount(host) {
    const tabs = [['all', 'All'], ['unanswered', 'Unanswered'], ['pinned', 'Pinned'], ['dev', 'Developer Replies']];
    views.moderation.tabs = h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, l]) => h('button', {
      type: 'button', class: 'tab' + (modTab === k ? ' active' : ''), 'data-k': k, text: l,
      onclick: () => { modTab = k; $$('.tab', views.moderation.tabs).forEach((t) => t.classList.toggle('active', t.dataset.k === k)); views.moderation.update(); }
    })));
    views.moderation.list = h('div');
    host.append(views.moderation.tabs, views.moderation.list);
  },
  update() {
    const list = views.moderation.list;
    if (!list || !list.isConnected) return;
    const items = allComments().sort((a, b) => (toMs(b.createdAt) || Date.now()) - (toMs(a.createdAt) || Date.now()));
    let shown = items;
    if (modTab === 'unanswered') shown = unansweredList(items);
    else if (modTab === 'pinned') shown = items.filter((c) => c.pinned === true);
    else if (modTab === 'dev') shown = items.filter((c) => c.isDeveloper === true);
    if (!shown.length) { list.replaceChildren(h('div', { class: 'empty glass item', text: 'Nothing here yet.' })); return; }
    const titleOf = (slug) => (slug === 'guestbook' ? 'Store guestbook' : (S.apps.find((a) => a.slug === slug) || {}).title || slug);
    list.replaceChildren(...shown.slice(0, 200).map((c) => {
      const key = c.source + '/' + c.id;
      const top = !c.parentId;
      const form = replyOpen === key ? replyForm(c, key) : null;
      return h('article', { class: 'item glass' + (c.isDeveloper === true ? ' dev' : '') },
        h('div', { class: 'item-head' },
          h('strong', { text: c.authorName || 'Guest' }),
          c.isDeveloper === true && h('span', { class: 'badge dev', text: 'Ghassan Bin Zia • Developer' }),
          c.pinned === true && h('span', { class: 'badge pin', text: 'Pinned' }),
          !top && h('span', { class: 'badge', text: 'Reply' }),
          h('span', { class: 'badge', text: titleOf(c.source) }),
          h('span', { class: 'muted small', text: fmtDT(toMs(c.createdAt)) })),
        h('p', { class: 'item-text', text: c.text }),
        h('div', { class: 'item-actions' },
          h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => { replyOpen = replyOpen === key ? null : key; views.moderation.update(); } }, 'Reply as Developer'),
          top && h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => togglePin(c) }, c.pinned === true ? 'Unpin' : 'Pin'),
          h('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: () => deleteComment(c) }, 'Delete')),
        form);
    }));
  }
};
function replyForm(c, key) {
  const ta = h('textarea', { rows: 3, maxlength: 1000, placeholder: `Reply as “${OWNER_NAME} • Official Developer”…`, 'aria-label': 'Reply text' });
  ta.value = drafts.get(key) || '';
  ta.addEventListener('input', () => drafts.set(key, ta.value));
  const err = h('span', { class: 'form-error' });
  return h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) { err.textContent = 'Write something first.'; return; }
      try {
        const colRef = c.source === 'guestbook' ? collection(db, 'guestbook') : collection(db, 'apps', c.source, 'comments');
        const b = writeBatch(db);
        b.set(doc(colRef), {
          uid: S.user.uid, authorName: OWNER_NAME, authorPhoto: '', text, isDeveloper: true, pinned: false,
          parentId: c.parentId || c.id, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        });
        if (c.source !== 'guestbook') b.update(doc(db, 'apps', c.source), { commentCount: increment(1) });
        await b.commit();
        drafts.delete(key);
        replyOpen = null;
        toast('Official reply posted', 'success');
      } catch (ex) { err.textContent = errText(ex); }
    }
  }, ta, err, h('div', { class: 'item-actions' }, h('button', { type: 'submit', class: 'btn btn-primary btn-sm' }, 'Post official reply'), h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { replyOpen = null; views.moderation.update(); } }, 'Cancel')));
}
async function togglePin(c) {
  try { await updateDoc(c.ref, { pinned: !(c.pinned === true), updatedAt: serverTimestamp() }); } catch (e) { toast(errText(e), 'error'); }
}
async function deleteComment(c) {
  const replies = c.parentId ? [] : allComments().filter((x) => x.source === c.source && x.parentId === c.id);
  const msg = replies.length ? `Delete this comment and its ${replies.length} repl${replies.length === 1 ? 'y' : 'ies'}?` : 'Delete this comment?';
  if (!window.confirm(msg)) return;
  try {
    const b = writeBatch(db);
    b.delete(c.ref);
    replies.forEach((r) => b.delete(r.ref));
    if (c.source !== 'guestbook') b.update(doc(db, 'apps', c.source), { commentCount: increment(-(1 + replies.length)) });
    await b.commit();
    toast('Deleted', 'success');
  } catch (e) { toast(errText(e), 'error'); }
}

/* ---- Reports ---- */
const REASON_LABEL = { 'broken-link': 'Broken link', malware: 'Malware / unsafe', copyright: 'Copyright / DMCA', 'wrong-info': 'Wrong info', other: 'Other' };
views.reports = {
  mount(host) {
    const tabs = [['open', 'Open'], ['resolved', 'Resolved'], ['all', 'All']];
    views.reports.tabs = h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('button', {
      type: 'button', class: 'tab' + (repTab === k ? ' active' : ''), 'data-k': k, text: l,
      onclick: () => { repTab = k; $$('.tab', views.reports.tabs).forEach((t) => t.classList.toggle('active', t.dataset.k === k)); views.reports.update(); }
    })));
    views.reports.list = h('div');
    host.append(views.reports.tabs, views.reports.list);
  },
  update() {
    const list = views.reports.list;
    if (!list || !list.isConnected) return;
    const shown = S.reports.filter((r) => repTab === 'all' || r.status === repTab);
    if (!shown.length) { list.replaceChildren(h('div', { class: 'empty glass item', text: 'No reports in this view. 🎉' })); return; }
    const base = PUBLIC_SITE_URL.replace(/\/?$/, '/');
    list.replaceChildren(...shown.map((r) => h('article', { class: 'item glass' },
      h('div', { class: 'item-head' },
        h('span', { class: 'badge ' + (r.status === 'open' ? 'open' : 'pub'), text: r.status }),
        h('strong', { text: REASON_LABEL[r.reason] || r.reason }),
        h('span', { class: 'badge', text: r.appSlug }),
        h('span', { class: 'muted small', text: fmtDT(toMs(r.createdAt)) })),
      r.message ? h('p', { class: 'item-text', text: r.message }) : h('p', { class: 'muted', text: '(no message)' }),
      r.contactEmail ? h('p', { class: 'muted small', text: 'Contact: ' + r.contactEmail }) : null,
      h('div', { class: 'item-actions' },
        safeHttpsUrl(base + '?app=' + encodeURIComponent(r.appSlug)) && h('a', { class: 'btn btn-ghost btn-sm', href: base + '?app=' + encodeURIComponent(r.appSlug), target: '_blank', rel: 'noopener noreferrer' }, 'Open listing'),
        h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: async () => { try { await updateDoc(r.ref, { status: r.status === 'open' ? 'resolved' : 'open' }); } catch (e) { toast(errText(e), 'error'); } } }, r.status === 'open' ? 'Mark resolved' : 'Reopen'),
        h('button', { type: 'button', class: 'btn btn-danger btn-sm', onclick: async () => { if (window.confirm('Delete this report?')) { try { await deleteDoc(r.ref); } catch (e) { toast(errText(e), 'error'); } } } }, 'Delete')))));
  }
};

/* ---- Settings & SEO utilities ---- */
const SETTINGS_DEFAULT = {
  storeName: 'GBZ Store', developerName: OWNER_NAME, tagline: 'The official home of apps, games, PC software, tools and files created by Ghassan Bin Zia.',
  announcementText: '', announcementUrl: '', announcementActive: false,
  bio: 'I build apps, tools and software and publish every release here — verified, versioned and free to download.',
  contactEmail: '', socialLinks: { github: '', youtube: '', instagram: '', telegram: '', website: '' }, privacyText: '', dmcaText: ''
};
views.settings = {
  async mount(host) {
    const s = { ...SETTINGS_DEFAULT, ...(S.settings || {}) };
    try {
      const snap = await getDoc(doc(db, 'settings', 'store'));
      if (snap.exists()) Object.assign(s, snap.data());
    } catch (e) { toast('Could not load settings: ' + errText(e), 'error'); }
    if (active !== 'settings') return;
    const soc = { ...SETTINGS_DEFAULT.socialLinks, ...(s.socialLinks || {}) };
    const f = {
      storeName: inputEl('text', s.storeName, { maxlength: 80 }),
      developerName: inputEl('text', s.developerName, { maxlength: 80 }),
      tagline: inputEl('text', s.tagline, { maxlength: 300 }),
      announcementText: inputEl('text', s.announcementText, { maxlength: 300 }),
      announcementUrl: inputEl('text', s.announcementUrl, { maxlength: 2048, placeholder: 'https:// (optional)' }),
      announcementActive: h('input', { type: 'checkbox' }),
      bio: h('textarea', { rows: 4, maxlength: 3000 }),
      contactEmail: inputEl('text', s.contactEmail, { maxlength: 200 }),
      github: inputEl('text', soc.github, { maxlength: 2048, placeholder: 'https://github.com/…' }),
      youtube: inputEl('text', soc.youtube, { maxlength: 2048 }),
      instagram: inputEl('text', soc.instagram, { maxlength: 2048 }),
      telegram: inputEl('text', soc.telegram, { maxlength: 2048 }),
      website: inputEl('text', soc.website, { maxlength: 2048 }),
      privacyText: h('textarea', { rows: 8, maxlength: 20000, placeholder: 'Leave empty to use the built-in default policy.' }),
      dmcaText: h('textarea', { rows: 6, maxlength: 20000, placeholder: 'Leave empty to use the built-in default notice.' })
    };
    f.announcementActive.checked = s.announcementActive === true;
    f.bio.value = s.bio || '';
    f.privacyText.value = s.privacyText || '';
    f.dmcaText.value = s.dmcaText || '';
    const err = h('p', { class: 'form-error', role: 'alert' });
    const form = h('form', {
      class: 'panel glass',
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = '';
        try {
          const links = {};
          for (const k of ['github', 'youtube', 'instagram', 'telegram', 'website']) {
            const v = f[k].value.trim();
            if (v && !safeHttpsUrl(v)) throw new Error(`${k} link must be a valid https:// URL.`);
            links[k] = v ? safeHttpsUrl(v) : '';
          }
          const ann = f.announcementUrl.value.trim();
          if (ann && !safeHttpsUrl(ann)) throw new Error('Announcement link must be a valid https:// URL.');
          const email = f.contactEmail.value.trim();
          if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) throw new Error('Contact email looks invalid.');
          await setDoc(doc(db, 'settings', 'store'), {
            storeName: f.storeName.value.trim() || 'GBZ Store',
            developerName: f.developerName.value.trim() || OWNER_NAME,
            tagline: f.tagline.value.trim(),
            announcementText: f.announcementText.value.trim(),
            announcementUrl: ann ? safeHttpsUrl(ann) : '',
            announcementActive: f.announcementActive.checked,
            bio: f.bio.value.trim(),
            contactEmail: email,
            socialLinks: links,
            privacyText: f.privacyText.value.trim(),
            dmcaText: f.dmcaText.value.trim(),
            updatedAt: serverTimestamp()
          });
          toast('Settings saved', 'success');
        } catch (ex) { err.textContent = errText(ex); }
      }
    },
    h('h2', { text: 'Store settings' }),
    h('div', { class: 'grid2' }, field('Store name', f.storeName), field('Developer name', f.developerName)),
    field('Tagline', f.tagline),
    h('fieldset', null, h('legend', { text: 'Announcement banner' }), field('Text', f.announcementText), field('Optional link', f.announcementUrl), field('Show banner on the storefront', f.announcementActive, null, 'check')),
    field('Developer bio (basic markdown)', f.bio),
    field('Contact email', f.contactEmail),
    h('fieldset', null, h('legend', { text: 'Social links' }),
      h('div', { class: 'grid2' }, field('GitHub', f.github), field('YouTube', f.youtube), field('Instagram', f.instagram), field('Telegram', f.telegram), field('Website', f.website))),
    field('Privacy policy text (markdown)', f.privacyText),
    field('DMCA notice text (markdown)', f.dmcaText),
    err,
    h('div', { class: 'modal-foot' }, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Save settings')));

    const seedMsg = h('p', { class: 'muted small' });
    const tools = h('section', { class: 'panel glass' },
      h('h2', { text: 'Database & SEO utilities' }),
      h('p', { class: 'muted', text: 'First run: initialize the database once. Back up regularly. Regenerate the sitemap after publishing new listings, then replace sitemap.xml in the public repository.' }),
      h('div', { class: 'item-actions' },
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => seedDatabase(seedMsg) }, 'Initialize database (safe seeder)'),
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: (e) => downloadBackup(e.currentTarget, seedMsg) }, 'Download full JSON backup'),
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: downloadSitemap }, 'Generate & download sitemap.xml')),
      seedMsg);
    host.replaceChildren(tools, form);
  }
};
async function seedDatabase(msgEl) {
  try {
    const out = [];
    const sRef = doc(db, 'stats', 'global');
    if (!(await getDoc(sRef)).exists()) { await setDoc(sRef, { totalVisitors: 0, totalDownloads: 0, updatedAt: serverTimestamp() }); out.push('stats/global created'); } else out.push('stats/global already exists (untouched)');
    const stRef = doc(db, 'settings', 'store');
    if (!(await getDoc(stRef)).exists()) { await setDoc(stRef, { ...SETTINGS_DEFAULT, updatedAt: serverTimestamp() }); out.push('settings/store created'); } else out.push('settings/store already exists (untouched)');
    msgEl.textContent = out.join(' • ');
    toast('Database initialized', 'success');
  } catch (e) { msgEl.textContent = 'Seeder failed: ' + errText(e); toast(errText(e), 'error'); }
}
function ser(v) {
  if (v && typeof v.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(ser);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = ser(v[k]); return o; }
  return v;
}
async function downloadBackup(btn, msgEl) {
  btn.disabled = true;
  try {
    msgEl.textContent = 'Collecting data…';
    const out = { exportedAt: new Date().toISOString(), project: firebaseConfig.projectId, stats: null, settings: null, apps: [], guestbook: [], reports: [] };
    const st = await getDoc(doc(db, 'stats', 'global'));
    out.stats = st.exists() ? ser(st.data()) : null;
    const se = await getDoc(doc(db, 'settings', 'store'));
    out.settings = se.exists() ? ser(se.data()) : null;
    const apps = await getDocs(collection(db, 'apps'));
    for (const a of apps.docs) {
      const comments = await getDocs(collection(db, 'apps', a.id, 'comments'));
      const ratings = await getDocs(collection(db, 'apps', a.id, 'ratings'));
      out.apps.push({ id: a.id, ...ser(a.data()), comments: comments.docs.map((d) => ({ id: d.id, ...ser(d.data()) })), ratings: ratings.docs.map((d) => ({ id: d.id, ...ser(d.data()) })) });
    }
    out.guestbook = (await getDocs(collection(db, 'guestbook'))).docs.map((d) => ({ id: d.id, ...ser(d.data()) }));
    out.reports = (await getDocs(collection(db, 'reports'))).docs.map((d) => ({ id: d.id, ...ser(d.data()) }));
    saveFile(`gbz-store-backup-${todayStr()}.json`, JSON.stringify(out, null, 2), 'application/json');
    msgEl.textContent = `Backup downloaded: ${out.apps.length} apps, ${out.guestbook.length} guestbook entries, ${out.reports.length} reports.`;
  } catch (e) { msgEl.textContent = 'Backup failed: ' + errText(e); toast(errText(e), 'error'); }
  btn.disabled = false;
}
function xmlEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;'); }
function downloadSitemap() {
  const base = PUBLIC_SITE_URL.replace(/\/?$/, '/');
  if (!safeHttpsUrl(base)) { toast('PUBLIC_SITE_URL in firebase-config.js must be a valid https:// URL.', 'error'); return; }
  const rows = [{ loc: base, last: todayStr(), freq: 'daily', pri: '1.0' }, { loc: base + '?view=community', last: todayStr(), freq: 'daily', pri: '0.5' }];
  S.apps.filter((a) => a.status === 'published').sort((a, b) => a.slug.localeCompare(b.slug)).forEach((a) => {
    rows.push({ loc: base + '?app=' + encodeURIComponent(a.slug), last: a._updated ? new Date(a._updated).toISOString().slice(0, 10) : todayStr(), freq: 'weekly', pri: '0.8' });
  });
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    rows.map((r) => `  <url>\n    <loc>${xmlEsc(r.loc)}</loc>\n    <lastmod>${r.last}</lastmod>\n    <changefreq>${r.freq}</changefreq>\n    <priority>${r.pri}</priority>\n  </url>`).join('\n') + '\n</urlset>\n';
  saveFile('sitemap.xml', xml, 'application/xml');
  toast(`sitemap.xml generated with ${rows.length} URLs`, 'success');
}

/* -------------------------------------------------------------------- boot */
function boot() {
  if (!CONFIGURED) {
    setGateMsg('Setup required: paste your Firebase web config into firebase-config.js.');
    $('#g-google').disabled = true;
    $('#g-form').querySelectorAll('input,button').forEach((x) => { x.disabled = true; });
    return;
  }
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  wireGate();
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-sec]');
    if (b) switchSection(b.dataset.sec);
  });
  onAuthStateChanged(auth, onUser);
}
boot();
