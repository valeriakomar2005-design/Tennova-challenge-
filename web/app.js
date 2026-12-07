// =====================================================================
// TENNOVA CHALLENGE — aplicação web (HTML + JavaScript, sem build)
// Dados e regras vivem no Supabase (ver supabase/schema.sql).
// =====================================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { CONFIG } from './config.js';

const app = document.getElementById('app');
const configured = /^https:\/\/.+/.test(CONFIG.SUPABASE_URL) && !CONFIG.SUPABASE_ANON_KEY.startsWith('COLOCA');
const sb = configured ? createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY) : null;

const state = {
  session: null,
  bootedFor: undefined,
  recovery: false,
  profiles: new Map(),
  me: null,
  unread: 0,
  channel: null,
  ui: {},            // elementos fixos do ecrã (main, badge, nav)
  renderToken: 0,
  tabs: {},          // separador escolhido em cada ecrã
};

// ---------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------

/** Cria um elemento. Texto é sempre inserido como texto (nunca HTML). */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

// Ícones estáticos (sem dados do utilizador)
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  games: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  chart: '<path d="M6 20V11M12 20V4M18 20v-6"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6c3.2 3.2 3.2 9.6 0 12.8M18.4 5.6c-3.2 3.2-3.2 9.6 0 12.8"/>',
  userPlus: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2.2.6 3.5 2.6 3.5 5.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pulse: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  ladder: '<path d="M7 3v18M17 3v18M7 7h10M7 12h10M7 17h10"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  book: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-4a3 3 0 0 0-3 3"/><path d="M20 4v14h-6"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
};

// ---------------------------------------------------------------------
// Modo claro / escuro: "auto" segue o telemóvel; a escolha fica guardada neste aparelho
// ---------------------------------------------------------------------
const THEME_KEY = 'tnv-theme';
function themePref() {
  try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; }
}
function applyTheme(pref = themePref()) {
  const dark = pref === 'dark' || (pref === 'auto' && !matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0F1411' : '#F2EEE6');
}
function setTheme(pref) {
  try { pref === 'auto' ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, pref); } catch { /* sem armazenamento: vale só nesta visita */ }
  applyTheme(pref);
}
applyTheme();
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (themePref() === 'auto') applyTheme(); });
// ---------------------------------------------------------------------
// Ilustrações: troféu e medalhas dourados, bola de ténis realista (SVG estático, sem dados do utilizador)
// ---------------------------------------------------------------------
const ART_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
  <linearGradient id="tnGold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8A6420"/><stop offset=".28" stop-color="#E9C977"/><stop offset=".45" stop-color="#FFF1BF"/><stop offset=".62" stop-color="#D2A94C"/><stop offset="1" stop-color="#7A561A"/></linearGradient>
  <linearGradient id="tnGoldV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6DE97"/><stop offset="1" stop-color="#9C7428"/></linearGradient>
  <radialGradient id="tnDisc" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#FFF4C9"/><stop offset=".45" stop-color="#E2BE63"/><stop offset="1" stop-color="#8E6722"/></radialGradient>
  <radialGradient id="tnFelt" cx="40%" cy="34%" r="70%"><stop offset="0" stop-color="#F1FA7A"/><stop offset=".35" stop-color="#D8EC2C"/><stop offset=".75" stop-color="#B9CC22"/><stop offset="1" stop-color="#7E8E10"/></radialGradient>
  <radialGradient id="tnShade" cx="38%" cy="32%" r="72%"><stop offset="0" stop-color="#FFFFF0" stop-opacity=".45"/><stop offset=".3" stop-color="#FFFFF0" stop-opacity="0"/><stop offset=".92" stop-color="#1E2400" stop-opacity=".42"/><stop offset="1" stop-color="#141800" stop-opacity=".65"/></radialGradient>
  <filter id="tnFuzz" x="-8%" y="-8%" width="116%" height="116%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="6" xChannelSelector="R" yChannelSelector="G" result="d"/><feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="9" result="n2"/><feColorMatrix in="n2" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.3 0 0 0 -.55" result="dk"/><feComposite in="dk" in2="d" operator="in" result="dki"/><feMerge><feMergeNode in="d"/><feMergeNode in="dki"/></feMerge></filter>
  <clipPath id="tnBallClip"><circle cx="100" cy="100" r="92"/></clipPath>
  <symbol id="tnBall" viewBox="0 0 200 200"><g filter="url(#tnFuzz)"><circle cx="100" cy="100" r="92" fill="url(#tnFelt)"/><g clip-path="url(#tnBallClip)" fill="none" stroke-linecap="round"><path d="M44 6C92 40 104 106 66 196M156 4C108 38 96 104 134 194" stroke="#3E4A06" stroke-opacity=".3" stroke-width="15"/><path d="M44 6C92 40 104 106 66 196M156 4C108 38 96 104 134 194" stroke="#F3F1E2" stroke-width="9"/></g><circle cx="100" cy="100" r="92" fill="url(#tnShade)"/></g></symbol>
</defs></svg>`;
document.body.insertAdjacentHTML('afterbegin', ART_DEFS);

const ART = {
  ball: '<use href="#tnBall" x="2" y="2" width="60" height="60"/>',
  trophy: `<ellipse cx="32" cy="60" rx="17" ry="2.5" fill="#000" opacity=".18"/>
    <path d="M17 12h-6c0 9 4.5 14 10 15M47 12h6c0 9-4.5 14-10 15" fill="none" stroke="url(#tnGoldV)" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M16 7h32v12c0 11-7 18-16 18S16 30 16 19z" fill="url(#tnGold)"/>
    <path d="M16 7h32v3H16z" fill="#FFF3C4" opacity=".7"/>
    <path d="M22 11c0 9 2 15 6.5 19" fill="none" stroke="#FFFBE6" stroke-width="2.4" stroke-linecap="round" opacity=".75"/>
    <path d="M28.5 36h7l1.5 9h-10z" fill="url(#tnGoldV)"/>
    <rect x="21" y="45" width="22" height="4.5" rx="1.5" fill="url(#tnGold)"/>
    <rect x="17" y="49.5" width="30" height="10" rx="2" fill="#12352A"/>
    <rect x="25" y="52.5" width="14" height="4" rx="1" fill="url(#tnGold)" opacity=".9"/>`,
  medal: `<path d="M19 3h11l7 21H26z" fill="#12352A"/><path d="M45 3H34l-7 21h11z" fill="#2F6B44"/><path d="M30 3h4l-2 6z" fill="#D4F25A"/>
    <circle cx="32" cy="41" r="19" fill="url(#tnDisc)"/><circle cx="32" cy="41" r="14" fill="none" stroke="#8E6722" stroke-width="1.4" opacity=".7"/>
    <path d="M22 33a13 13 0 0 1 10-6" fill="none" stroke="#FFF8DC" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>`,
};
// kind: 'trophy' | 'medal' | 'ball'; label (opcional) é gravado na medalha
function art(kind, size = 48, label = '') {
  const span = document.createElement('span');
  span.className = 'art art-' + kind;
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 64 64">${ART[kind]}</svg>`;
  if (label) {
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.setAttribute('x', '32'); t.setAttribute('y', '46.5'); t.setAttribute('text-anchor', 'middle');
    t.setAttribute('class', 'art-label'); t.textContent = label;
    span.firstChild.appendChild(t);
  }
  return span;
}
// Números que contam até ao valor (nível, pontos, estatísticas)
function animateNumbers(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = Number(el.dataset.count), dec = Number(el.dataset.dec || 0), suffix = el.dataset.suffix || '';
    if (!Number.isFinite(to)) return;
    const t0 = performance.now(), dur = 700;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = (to * e).toFixed(dec).replace('.', ',') + suffix;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
function ballLoader(text = '') {
  return h('div', { class: 'ball-loader', role: 'status', 'aria-label': text || 'A carregar' },
    h('div', { class: 'bl-ball' }, art('ball', 44)), h('div', { class: 'bl-shadow' }),
    text ? h('div', { class: 'small muted' }, text) : null);
}

function icon(name, size = 20) {
  const span = document.createElement('span');
  span.setAttribute('aria-hidden', 'true');
  span.style.display = 'inline-flex';
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}

let toastTimer;
function toast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'show' + (isError ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 3200);
}

function friendlyError(e) {
  const msg = (e && (e.message || e.error_description)) || String(e);
  if (/Invalid login credentials/i.test(msg)) return 'Email ou palavra-passe errados.';
  if (/Email not confirmed/i.test(msg)) return 'Ainda não confirmaste o email. Vê a tua caixa de correio.';
  if (/User already registered/i.test(msg)) return 'Já existe uma conta com este email.';
  if (/Password should be at least/i.test(msg)) return 'A palavra-passe tem de ter pelo menos 6 caracteres.';
  if (/rate limit/i.test(msg)) return 'Demasiadas tentativas. Espera um pouco e tenta outra vez.';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Sem ligação. Verifica a internet.';
  return msg;
}

async function q(promise) {
  const { data, error, count } = await promise;
  if (error) throw new Error(friendlyError(error));
  return count != null && data == null ? count : data;
}
const rpc = (fn, args) => q(sb.rpc(fn, args));

const fmtLevel = (x) => Number(x).toFixed(1).replace('.', ',');
const fmtDelta = (x) => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(Number(x)).toFixed(2).replace('.', ',');
const expected = (a, b) => 1 / (1 + Math.pow(10, (Number(b) - Number(a)) / 2));
const K = 0.15;

function fmtDate(iso, withTime = true) {
  if (!iso) return 'Data a combinar';
  const d = new Date(iso);
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (withTime) Object.assign(opts, { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleString('pt-PT', opts);
}
function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 86400 * 7) return `há ${Math.floor(s / 86400)} d`;
  return new Date(iso).toLocaleDateString('pt-PT');
}
function age(birth) {
  if (!birth) return null;
  const b = new Date(birth + 'T00:00:00');
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}
function monthStart(offset = 0) {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`;
}
function monthName(iso) {
  return new Date(iso + 'T00:00:00').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
}
function weekStart() {
  const d = new Date();
  const day = (d.getDay() + 6) % 7; // segunda = 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
}

// ---------------------------------------------------------------------
// Atletas
// ---------------------------------------------------------------------

const PALETTE = ['#E9D6C1', '#C9DDE9', '#E6C9D8', '#D8E4B8', '#F1DFA6', '#CFC9E9', '#BFE3D3'];
function prof(id) {
  return state.profiles.get(id) || { id, name: 'Atleta', turma: '', level: 3, points: 0, wins: 0, losses: 0 };
}
function initials(name) {
  return (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function avatar(p, size = 44) {
  const hash = [...(p.id || '')].reduce((a, c) => a + c.charCodeAt(0), 0);
  const el = h('span', {
    class: 'avatar',
    style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.34)}px;background:${PALETTE[hash % PALETTE.length]}`,
    'aria-hidden': 'true',
  });
  const url = p.avatar_url || '';
  if (url.startsWith(CONFIG.SUPABASE_URL + '/storage/')) el.append(h('img', { src: url, alt: '' }));
  else el.textContent = initials(p.name);
  return el;
}
function byPoints() {
  return players().sort((a, b) => b.points - a.points || b.level - a.level);
}
function rankOf(id) {
  return byPoints().findIndex((p) => p.id === id) + 1;
}

// Email e data de nascimento nunca saem da base de dados para outros atletas.
const PROFILE_COLS = 'id,name,turma,level,points,wins,losses,avatar_url,visibility,verified,status,is_admin,is_player,ladder_pos,last_played_at,created_at';
async function loadProfiles() {
  const [rows, details] = await Promise.all([
    q(sb.from('profiles').select(PROFILE_COLS)),
    rpc('profile_details'),
  ]);
  const extra = new Map(details.map((d) => [d.id, d]));
  for (const p of rows) {
    const d = extra.get(p.id);
    p.age = d ? d.age : null;
    p.availability = d ? d.availability : '';
  }
  state.profiles = new Map(rows.map((p) => [p.id, p]));
  state.me = state.profiles.get(state.session.user.id) || null;
  return rows;
}
/** Atletas que podem jogar: aprovados pelo treinador e com a conta ativa. */
function players() {
  return [...state.profiles.values()].filter((p) => p.verified && p.status === 'active' && p.is_player !== false);
}
const canPlay = (p) => p.verified && p.status === 'active' && p.is_player !== false;
/** Nos primeiros 5 jogos o nível é provisório e mexe mais. */
const provisional = (p) => p.wins + p.losses < 5;
/** Aplica prazos da escada e descidas por inatividade (seguro chamar sempre). */
async function housekeeping() { try { await rpc('ladder_housekeeping'); } catch { /* sem efeito no ecrã */ } }
async function loadMyMatches() {
  const id = state.me.id;
  return q(sb.from('matches').select('*')
    .or(`challenger.eq.${id},opponent.eq.${id}`)
    .order('created_at', { ascending: false }).limit(300));
}
async function refreshUnread() {
  if (!state.me) return;
  state.unread = await q(sb.from('notifications').select('id', { count: 'exact', head: true })
    .eq('user_id', state.me.id).eq('read', false));
  const b = state.ui.badge;
  if (b) { b.textContent = state.unread > 9 ? '9+' : String(state.unread); b.hidden = state.unread === 0; }
}

// ---------------------------------------------------------------------
// Arranque e sessão
// ---------------------------------------------------------------------

if (!configured) {
  // Antes de a base de dados estar ligada, os visitantes veem um "em breve"
  app.replaceChildren(h('div', { class: 'landing' }, landingHero(true),
    h('p', { class: 'land-foot' }, h('a', { href: 'regulamento.html' }, 'Ver o regulamento'), ` · ${CONFIG.CLUB_NAME} · ${CONFIG.CLUB_CITY}`)));
  console.info('TENNOVA: preenche SUPABASE_URL e SUPABASE_ANON_KEY no config.js (ver README).');
} else {
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') state.recovery = true;
    state.session = session;
    const uid = session?.user?.id || null;
    if (uid !== state.bootedFor || event === 'PASSWORD_RECOVERY') {
      state.bootedFor = uid;
      setTimeout(boot, 0); // fora do callback, como o Supabase recomenda
    }
  });
  window.addEventListener('hashchange', () => { if (state.me) render(); });
}

async function boot() {
  if (state.session) document.querySelector('.sheet-wrap')?.remove();
  if (state.channel) { sb.removeChannel(state.channel); state.channel = null; }
  if (state.recovery && state.session) return app.replaceChildren(viewNewPassword());
  if (!state.session) return app.replaceChildren(viewAuth());

  app.replaceChildren(ballLoader());
  try {
    await loadProfiles();
  } catch (e) {
    return app.replaceChildren(h('div', { class: 'auth' }, h('p', { class: 'error' }, e.message),
      h('button', { class: 'btn ghost', onclick: () => location.reload() }, 'Tentar outra vez')));
  }
  if (!state.me) {
    return app.replaceChildren(h('div', { class: 'auth' },
      h('p', { class: 'error' }, 'O teu perfil ainda não existe. Confirma que o schema.sql foi corrido no Supabase.'),
      h('button', { class: 'btn ghost', onclick: () => sb.auth.signOut() }, 'Sair')));
  }
  if (!canPlay(state.me) && !state.me.is_admin) return app.replaceChildren(viewGate());
  buildShell();
  state.channel = sb.channel('notif-' + state.me.id)
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${state.me.id}` },
      (payload) => { toast(payload.new.body); refreshUnread(); })
    .subscribe();
  refreshUnread().catch(() => {});
  render();
}

function brandHero(text) {
  return h('div', { class: 'auth-hero' },
    h('b', {}, 'TENNOVA'), h('small', {}, 'CHALLENGE'),
    h('p', {}, text));
}

/** Ecrã para contas por aprovar ou suspensas. */
function viewGate() {
  const me = state.me;
  const suspended = me.status === 'suspended';
  return h('div', { class: 'auth' },
    brandHero(suspended ? 'A tua conta está suspensa.' : `Olá, ${me.name.split(' ')[0]}! A tua conta foi criada.`),
    h('div', { class: 'card note' }, suspended
      ? 'O treinador suspendeu a tua conta. Se achas que é um engano, fala com ele no clube.'
      : `Para evitar contas falsas, o treinador do ${CONFIG.CLUB_NAME} tem de confirmar que és atleta do clube. Vais receber uma notificação quando a conta for aprovada.`),
    h('button', { class: 'btn primary big', onclick: () => boot() }, 'Verificar outra vez'),
    h('button', { class: 'btn ghost', onclick: () => sb.auth.signOut() }, 'Sair'),
    suspended ? null : adminCodeBlock(),
    deleteAccountBlock());
}

/** Código de treinador: transforma esta conta em administrador. */
function adminCodeBlock(open = false) {
  const input = h('input', { class: 'input', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'TNV-XXXX-XXXX-XXXX-XXXX', 'aria-label': 'Código de treinador' });
  const msg = h('p', { class: 'error', role: 'alert', style: 'margin:0' });
  const go = h('button', {
    class: 'btn primary', type: 'button',
    onclick: async () => {
      if (!input.value.trim()) { msg.textContent = 'Escreve o código.'; return; }
      go.disabled = true;
      try {
        await rpc('claim_admin', { p_code: input.value });
        toast('Agora és treinador. Bem-vindo à Área do treinador!');
        location.hash = '#/admin';
        boot();
      } catch (e) { msg.textContent = friendlyError(e); go.disabled = false; }
    },
  }, 'Ativar');
  return h('details', { class: 'card', open },
    h('summary', { class: 'small strong', style: 'cursor:pointer' }, 'Sou treinador / administrador'),
    h('div', { class: 'stack', style: 'margin-top:12px' },
      h('p', { class: 'note', style: 'margin:0' }, 'Escreve o código de treinador para gerires contas, resultados, torneios e sorteios.'),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, input), go), msg));
}

/** Apagar a conta (RGPD): fotografias e todos os dados. */
function deleteAccountBlock() {
  const confirmIn = h('input', { class: 'input', placeholder: 'Escreve APAGAR para confirmar', 'aria-label': 'Escreve APAGAR para confirmar' });
  const msg = h('p', { class: 'error', role: 'alert' });
  return h('details', { class: 'card' },
    h('summary', { class: 'small strong', style: 'cursor:pointer' }, 'Apagar a minha conta'),
    h('div', { class: 'stack', style: 'margin-top:12px' },
      h('p', { class: 'note', style: 'margin:0' }, 'Apaga o teu perfil, fotografia, notificações e os jogos em que participaste. Não pode ser desfeito.'),
      confirmIn, msg,
      h('button', {
        class: 'btn danger',
        onclick: async (ev) => {
          if (confirmIn.value.trim().toUpperCase() !== 'APAGAR') { msg.textContent = 'Escreve APAGAR para confirmar.'; return; }
          ev.currentTarget.disabled = true;
          try {
            const id = state.session.user.id;
            const files = await sb.storage.from('avatars').list(id);
            if (files.data && files.data.length) await sb.storage.from('avatars').remove(files.data.map((f) => `${id}/${f.name}`));
            await rpc('delete_my_account');
            await sb.auth.signOut();
            toast('Conta apagada.');
          } catch (e) { msg.textContent = friendlyError(e); ev.target.disabled = false; }
        },
      }, 'Apagar definitivamente')));
}

function buildShell() {
  const main = h('main', { id: 'main' });
  const badge = h('span', { class: 'badge', hidden: true });
  const navItems = [
    ['inicio', 'Início', 'home'],
    ['encontrar', 'Jogadores', 'search'],
    ['comunidade', 'Mural', 'chat'],
    ['jogos', 'Jogos', 'games'],
    ['ranking', 'Ranking', 'chart'],
    ['premios', 'Competir', 'trophy'],
  ];
  const nav = h('nav', { class: 'nav', 'aria-label': 'Navegação principal' },
    navItems.map(([r, label, ic]) => h('a', { href: '#/' + r, 'data-route': r, 'aria-label': label, title: label },
      h('span', { class: 'ico' }, icon(ic, 22)), h('span', { class: 'lbl' }, label))));
  const meLink = h('a', { href: '#/perfil', class: 'icon-btn', 'aria-label': 'O meu perfil', style: 'padding:0;border:0;background:none' });
  state.ui = { main, badge, nav, meLink };
  app.replaceChildren(h('div', { class: 'shell' },
    h('header', { class: 'topbar' },
      h('a', { href: '#/inicio', class: 'brand', 'aria-label': 'TENNOVA CHALLENGE, início' },
        h('b', {}, 'TENNOVA'), h('small', {}, 'CHALLENGE')),
      h('div', { class: 'top-actions' },
        h('button', { type: 'button', class: 'icon-btn theme-btn', 'aria-label': 'Mudar entre modo claro e escuro', title: 'Modo claro / escuro',
          onclick: () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light') },
          h('span', { class: 'moon' }, icon('moon')), h('span', { class: 'sun' }, icon('sun'))),
        h('a', { href: '#/notificacoes', class: 'icon-btn', 'aria-label': 'Notificações' }, icon('bell'), badge),
        meLink)),
    main),
  nav);
}

async function render() {
  if (!state.me) return;
  const token = ++state.renderToken;
  const [route, param, param2] = location.hash.replace(/^#\/?/, '').split('/');
  const views = {
    inicio: viewHome, encontrar: viewFind, desafiar: viewChallenge, jogos: viewGames, comunidade: viewCommunity,
    jogo: viewMatch, torneios: viewTournaments, torneio: viewTournament, regras: viewRules,
    resultado: viewResult, notificacoes: viewNotifs, perfil: viewProfile, editar: viewEdit,
    ranking: viewRanking, premios: viewPrizes, admin: viewAdmin,
  };
  const view = views[route] || viewHome;
  const active = { desafiar: 'encontrar', resultado: 'jogos', jogo: 'jogos', torneios: 'premios', torneio: 'premios', regras: 'premios' }[route] || route || 'inicio';
  if (route !== 'jogo' && state.chat) { sb.removeChannel(state.chat); state.chat = null; }
  state.ui.nav.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a.dataset.route === active));
  if (state.ui.nav.querySelector('a.on')) state.ui.nav.querySelector('a.on').setAttribute('aria-current', 'page');
  state.ui.nav.querySelectorAll('a:not(.on)').forEach((a) => a.removeAttribute('aria-current'));

  const slow = setTimeout(() => {
    if (token === state.renderToken) state.ui.main.replaceChildren(ballLoader());
  }, 250);
  const timer = setTimeout(() => {
    if (token === state.renderToken) state.ui.main.replaceChildren(ballLoader('Está a demorar… verifica a ligação.'));
  }, 10000);
  try {
    const node = await view(param, param2);
    if (token !== state.renderToken) return;
    state.ui.meLink.replaceChildren(avatar(state.me, 44));
    clearTimeout(slow);
    node.classList.add('view-in');
    [...node.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 10)));
    state.ui.main.replaceChildren(node);
    animateNumbers(node);
    window.scrollTo(0, 0);
  } catch (e) {
    clearTimeout(slow);
    if (token !== state.renderToken) return;
    state.ui.main.replaceChildren(h('div', { class: 'card stack' },
      h('p', { class: 'error' }, friendlyError(e)),
      h('button', { class: 'btn ghost', onclick: render }, 'Tentar outra vez')));
  } finally {
    clearTimeout(timer);
  }
}

/** Botão que executa uma ação e volta a desenhar o ecrã. */
function actionBtn(label, cls, fn, okMsg) {
  return h('button', {
    class: 'btn ' + cls,
    onclick: async (ev) => {
      const b = ev.currentTarget;
      b.disabled = true;
      try { await fn(); if (okMsg) toast(okMsg); render(); }
      catch (e) { toast(friendlyError(e), true); b.disabled = false; }
    },
  }, label);
}

function backHeader(title, href = '#/inicio') {
  return h('div', { class: 'row' },
    h('a', { href, class: 'icon-btn', 'aria-label': 'Voltar' }, icon('back')),
    h('h1', { style: 'font-size:22px' }, title));
}

// ---------------------------------------------------------------------
// Entrar / registar
// ---------------------------------------------------------------------

function levelOptions(selected = 3) {
  const opts = [];
  for (let v = 1; v <= 7; v += 0.5) {
    opts.push(h('option', { value: v.toFixed(1), selected: v === selected }, `${fmtLevel(v)} · ${levelName(v)}`));
  }
  return opts;
}
function turmaOptions(selected) {
  const list = [...CONFIG.TURMAS];
  if (selected && !list.includes(selected)) list.push(selected);
  return list.map((t) => h('option', { value: t, selected: t === selected }, t));
}

function authSheet(mode = 'entrar') {
  const msg = h('p', { class: 'error', role: 'alert' });
  const tabs = h('div', { class: 'tabs', role: 'tablist' },
    h('button', { class: mode === 'registar' ? 'on' : '', role: 'tab', type: 'button', 'aria-selected': mode === 'registar', onclick: () => openSheet('registar') }, 'Criar conta'),
    h('button', { class: mode === 'entrar' ? 'on' : '', role: 'tab', type: 'button', 'aria-selected': mode === 'entrar', onclick: () => openSheet('entrar') }, 'Entrar'));

  const email = h('input', { class: 'input', type: 'email', name: 'email', autocomplete: 'email', required: true });
  const pass = h('input', { class: 'input', type: 'password', name: 'password', minlength: 6, required: true, autocomplete: mode === 'entrar' ? 'current-password' : 'new-password' });
  const fields = [
    h('label', { class: 'field' }, h('span', {}, 'Email'), email),
    h('label', { class: 'field' }, h('span', {}, 'Palavra-passe'), pass),
  ];
  let extra = {};
  if (mode === 'registar') {
    extra = {
      name: h('input', { class: 'input', name: 'name', maxlength: 60, required: true, autocomplete: 'name' }),
      turma: turmaPicker(''),
      birth: h('input', { class: 'input', type: 'date', name: 'birth_date', max: new Date().toISOString().slice(0, 10) }),
      level: { value: '' },
      cats: [],
      answers: {},
      suggestion: h('div', { class: 'card', style: 'background:#FFF;border-color:#E2DDD5;color:#15181C', 'aria-live': 'polite' },
        h('span', { class: 'small', style: 'color:#55595F' }, 'Responde às três perguntas e sugerimos-te um nível.')),
    };
    // 4 categorias simples; o número exato fica por trás e ajusta-se com os jogos.
    const pickCat = (l, v) => {
      extra.level.value = (v != null && levelName(v) === l.name ? v : l.start).toFixed(1);
      extra.cats.forEach((c) => { c.checked = c.value === l.name; });
    };
    extra.cats = [...CONFIG.LEAGUES].reverse().map((l) => h('input', { type: 'radio', name: 'categoria', value: l.name,
      onchange: () => pickCat(l, LEVEL_QUIZ.every((x) => extra.answers[x.key]) ? quizLevel(extra.answers) : null) }));
    const showSuggestion = () => {
      const done = LEVEL_QUIZ.every((x) => extra.answers[x.key]);
      if (!done) return;
      const v = quizLevel(extra.answers);
      const l = league({ level: v });
      pickCat(l, v);
      extra.suggestion.replaceChildren(
        h('div', { class: 'small', style: 'color:#55595F' }, 'Categoria sugerida'),
        h('div', { style: 'font-family:var(--display);font-weight:700;font-size:28px' }, l.name),
        h('div', { class: 'small', style: 'color:#55595F' }, l.desc));
    };
    fields.unshift(h('label', { class: 'field' }, h('span', {}, 'Nome'), extra.name));
    fields.push(
      h('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0' }, h('legend', { class: 'legend' }, 'Turma (podes escolher mais do que uma)'),
        extra.turma.el),
      h('label', { class: 'field' }, h('span', {}, 'Data de nascimento'), extra.birth),
      ...LEVEL_QUIZ.map((x) => h('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0' },
        h('legend', { class: 'legend' }, x.q),
        h('div', { class: 'chips' }, x.opts.map((o) => h('label', { class: 'pick' },
          h('input', { type: 'radio', name: 'quiz-' + x.key, required: true,
            onchange: () => { extra.answers[x.key] = o; showSuggestion(); } }),
          h('span', {}, o[0])))))),
      extra.suggestion,
      h('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0' }, h('legend', { class: 'legend' }, 'A tua categoria (podes mudar)'),
        h('div', { class: 'chips' }, extra.cats.map((c) => h('label', { class: 'pick' }, c, h('span', {}, c.value))))),
      h('p', { class: 'note', style: 'margin:0' }, 'A categoria ajusta-se sozinha com os resultados dos teus jogos. O treinador vê as tuas respostas e aprova cada conta nova antes de poderes jogar.'));
    extra.consent = h('input', { type: 'checkbox', required: true, style: 'width:20px;height:20px;margin:2px 0 0;flex-shrink:0' });
    fields.push(h('label', { class: 'row small', style: 'align-items:flex-start;gap:10px' }, extra.consent,
      h('span', {}, 'Li e aceito a ', h('a', { href: 'privacidade.html', target: '_blank', rel: 'noopener' }, 'política de privacidade'),
        '. O meu email e data de nascimento não são mostrados a outros atletas.')));
  }
  const submit = h('button', { class: 'btn big sheet-cta', type: 'submit' }, mode === 'entrar' ? 'Entrar →' : 'Criar a minha conta →');

  const form = h('form', {
    class: 'form',
    onsubmit: async (ev) => {
      ev.preventDefault();
      msg.textContent = '';
      submit.disabled = true;
      try {
        if (mode === 'registar' && !extra.turma.value()) throw new Error('Escolhe pelo menos uma turma.');
        if (mode === 'registar' && !extra.level.value) throw new Error('Escolhe a tua categoria.');
        if (mode === 'entrar') {
          const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
          if (error) throw error;
        } else {
          const { data, error } = await sb.auth.signUp({
            email: email.value.trim(),
            password: pass.value,
            options: {
              emailRedirectTo: location.origin + location.pathname,
              data: {
                name: extra.name.value.trim(), turma: extra.turma.value(),
                birth_date: extra.birth.value, level: extra.level.value,
                level_answers: {
                  ...Object.fromEntries(LEVEL_QUIZ.map((x) => [x.key, extra.answers[x.key] ? extra.answers[x.key][0] : null])),
                  sugerido: LEVEL_QUIZ.every((x) => extra.answers[x.key]) ? quizLevel(extra.answers) : null,
                  escolhido: Number(extra.level.value),
                },
                privacy_accepted: extra.consent.checked ? 'true' : 'false',
              },
            },
          });
          if (error) throw error;
          if (!data.session) {
            form.replaceChildren(h('div', { class: 'stack' },
              h('p', { class: 'sheet-title', style: 'font-size:30px' }, 'Conta criada! 🎾'),
              h('p', { class: 'sheet-sub' }, 'Enviámos-te um email de confirmação. Carrega no link e depois entra com o teu email e palavra-passe. O treinador aprova a tua conta a seguir.'),
              h('button', { class: 'btn big sheet-cta', type: 'button', onclick: () => openSheet('entrar') }, 'Entrar')));
          }
        }
      } catch (e) {
        msg.textContent = friendlyError(e);
        submit.disabled = false;
      }
    },
  }, fields, msg, submit);

  const forgot = mode === 'entrar' ? h('button', {
    class: 'btn ghost sm', style: 'align-self:center',
    onclick: async () => {
      if (!email.value.trim()) { msg.textContent = 'Escreve primeiro o teu email.'; return; }
      const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + location.pathname });
      msg.textContent = error ? friendlyError(error) : 'Enviámos-te um email para mudares a palavra-passe.';
    },
  }, 'Esqueci-me da palavra-passe') : null;

  const close = () => document.querySelector('.sheet-wrap')?.remove();
  return h('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target.classList.contains('sheet-wrap')) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title' },
      h('button', { class: 'sheet-x', type: 'button', 'aria-label': 'Fechar', onclick: close }, '✕'),
      h('div', { class: 'sheet-kicker' }, mode === 'entrar' ? 'BEM-VINDO DE VOLTA' : 'JUNTA-TE AO CHALLENGE'),
      h('h2', { class: 'sheet-title', id: 'sheet-title' }, mode === 'entrar' ? 'O teu próximo jogo espera por ti.' : 'Cria a tua conta.'),
      h('p', { class: 'sheet-sub' }, mode === 'entrar' ? 'Entra para veres os teus desafios, a escada e os torneios.' : `Depois de criares a conta, o treinador do ${CONFIG.CLUB_NAME} aprova-a.`),
      tabs, form, forgot));
}

function openSheet(mode) {
  document.querySelector('.sheet-wrap')?.remove();
  const sheet = authSheet(mode);
  document.body.append(sheet);
  sheet.querySelector('input')?.focus();
}

// Campo de ténis desenhado (como no canvas): linhas brancas sobre o verde, bola verde-lima
const STRINGS_SVG = `<svg viewBox="0 0 400 640" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">
<g fill="none" stroke="#FFFFFF" stroke-opacity=".62" stroke-width="3">
<rect x="40" y="-40" width="320" height="640"/>
<line x1="80" y1="-40" x2="80" y2="600"/><line x1="320" y1="-40" x2="320" y2="600"/>
<line x1="80" y1="130" x2="320" y2="130"/><line x1="80" y1="430" x2="320" y2="430"/>
<line x1="200" y1="130" x2="200" y2="430"/>
</g>
<line x1="20" y1="280" x2="380" y2="280" stroke="#FFFFFF" stroke-opacity=".85" stroke-width="4" stroke-dasharray="2 6"/>
<circle cx="268" cy="196" r="9" fill="#D4F25A"/><circle cx="268" cy="196" r="9" fill="none" stroke="#0F1411" stroke-opacity=".25" stroke-width="1.5"/>
<ellipse cx="274" cy="212" rx="10" ry="3" fill="#0F1411" opacity=".25"/>
</svg>`;

// Questionário de nível (registo): 3 perguntas -> nível sugerido
const LEVEL_QUIZ = [
  { key: 'anos', q: 'Há quanto tempo jogas ténis?', opts: [['Menos de 1 ano', 0], ['1 a 3 anos', 1], ['3 a 5 anos', 2], ['Mais de 5 anos', 3]] },
  { key: 'frequencia', q: 'Quantas vezes jogas por semana?', opts: [['Menos de uma vez', 0], ['Uma vez (1 a 2 horas)', 0.5], ['Duas vezes (2 a 4 horas)', 1], ['Três ou mais vezes (mais de 4 horas)', 1.5]] },
  { key: 'jogo', q: 'Como descreves o teu jogo?', opts: [['Ainda estou a aprender as pancadas', 0], ['Consigo manter trocas de bola e jogar pontos', 1], ['Jogo sets completos e tenho um serviço regular', 2], ['Participo em torneios ou competições', 3]] },
];
function quizLevel(answers) {
  const total = LEVEL_QUIZ.reduce((t, x) => t + (answers[x.key] ? answers[x.key][1] : 0), 0);
  return Math.min(7, Math.max(1, Math.round((1.5 + total * 0.6) * 2) / 2));
}
function levelName(v) {
  return league({ level: v }).name;
}

// Campo visto de cima (piso azul com contorno verde, linhas, rede e bola) para a capa
function courtSvg() { return `<svg viewBox="0 0 400 760" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">
  <defs>
    <filter id="hxGrain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3" result="g"/>
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .7 -.3" result="w"/>
      <feComposite in="w" in2="SourceGraphic" operator="in" result="wi"/>
      <feTurbulence type="fractalNoise" baseFrequency=".008 .03" numOctaves="2" seed="8" result="m"/>
      <feColorMatrix in="m" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .5 -.18" result="mo"/>
      <feComposite in="mo" in2="SourceGraphic" operator="in" result="moi"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="moi"/><feMergeNode in="wi"/></feMerge>
    </filter>
    <linearGradient id="hxShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#061226" stop-opacity=".78"/><stop offset=".42" stop-color="#061226" stop-opacity=".2"/>
      <stop offset=".7" stop-color="#061226" stop-opacity=".05"/><stop offset="1" stop-color="#061226" stop-opacity=".7"/>
    </linearGradient>
    <filter id="hxBlur" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="4"/></filter>
  </defs>
  <rect width="400" height="760" fill="#2B6A46" filter="url(#hxGrain)"/>
  <rect x="40" y="40" width="320" height="680" fill="#1F55A6" filter="url(#hxGrain)"/>
  <g fill="#F2F5F0" opacity=".9">
    <rect x="40" y="40" width="320" height="4"/><rect x="40" y="716" width="320" height="4"/>
    <rect x="40" y="40" width="4" height="680"/><rect x="356" y="40" width="4" height="680"/>
    <rect x="80" y="40" width="3" height="680"/><rect x="317" y="40" width="3" height="680"/>
    <rect x="80" y="210" width="240" height="3"/><rect x="80" y="547" width="240" height="3"/>
    <rect x="198.5" y="210" width="3" height="340"/>
    <rect x="198.5" y="40" width="3" height="10"/><rect x="198.5" y="710" width="3" height="10"/>
  </g>
  <rect x="26" y="384" width="348" height="9" fill="#04101F" opacity=".35" filter="url(#hxBlur)"/>
  <rect x="26" y="377" width="348" height="5" fill="#E9EDF2"/>
  <rect x="26" y="382" width="348" height="2" fill="#0B1B33" opacity=".5"/>
  <ellipse cx="262" cy="512" rx="13" ry="4" fill="#020A16" opacity=".55" filter="url(#hxBlur)"/>
  <use href="#tnBall" x="246" y="486" width="24" height="24"/>
  <rect width="400" height="760" fill="url(#hxShade)"/>
</svg>`; }

function landingHero(soon) {
  const court = h('div', { class: 'hx-court' });
  court.innerHTML = courtSvg(); // decorativo e estático
  const go = (m) => () => openSheet(m);
  return h('div', { class: 'hx' },
    court,
    h('nav', { class: 'hx-nav', 'aria-label': 'TENNOVA CHALLENGE' },
      h('span', { class: 'hx-brand' }, h('b', {}, 'TENNOVA'), h('small', {}, 'CHALLENGE')),
      soon ? h('span', { class: 'hx-pill' }, 'Em breve')
        : h('button', { class: 'hx-pill', type: 'button', onclick: go('entrar') }, 'Entrar')),
    h('div', { class: 'hx-body' },
      h('p', { class: 'hx-kicker' }, h('span', { class: 'live-dot hx-dot' }), soon ? 'Época 2027 · arranca a 1 de janeiro' : `${CONFIG.CLUB_NAME} · Época 2027`),
      h('h1', { class: 'hx-title' }, h('span', {}, 'Joga.'), h('span', {}, 'Sobe.'), h('span', { class: 'lime' }, 'Ganha.')),
      h('div', { class: 'hx-rule', 'aria-hidden': 'true' }),
      h('p', { class: 'hx-sub' }, `A competição interna do ${CONFIG.CLUB_NAME}. Desafia atletas do teu nível, sobe na escada e ganha prémios.`),
      soon ? h('p', { class: 'hx-soon' }, 'O site abre em breve. Fala com o teu treinador para estares entre os primeiros.')
        : h('div', { class: 'hx-ctas' },
          h('button', { class: 'hx-cta', type: 'button', onclick: go('registar') }, 'Entrar no Challenge', h('span', { class: 'hx-arrow', 'aria-hidden': 'true' }, '→')),
          h('button', { class: 'hx-ghost', type: 'button', onclick: go('entrar') }, 'Já tenho conta'))),
    h(soon ? 'div' : 'button', { class: 'hx-float', type: soon ? null : 'button', onclick: soon ? null : go('registar') },
      h('b', {}, 'Encontra o teu adversário'),
      h('span', {}, 'Atletas do teu nível, de todas as turmas.'),
      soon ? null : h('small', {}, 'Ver jogadores →')),
    h('div', { class: 'hx-stats' },
      [['4', 'Campos'], ['3', 'Turmas'], ['4', 'Categorias'], ['2027', 'Época']].map(([n, l]) =>
        h('div', {}, h('b', {}, n), h('span', {}, l)))));
}

function viewAuth(mode) {
  const features = [
    ['ladder', 'Torneio escada', 'Desafia quem está até 3 lugares acima e fica com o lugar.'],
    ['users', 'Head to Head', 'Vê os confrontos e a probabilidade antes de desafiar.'],
    ['trophy', 'Torneios', 'Quadros, eliminatórias e finais no clube.'],
    ['pulse', 'Open to Play', 'Diz quando estás livre e os atletas do teu nível ficam a saber.'],
  ];
  if (mode) setTimeout(() => openSheet(mode), 0);
  return h('div', { class: 'landing' },
    landingHero(false),
    h('section', { class: 'land-features' }, features.map(([ic, t, d]) =>
      h('div', { class: 'land-feature' }, h('span', { class: 'tile-ico' }, icon(ic, 20)),
        h('div', {}, h('b', {}, t), h('p', {}, d))))),
    h('section', { class: 'hx-prizes', 'aria-label': 'Prémios' },
      h('h2', {}, 'Prémios da época'),
      h('div', { class: 'hx-prize-row' },
        [['medal', '1.º', 'Aula particular', 'Jogador do ano'], ['ball', '', 'Pack de bolas', 'Sorteio mensal'], ['trophy', '', 'Troféu TENNOVA', '1.º a 31/12/2027']].map(([k, lb, t, d]) =>
          h('div', { class: 'hx-prize' }, art(k, 52, lb), h('b', {}, t), h('span', {}, d))))),
    h('p', { class: 'land-foot' }, h('a', { href: 'regulamento.html' }, 'Regulamento'), ' · ', h('a', { href: 'privacidade.html' }, 'Política de privacidade')));
}

function viewNewPassword() {
  const pass = h('input', { class: 'input', type: 'password', minlength: 6, required: true, autocomplete: 'new-password' });
  const msg = h('p', { class: 'error', role: 'alert' });
  return h('div', { class: 'auth' }, brandHero('Escolhe uma palavra-passe nova.'),
    h('form', {
      class: 'form',
      onsubmit: async (ev) => {
        ev.preventDefault();
        const { error } = await sb.auth.updateUser({ password: pass.value });
        if (error) { msg.textContent = friendlyError(error); return; }
        state.recovery = false;
        history.replaceState(null, '', location.pathname + '#/inicio');
        toast('Palavra-passe alterada.');
        boot();
      },
    }, h('label', { class: 'field' }, h('span', {}, 'Nova palavra-passe'), pass), msg,
    h('button', { class: 'btn primary big', type: 'submit' }, 'Guardar')));
}

// ---------------------------------------------------------------------
// Cartão de jogo (usado em vários ecrãs)
// ---------------------------------------------------------------------

/** Bloco que abre um campo de texto e uma confirmação (cancelar, denunciar). */
function inlineForm(openLabel, openCls, placeholder, submitLabel, minLen, fn, okMsg) {
  const box = h('div', { class: 'stack inline-form', style: 'flex:1 1 140px;min-width:0' });
  const opener = h('button', {
    class: 'btn ' + openCls, type: 'button',
    onclick: () => {
      const input = h('input', { class: 'input', maxlength: 200, placeholder, 'aria-label': placeholder });
      const msg = h('p', { class: 'error', role: 'alert', style: 'margin:0' });
      const go = h('button', {
        class: 'btn primary sm', type: 'button',
        onclick: async () => {
          if (input.value.trim().length < minLen) { msg.textContent = 'Escreve o motivo.'; return; }
          go.disabled = true;
          try { await fn(input.value.trim()); toast(okMsg); render(); }
          catch (e) { msg.textContent = friendlyError(e); go.disabled = false; }
        },
      }, submitLabel);
      box.replaceChildren(input, msg, h('div', { class: 'actions' },
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => box.replaceChildren(opener) }, 'Voltar'), go));
      input.focus();
    },
  }, openLabel);
  box.append(opener);
  return box;
}

async function shareResult(m) {
  const me = state.me.id;
  const o = prof(m.challenger === me ? m.opponent : m.challenger);
  const won = m.winner === me;
  const text = `${won ? 'Ganhei' : 'Joguei'} ${m.score} ${won ? 'a' : 'contra'} ${o.name} no TENNOVA CHALLENGE 🎾`;
  try {
    if (navigator.share) await navigator.share({ title: 'TENNOVA CHALLENGE', text, url: location.origin + location.pathname });
    else { await navigator.clipboard.writeText(`${text} ${location.origin}${location.pathname}`); toast('Texto copiado. Cola-o no WhatsApp ou Instagram.'); }
  } catch { /* partilha cancelada */ }
}

/** Cancelar com motivo; "lesão" não conta como desistência. */
function cancelBlock(m) {
  const box = h('div', { class: 'stack inline-form', style: 'flex:1 1 140px;min-width:0' });
  const opener = h('button', {
    class: 'btn danger sm', type: 'button',
    onclick: () => {
      const reason = h('input', { class: 'input', maxlength: 200, placeholder: 'Motivo (ex.: chuva, trabalho)', 'aria-label': 'Motivo do cancelamento' });
      const injury = h('input', { type: 'checkbox', style: 'width:20px;height:20px;margin:0' });
      const msg = h('p', { class: 'error', role: 'alert', style: 'margin:0' });
      const go = h('button', {
        class: 'btn danger sm', type: 'button',
        onclick: async () => {
          go.disabled = true;
          try {
            await rpc('cancel_match', { p_match: m.id, p_reason: reason.value.trim() || null, p_injury: injury.checked });
            toast(injury.checked ? 'Jogo cancelado por lesão. Rápidas melhoras!' : 'Jogo cancelado.');
            render();
          } catch (e) { msg.textContent = friendlyError(e); go.disabled = false; }
        },
      }, 'Cancelar jogo');
      box.replaceChildren(
        h('label', { class: 'row small', style: 'gap:10px' }, injury, 'É por lesão (não conta como desistência)'),
        reason, msg,
        h('div', { class: 'actions' }, h('button', { class: 'btn ghost sm', type: 'button', onclick: () => box.replaceChildren(opener) }, 'Voltar'), go));
    },
  }, 'Cancelar');
  box.append(opener);
  return box;
}

/** Adiar: nova data/hora e campo. */
function rescheduleBlock(m) {
  const box = h('div', { class: 'stack inline-form', style: 'flex:1 1 140px;min-width:0' });
  const opener = h('button', {
    class: 'btn ghost sm', type: 'button',
    onclick: () => {
      const when = h('input', { class: 'input', type: 'datetime-local', min: new Date().toISOString().slice(0, 16), 'aria-label': 'Nova data e hora' });
      const place = h('select', { class: 'input', 'aria-label': 'Campo' }, CONFIG.CAMPOS.map((c) => h('option', { value: c, selected: c === m.place }, c)));
      const msg = h('p', { class: 'error', role: 'alert', style: 'margin:0' });
      const go = h('button', {
        class: 'btn primary sm', type: 'button',
        onclick: async () => {
          if (!when.value) { msg.textContent = 'Escolhe a nova data e hora.'; return; }
          go.disabled = true;
          try {
            await rpc('reschedule_match', { p_match: m.id, p_when: new Date(when.value).toISOString(), p_place: place.value });
            toast('Jogo adiado. O outro atleta foi avisado.');
            render();
          } catch (e) { msg.textContent = friendlyError(e); go.disabled = false; }
        },
      }, 'Guardar nova data');
      box.replaceChildren(when, place, msg,
        h('div', { class: 'actions' }, h('button', { class: 'btn ghost sm', type: 'button', onclick: () => box.replaceChildren(opener) }, 'Voltar'), go));
    },
  }, 'Adiar');
  box.append(opener);
  return box;
}

function matchCard(m) {
  const me = state.me.id;
  const iChallenged = m.challenger === me;
  const o = prof(iChallenged ? m.opponent : m.challenger);
  let status, chipCls = '';
  const actions = [];
  let extraLine = null;

  const cancelForm = () => cancelBlock(m);

  if (m.status === 'pending') {
    if (iChallenged) {
      status = 'À espera de resposta'; chipCls = 'warn';
      actions.push(h('a', { class: 'btn ghost sm', href: '#/jogo/' + m.id }, 'Chat'), rescheduleBlock(m), cancelForm());
    } else {
      status = 'Novo desafio'; chipCls = 'accent';
      actions.push(
        actionBtn('Recusar', 'ghost', () => rpc('respond_challenge', { p_match: m.id, p_accept: false }), 'Desafio recusado.'),
        actionBtn('Aceitar', 'primary', () => rpc('respond_challenge', { p_match: m.id, p_accept: true }), 'Jogo marcado!'));
    }
  } else if (m.status === 'accepted' && !m.score) {
    status = 'Marcado'; chipCls = 'accent';
    actions.push(h('a', { class: 'btn primary sm', href: '#/resultado/' + m.id }, 'Registar resultado'),
      h('a', { class: 'btn ghost sm', href: '#/jogo/' + m.id }, 'Chat'),
      rescheduleBlock(m),
      m.tournament_id ? null : cancelForm());
    if (m.tournament_id) extraLine = h('div', { class: 'tiny muted' }, 'Lesão ou impedimento? Adia o jogo ou fala com o treinador: ele pode dar o jogo por W.O.');
  } else if (m.status === 'accepted' && m.score) {
    if (m.reported_by === me) { status = 'À espera de confirmação'; chipCls = 'warn'; }
    else {
      status = 'Confirma o resultado'; chipCls = 'accent';
      actions.push(
        actionBtn('Não concordo', 'ghost', () => rpc('confirm_result', { p_match: m.id, p_agree: false }), 'Resultado contestado.'),
        actionBtn('Confirmar', 'primary', () => rpc('confirm_result', { p_match: m.id, p_agree: true }), 'Resultado confirmado!'));
    }
  } else if (m.status === 'played') {
    const won = m.winner === me;
    status = won ? 'Vitória' : 'Derrota'; chipCls = won ? 'accent' : 'loss';
    actions.push(
      won || m.tournament_id ? null : h('a', { class: 'btn primary sm', href: `#/desafiar/${o.id}/revanche` }, 'Pedir desforra'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: () => shareResult(m) }, 'Partilhar'),
      inlineForm('Denunciar resultado', 'danger sm', 'O que está errado neste resultado?', 'Enviar ao treinador', 5,
        (reason) => rpc('report_match', { p_match: m.id, p_reason: reason }), 'Denúncia enviada ao treinador.'));
    if (m.ladder_to) {
      extraLine = h('div', { class: 'tiny up' },
        m.challenger === me ? `Subiste do ${m.ladder_from}º para o ${m.ladder_to}º lugar da escada` : `${o.name} ficou com o teu lugar na escada`);
    }
  } else if (m.status === 'annulled') {
    status = 'Anulado'; chipCls = 'loss';
    extraLine = h('div', { class: 'tiny muted' }, 'Resultado anulado pelo treinador. Nível e pontos repostos.');
  } else if (m.status === 'declined' && m.forfeit) {
    const iWon = m.challenger === me;
    status = iWon ? 'Lugar ganho' : 'Lugar perdido'; chipCls = iWon ? 'accent' : 'loss';
    extraLine = h('div', { class: 'tiny ' + (iWon ? 'up' : 'down') },
      iWon ? `${o.name} não respondeu em 5 dias: ficaste com o ${m.ladder_to || ''}º lugar da escada.` : 'Não respondeste ao desafio da escada em 5 dias e perdeste o lugar.');
  } else if (m.status === 'declined') {
    status = 'Recusado';
  } else if (m.walkover) {
    const iWon = m.winner === me;
    status = iWon ? 'Vitória (W.O.)' : 'W.O.'; chipCls = iWon ? 'accent' : 'loss';
    extraLine = h('div', { class: 'tiny muted' }, iWon ? 'Passaste à ronda seguinte por falta de comparência do adversário.' : 'O treinador deu este jogo do torneio por W.O.');
  } else if (m.injury) {
    status = 'Cancelado (lesão)';
    const hurtMe = m.cancelled_by === me;
    extraLine = h('div', { class: 'tiny muted' }, hurtMe ? 'Cancelaste por lesão. Não conta como desistência. Rápidas melhoras!' : `${o.name} lesionou-se. O jogo ficou sem efeito.`);
    if (!hurtMe) actions.push(h('a', { class: 'btn primary sm', href: '#/encontrar' }, 'Desafiar outra pessoa'), h('a', { class: 'btn ghost sm', href: '#/comunidade' }, 'Open to Play'));
  } else {
    status = 'Cancelado';
    const by = m.cancelled_by ? (m.cancelled_by === me ? 'ti' : prof(m.cancelled_by).name) : null;
    extraLine = h('div', { class: 'tiny muted' },
      by ? `Cancelado por ${by}` : 'Cancelado', m.cancelled_at ? ` · ${fmtDate(m.cancelled_at)}` : '',
      m.cancel_reason ? ` · “${m.cancel_reason}”` : '');
  }

  const delta = m.status === 'played' ? (iChallenged ? m.delta_challenger : m.delta_opponent) : null;
  if (m.status === 'pending' && m.ladder && m.respond_by) {
    const left = new Date(m.respond_by) - Date.now();
    const when = left > 86400000 ? `${Math.ceil(left / 86400000)} dias` : `${Math.max(1, Math.ceil(left / 3600000))} h`;
    extraLine = h('div', { class: 'tiny', style: 'color:var(--gold)' },
      iChallenged ? `${o.name.split(' ')[0]} tem ${when} para responder. Se não responder, ficas com o lugar.`
        : `Tens ${when} para responder. Se não responderes, perdes o lugar. Recusar não tem penalização.`);
  }
  return h('article', { class: 'card stack' },
    h('div', { class: 'row' },
      avatar(o, 44),
      h('div', { class: 'grow' },
        h('a', { href: '#/perfil/' + o.id, class: 'strong', style: 'color:var(--text)' }, o.name),
        h('div', { class: 'tiny muted' }, `${fmtDate(m.scheduled_at)}${m.place ? ' · ' + m.place : ''}`)),
      h('div', { class: 'stack', style: 'align-items:flex-end;gap:4px' },
        h('span', { class: 'chip ' + chipCls }, status),
        m.ladder ? h('span', { class: 'chip', style: 'background:#2B3A5A;color:#C9DDE9' }, 'Escada') : null,
        m.tournament_id ? h('span', { class: 'chip warn' }, 'Torneio') : null)),
    m.message ? h('p', { class: 'small muted', style: 'margin:0' }, '“', m.message, '”') : null,
    m.score ? h('div', { class: 'row small', style: 'background:var(--surface-2);border-radius:12px;padding:8px 12px' },
      h('span', { class: 'grow' }, `${prof(m.challenger).name} vs ${prof(m.opponent).name}`),
      h('b', {}, m.score)) : null,
    delta != null ? h('div', { class: 'tiny ' + (delta >= 0 ? 'up' : 'down') }, `Nível ${fmtDelta(delta)}`) : null,
    extraLine,
    actions.length ? h('div', { class: 'actions' }, actions) : null);
}

// ---------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------

async function viewHome() {
  await housekeeping();
  const [matches] = await Promise.all([loadMyMatches(), loadProfiles()]);
  const me = state.me;
  if (me.is_player === false) return observerHome();
  const lvl = Number(me.level);
  const next = Math.min(7, Math.floor(lvl) + 1);
  const pct = lvl >= 7 ? 100 : Math.round((lvl - Math.floor(lvl)) * 100);

  const needMe = matches.filter((m) =>
    (m.status === 'pending' && m.opponent === me.id) ||
    (m.status === 'accepted' && m.score && m.reported_by !== me.id));
  const upcoming = matches.filter((m) => m.status === 'accepted' && !m.score)
    .sort((a, b) => new Date(a.scheduled_at || 8.64e15) - new Date(b.scheduled_at || 8.64e15));

  const others = players().filter((p) => p.id !== me.id)
    .sort((a, b) => Math.abs(a.level - lvl) - Math.abs(b.level - lvl)).slice(0, 6);
  const above = ladderTargets(matches);

  return h('div', { class: 'stack', style: 'gap:18px' },
    h('h1', { class: 'hello' }, `Olá, ${me.name.split(' ')[0]}`, h('span', { class: 'hello-bang' }, '!')),
    me.is_admin ? h('a', { href: '#/admin', class: 'card row', style: 'color:var(--text);border-color:#3A4A6A' },
      icon('shield', 22),
      h('div', { class: 'grow' }, h('div', { class: 'strong' }, 'Área do treinador'),
        h('div', { class: 'tiny muted' }, me.is_player === false ? 'Estás em modo "só observo".' : 'Contas, denúncias, jogos, torneios e sorteios.')),
      h('span', { class: 'small' }, 'Abrir')) : null,
    h('section', { class: 'hero', 'aria-label': 'O teu nível' },
      h('div', { class: 'row', style: 'align-items:flex-start' },
        h('div', { class: 'grow' }, h('div', { class: 'label' }, 'O teu nível'), h('div', { class: 'big', 'data-count': lvl, 'data-dec': 1 }, fmtLevel(lvl))),
        h('div', { class: 'stack', style: 'align-items:flex-end;gap:6px' },
          h('span', { class: 'chip', style: 'background:var(--accent-ink);color:var(--accent)' }, `${me.points} pts · #${rankOf(me.id)}`),
          me.ladder_pos ? h('span', { class: 'chip', style: 'background:var(--accent-ink);color:var(--accent)' }, `Escada: ${me.ladder_pos}º`) : null,
          h('span', { class: 'chip', style: 'background:var(--accent-ink);color:var(--accent)' }, league(me).name))),
      h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` })),
      h('div', { class: 'small strong' }, provisional(me)
        ? `Nível provisório: faltam ${5 - me.wins - me.losses} jogos para ficar certo`
        : lvl >= 7 ? 'Nível máximo!' : `A caminho do nível ${next},0 · ${me.wins}V ${me.losses}D`)),

    h('a', { href: '#/comunidade', class: 'card row', style: 'color:var(--text);border-color:#3F5A22' },
      h('span', { class: 'live-dot', style: 'width:12px;height:12px;border-radius:6px;background:var(--accent);flex-shrink:0' }),
      h('div', { class: 'grow' }, h('div', { class: 'strong' }, 'Open to Play'),
        h('div', { class: 'tiny muted' }, 'Diz quando estás livre e os jogadores do teu nível são avisados.')),
      h('span', { class: 'btn primary sm' }, 'Estou disponível')),

    needMe.length ? h('section', { class: 'stack' },
      h('h2', {}, 'Precisa da tua resposta'), needMe.map(matchCard)) : null,

    missionsBlock(missions(matches), true),
    await rivalryCard(),

    above.length ? h('section', { class: 'card stack', style: 'border-color:#3A4A6A' },
      h('div', { class: 'sec-head' }, h('h2', {}, 'Sobe na escada'), h('a', { href: '#/ranking', class: 'small' }, 'Ver escada')),
      h('p', { class: 'small muted', style: 'margin:0' }, 'Ganha a alguém acima de ti e ficas com o lugar dele.'),
      above.map((p) => h('div', { class: 'row' },
        h('span', { class: 'pos' }, p.ladder_pos), avatar(p, 34),
        h('span', { class: 'grow strong small' }, p.name),
        h('a', { href: `#/desafiar/${p.id}/ladder`, class: 'btn primary sm' }, 'Desafiar')))) : null,

    h('section', { class: 'stack' },
      h('div', { class: 'sec-head' }, h('h2', {}, 'Próximos jogos'), h('a', { href: '#/jogos', class: 'small' }, 'Ver todos')),
      upcoming.length ? upcoming.slice(0, 3).map(matchCard)
        : h('p', { class: 'empty' }, 'Não tens jogos marcados. Desafia alguém!')),

    h('section', { class: 'stack' },
      h('div', { class: 'sec-head' }, h('h2', {}, 'Adversários ao teu nível'), h('a', { href: '#/encontrar', class: 'small' }, 'Ver todos')),
      others.length ? h('div', { class: 'hscroll' }, others.map((p) =>
        h('article', { class: 'card sugg' },
          h('div', { class: 'court' }, avatar(p, 36)),
          h('div', {},
            h('a', { href: '#/perfil/' + p.id, class: 'strong ellipsis', style: 'display:block;color:var(--text)' }, p.name),
            h('div', { class: 'tiny muted ellipsis' }, `Nível ${fmtLevel(p.level)} · ${p.turma}`)),
          h('a', { href: '#/desafiar/' + p.id, class: 'btn primary sm' }, 'Desafiar'))))
        : h('p', { class: 'empty' }, 'Ainda não há outros atletas aprovados. Partilha o link com o clube!')));
}

/** Atletas até 3 lugares acima de mim na escada. */
// Na escada não se repete o mesmo adversário em 14 dias, para variar os jogos.
const LADDER_REPEAT_DAYS = 14;
function recentLadderOpponents(matches = []) {
  const me = state.me.id, since = Date.now() - LADDER_REPEAT_DAYS * 864e5;
  return new Set(matches.filter((m) => m.ladder && ['pending', 'accepted', 'played'].includes(m.status)
    && new Date(m.played_at || m.created_at).getTime() > since)
    .map((m) => (m.challenger === me ? m.opponent : m.challenger)));
}
function ladderTargets(matches = []) {
  const mine = state.me.ladder_pos;
  if (!mine) return [];
  const recent = recentLadderOpponents(matches);
  return players().filter((p) => p.ladder_pos && p.ladder_pos < mine && mine - p.ladder_pos <= 3 && !recent.has(p.id))
    .sort((a, b) => a.ladder_pos - b.ladder_pos);
}
// Turmas: um atleta pode treinar em várias, guardadas como "A, B".
const turmaList = (t) => String(t || '').split(', ').map((x) => x.trim()).filter(Boolean);
const NO_TURMA = ['Outra / sem turma', 'Sem turma'];
function sameTurma(a, b) {
  const tb = turmaList(b);
  return turmaList(a).some((t) => !NO_TURMA.includes(t) && tb.includes(t));
}
function turmaPicker(selected) {
  const chosen = new Set(turmaList(selected));
  const list = [...CONFIG.TURMAS, ...[...chosen].filter((t) => !CONFIG.TURMAS.includes(t))];
  const boxes = list.map((t) => h('input', { type: 'checkbox', name: 'turma', value: t, checked: chosen.has(t) }));
  const other = CONFIG.TURMAS[CONFIG.TURMAS.length - 1];
  boxes.forEach((b) => b.addEventListener('change', () => {
    if (!b.checked) return;
    if (b.value === other) boxes.forEach((x) => { if (x !== b) x.checked = false; });
    else boxes.forEach((x) => { if (x.value === other) x.checked = false; });
  }));
  return {
    el: h('div', { class: 'chips' }, boxes.map((b) => h('label', { class: 'pick' }, b, h('span', {}, b.value)))),
    value: () => boxes.filter((b) => b.checked).map((b) => b.value).join(', '),
  };
}

// ---------------------------------------------------------------------
// Encontrar adversários
// ---------------------------------------------------------------------

async function viewFind() {
  const [matches] = await Promise.all([loadMyMatches(), loadProfiles(), loadFavorites()]);
  const me = state.me;
  const f = state.tabs.find || (state.tabs.find = { text: '', range: '0.5', turma: '', fresh: false });
  const faced = new Set(matches.filter((m) => m.status === 'played').map((m) => (m.challenger === me.id ? m.opponent : m.challenger)));

  const list = h('ul', { class: 'list' });
  const count = h('p', { class: 'small muted', style: 'margin:0' });
  const draw = () => {
    const text = f.text.trim().toLowerCase();
    const res = players()
      .filter((p) => p.id !== me.id)
      .filter((p) => !text || p.name.toLowerCase().includes(text))
      .filter((p) => f.range === 'all' || Math.abs(p.level - me.level) <= Number(f.range) + 1e-9)
      .filter((p) => !f.turma || turmaList(p.turma).includes(f.turma))
      .filter((p) => !f.fresh || !faced.has(p.id))
      .filter((p) => !f.favs || state.favs.has(p.id))
      .sort((a, b) => Math.abs(a.level - me.level) - Math.abs(b.level - me.level));
    count.textContent = `${res.length} atleta${res.length === 1 ? '' : 's'}`;
    list.replaceChildren(...(res.length ? res.map((p) => {
      const fit = Math.round(100 - Math.min(100, Math.abs(p.level - me.level) * 40));
      const isNew = Date.now() - new Date(p.created_at).getTime() < 14 * 86400000;
      return h('li', { class: 'card player' },
        avatar(p, 46),
        h('div', { class: 'grow' },
          h('div', { class: 'row', style: 'gap:6px' },
            state.favs.has(p.id) ? h('span', { style: 'color:var(--gold)', 'aria-label': 'Favorito' }, '★') : null,
            h('a', { href: '#/perfil/' + p.id, class: 'strong', style: 'color:var(--text)' }, p.name),
            isNew ? h('span', { class: 'chip warn', style: 'height:20px;font-size:10px' }, 'NOVO') : null,
            !faced.has(p.id) ? h('span', { class: 'tiny up' }, '+20 pts') : null),
          h('div', { class: 'tiny muted' }, `Nível ${fmtLevel(p.level)}${provisional(p) ? ' (provisório)' : ''} · ${league(p).name} · ${p.turma} · ${p.wins}V ${p.losses}D`),
          h('div', { class: 'tiny', style: 'margin-top:2px' },
            p.visibility === 'private' ? 'Perfil privado' : p.availability ? `Livre: ${p.availability}` : 'Disponibilidade não indicada')),
        h('div', { class: 'stack', style: 'align-items:flex-end;gap:6px' },
          h('span', { class: 'chip accent' }, `${fit}%`),
          h('a', { href: '#/desafiar/' + p.id, class: 'small strong' }, 'Desafiar')));
    }) : [h('li', { class: 'empty' }, 'Ninguém com estes filtros. Alarga o intervalo de nível.')]));
  };

  const search = h('input', { class: 'input', type: 'search', placeholder: 'Procurar pelo nome', value: f.text, 'aria-label': 'Procurar atleta pelo nome',
    oninput: (e) => { f.text = e.target.value; draw(); } });
  const range = h('select', { class: 'input', 'aria-label': 'Diferença de nível',
    onchange: (e) => { f.range = e.target.value; draw(); } },
  [['0.25', 'Nível ± 0.25'], ['0.5', 'Nível ± 0.5'], ['1', 'Nível ± 1'], ['all', 'Todos os níveis']]
    .map(([v, l]) => h('option', { value: v, selected: f.range === v }, l)));
  const turma = h('select', { class: 'input', 'aria-label': 'Turma',
    onchange: (e) => { f.turma = e.target.value; draw(); } },
  h('option', { value: '' }, 'Todas as turmas'),
  CONFIG.TURMAS.map((t) => h('option', { value: t, selected: f.turma === t }, t)));
  const fresh = h('input', { type: 'checkbox', checked: f.fresh, style: 'width:20px;height:20px;margin:0',
    onchange: (e) => { f.fresh = e.target.checked; draw(); } });
  draw();

  return h('div', { class: 'stack', style: 'gap:14px' },
    h('h1', {}, 'Encontrar adversário'),
    h('p', { class: 'small muted', style: 'margin:0' }, `O teu nível: ${fmtLevel(me.level)}. A percentagem mostra quão equilibrado seria o jogo.`),
    search,
    h('div', { class: 'duo', style: 'gap:8px' }, range, turma),
    h('label', { class: 'row small', style: 'gap:10px' }, fresh, 'Só jogadores com quem nunca joguei'),
    h('label', { class: 'row small', style: 'gap:10px' },
      h('input', { type: 'checkbox', checked: !!f.favs, style: 'width:20px;height:20px;margin:0', onchange: (e) => { f.favs = e.target.checked; draw(); } }),
      '★ Só os meus favoritos'),
    count, list);
}

// ---------------------------------------------------------------------
// Desafiar
// ---------------------------------------------------------------------

async function viewChallenge(id, mode) {
  const [myMatches] = await Promise.all([loadMyMatches(), loadProfiles()]);
  const me = state.me;
  const o = state.profiles.get(id);
  if (!o || o.id === me.id) return h('p', { class: 'empty' }, 'Atleta não encontrado.');
  if (!canPlay(o)) return h('p', { class: 'empty' }, `${o.name} ainda não pode receber desafios.`);
  const ea = expected(me.level, o.level);
  const pct = Math.round(ea * 100);
  const ladderOk = ladderTargets(myMatches).some((p) => p.id === o.id);
  const ladderRecent = recentLadderOpponents(myMatches).has(o.id);

  const when = h('input', { class: 'input', type: 'datetime-local', required: true, min: new Date().toISOString().slice(0, 16) });
  const place = h('select', { class: 'input' }, CONFIG.CAMPOS.map((c) => h('option', { value: c }, c)));
  const message = h('textarea', { class: 'input', maxlength: 280, placeholder: 'Ex.: Que tal um jogo de 3 sets?',
    value: mode === 'revanche' ? 'Desforra! Desta vez ganho eu 😄' : '' });
  const ladder = h('input', { type: 'checkbox', checked: ladderOk && mode === 'ladder', disabled: !ladderOk, style: 'width:20px;height:20px;margin:2px 0 0;flex-shrink:0' });
  const msg = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn primary big', type: 'submit' }, 'Enviar desafio');

  return h('div', { class: 'stack', style: 'gap:16px' },
    h('div', { class: 'court-hero' },
      h('a', { href: '#/encontrar', class: 'icon-btn', 'aria-label': 'Voltar', style: 'position:absolute;top:14px;left:14px;background:rgba(15,20,17,.6);border:0' }, icon('back')),
      h('h1', {}, mode === 'revanche' ? 'Pedir desforra' : 'Novo desafio')),
    h('section', { class: 'card stack', 'aria-label': 'Comparação' },
      h('div', { class: 'vs' },
        h('div', { class: 'who' }, avatar(me, 56), h('span', { class: 'small strong' }, `Tu · ${fmtLevel(me.level)}`)),
        h('b', { class: 'muted', style: 'font-family:var(--display)' }, 'VS'),
        h('div', { class: 'who' }, avatar(o, 56), h('span', { class: 'small strong' }, `${o.name.split(' ')[0]} · ${fmtLevel(o.level)}`))),
      h('div', { class: 'split', role: 'img', 'aria-label': `Probabilidade de vitória: ${pct}% contra ${100 - pct}%` },
        h('i', { style: `width:${pct}%;background:var(--accent)` }), h('i', { style: 'flex:1;background:var(--track)' })),
      h('div', { class: 'small' }, `${Math.abs(pct - 50) <= 10 ? 'Jogo equilibrado' : pct > 50 ? 'És favorito' : 'Desafio difícil'} · ${pct}% vs ${100 - pct}%`),
      h('div', { class: 'duo' },
        h('div', {}, h('div', { class: 'tiny muted' }, 'Se ganhares'), h('b', { class: 'lvl up' }, fmtDelta(K * (1 - ea)))),
        h('div', {}, h('div', { class: 'tiny muted' }, 'Se perderes'), h('b', { class: 'lvl down' }, fmtDelta(-K * ea))))),
    league(o) !== league(me) ? h('div', { class: 'card small', style: 'border-color:#3F5A22' },
      h('b', { class: 'up' }, 'Jogo entre divisões: +30 pontos para os dois'),
      CONFIG.LEAGUES.indexOf(league(me)) > CONFIG.LEAGUES.indexOf(league(o)) ? ' e +20 extra se ganhares (surpresa)!' : '.') : null,
    h2hBlock(myMatches, o),
    h('p', { class: 'small', style: 'margin:0' }, h('span', { class: 'muted' }, 'Disponibilidade de ', o.name.split(' ')[0], ': '),
      o.visibility === 'private' ? 'perfil privado' : o.availability || 'não indicada'),
    h('form', {
      class: 'form',
      onsubmit: async (ev) => {
        ev.preventDefault();
        msg.textContent = '';
        submit.disabled = true;
        try {
          await rpc('create_challenge', {
            p_opponent: o.id, p_when: new Date(when.value).toISOString(),
            p_place: place.value, p_message: message.value.trim(), p_ladder: ladder.checked,
          });
          toast(`Desafio enviado a ${o.name.split(' ')[0]}!`);
          location.hash = '#/jogos';
        } catch (e) { msg.textContent = friendlyError(e); submit.disabled = false; }
      },
    },
    h('label', { class: 'field' }, h('span', {}, 'Dia e hora'), when),
    h('label', { class: 'field' }, h('span', {}, 'Campo'), place),
    h('label', { class: 'field' }, h('span', {}, 'Mensagem (opcional)'), message),
    h('label', { class: 'row small card', style: 'align-items:flex-start;gap:10px' }, ladder,
      h('span', {}, h('b', {}, 'Desafio da escada. '),
        ladderOk ? `Se ganhares, ficas com o ${o.ladder_pos}º lugar de ${o.name.split(' ')[0]}. ${o.name.split(' ')[0]} tem 5 dias para responder; se não responder, o lugar é teu.`
          : ladderRecent ? `Já jogaste com ${o.name.split(' ')[0]} na escada nas últimas 2 semanas. Desafia outra pessoa: assim conheces mais jogadores!`
          : 'Só podes desafiar na escada quem está até 3 lugares acima de ti.')),
    msg, submit));
}

// ---------------------------------------------------------------------
// Jogos (pendentes, marcados, histórico de marcações)
// ---------------------------------------------------------------------

async function viewGames() {
  const [matches] = await Promise.all([loadMyMatches(), loadProfiles()]);
  const tab = state.tabs.games || 'acao';
  const me = state.me.id;
  const groups = {
    acao: matches.filter((m) => m.status === 'pending' || (m.status === 'accepted' && m.score)),
    marcados: matches.filter((m) => m.status === 'accepted' && !m.score)
      .sort((a, b) => new Date(a.scheduled_at || 8.64e15) - new Date(b.scheduled_at || 8.64e15)),
    historico: matches.filter((m) => ['played', 'declined', 'cancelled', 'annulled'].includes(m.status))
      .sort((a, b) => new Date(b.played_at || b.cancelled_at || b.created_at) - new Date(a.played_at || a.cancelled_at || a.created_at)),
  };
  groups.calendario = [];
  const label = { acao: 'Pendentes', marcados: 'Marcados', calendario: 'Agenda', historico: 'Histórico' };
  const waiting = groups.acao.filter((m) => (m.status === 'pending' && m.opponent === me) || (m.score && m.reported_by !== me)).length;
  const cancelledByMe = matches.filter((m) => m.status === 'cancelled' && m.cancelled_by === me).length;
  const items = groups[tab];
  return h('div', { class: 'stack', style: 'gap:14px' },
    h('h1', {}, 'Os meus jogos'),
    h('div', { class: 'tabs', role: 'tablist' }, Object.keys(groups).map((k) =>
      h('button', { class: tab === k ? 'on' : '', role: 'tab', 'aria-selected': tab === k,
        onclick: () => { state.tabs.games = k; render(); } },
      label[k], k === 'acao' && waiting ? ` (${waiting})` : ''))),
    tab === 'historico' && cancelledByMe ? h('p', { class: 'tiny muted', style: 'margin:0' },
      `Cancelaste ${cancelledByMe} jogo${cancelledByMe === 1 ? '' : 's'}. O treinador vê os cancelamentos de cada atleta.`) : null,
    tab === 'calendario' ? calendarView(matches)
      : items.length ? items.map(matchCard)
        : h('p', { class: 'empty' }, tab === 'historico' ? 'Ainda não tens jogos no histórico.' : 'Nada por aqui.'),
    h('a', { href: '#/encontrar', class: 'btn ghost' }, 'Desafiar alguém'));
}

// ---------------------------------------------------------------------
// Registar resultado
// ---------------------------------------------------------------------

async function viewResult(id) {
  await loadProfiles();
  const m = await q(sb.from('matches').select('*').eq('id', id).maybeSingle());
  const me = state.me.id;
  if (!m || ![m.challenger, m.opponent].includes(me)) return h('p', { class: 'empty' }, 'Jogo não encontrado.');
  if (m.status !== 'accepted' || m.score) {
    return h('div', { class: 'stack' }, backHeader('Resultado', '#/jogos'), matchCard(m));
  }
  const A = prof(m.challenger);
  const B = prof(m.opponent);
  const inputs = [[], []];
  const verdict = h('div', { class: 'row', style: 'background:var(--surface-2);border-radius:14px;padding:10px 12px' });
  const msg = h('p', { class: 'error', role: 'alert' });

  const readSets = () => {
    const sets = [];
    for (let i = 0; i < 3; i++) {
      const a = inputs[0][i].value; const b = inputs[1][i].value;
      if (a === '' && b === '') continue;
      if (a === '' || b === '') return { error: `Completa o set ${i + 1}.` };
      const na = Number(a); const nb = Number(b);
      if (na === nb) return { error: `O set ${i + 1} não pode acabar empatado.` };
      sets.push([na, nb]);
    }
    if (!sets.length) return { error: 'Escreve o resultado de pelo menos um set.' };
    const wa = sets.filter(([a, b]) => a > b).length;
    const wb = sets.length - wa;
    if (wa === wb) return { error: 'Os sets estão empatados: falta o set decisivo.' };
    return { sets, winner: wa > wb ? A : B, wa, wb };
  };
  const update = () => {
    const r = readSets();
    if (r.error) verdict.replaceChildren(h('span', { class: 'small muted' }, 'Escreve os jogos de cada set.'));
    else {
      const iWon = r.winner.id === me;
      const meA = me === A.id;
      const ea = meA ? expected(A.level, B.level) : expected(B.level, A.level);
      const d = K * ((iWon ? 1 : 0) - ea);
      verdict.replaceChildren(
        h('span', { class: 'grow small strong' }, iWon ? `Ganhaste ${Math.max(r.wa, r.wb)}–${Math.min(r.wa, r.wb)}` : `Perdeste ${Math.min(r.wa, r.wb)}–${Math.max(r.wa, r.wb)}`),
        h('span', { class: 'small strong ' + (d >= 0 ? 'up' : 'down') }, `Nível ${fmtDelta(d)}`));
    }
  };
  const rowFor = (p, idx) => [
    h('div', { class: 'row', style: 'gap:8px;min-width:0' }, avatar(p, 34), h('span', { class: 'strong small ellipsis' }, p.id === me ? 'Tu' : p.name)),
    [0, 1, 2].map((s) => {
      const inp = h('input', { type: 'number', min: 0, max: 99, inputmode: 'numeric', 'aria-label': `${p.name}, set ${s + 1}`, oninput: update });
      inputs[idx].push(inp);
      return inp;
    }),
  ];
  const grid = h('div', { class: 'sets' },
    h('span', {}), h('span', { class: 'h' }, 'Set 1'), h('span', { class: 'h' }, 'Set 2'), h('span', { class: 'h' }, 'Set 3'),
    rowFor(A, 0), rowFor(B, 1));
  update();

  const other = me === A.id ? B : A;
  const submit = h('button', { class: 'btn primary big', type: 'submit' }, `Enviar a ${other.name.split(' ')[0]} para confirmar`);
  return h('div', { class: 'stack', style: 'gap:16px' },
    backHeader('Registar resultado', '#/jogos'),
    h('p', { class: 'small muted', style: 'margin:0' }, `${fmtDate(m.scheduled_at)}${m.place ? ' · ' + m.place : ''}${m.ladder ? ' · desafio da escada' : ''}`),
    h('form', {
      class: 'form',
      onsubmit: async (ev) => {
        ev.preventDefault();
        const r = readSets();
        if (r.error) { msg.textContent = r.error; return; }
        submit.disabled = true;
        try {
          await rpc('report_result', { p_match: m.id, p_score: r.sets.map(([a, b]) => `${a}-${b}`).join(' '), p_winner: r.winner.id });
          toast(`Enviado! Falta ${other.name.split(' ')[0]} confirmar.`);
          location.hash = '#/jogos';
        } catch (e) { msg.textContent = friendlyError(e); submit.disabled = false; }
      },
    },
    h('section', { class: 'card stack' }, grid, verdict),
    h('p', { class: 'note', style: 'margin:0' }, 'O nível, os pontos e a escada só mudam quando os dois confirmarem. Se o outro atleta não confirmar em 48 h, o treinador pode validar.'),
    msg, submit));
}

// ---------------------------------------------------------------------
// Notificações
// ---------------------------------------------------------------------

async function viewNotifs() {
  const rows = await q(sb.from('notifications').select('*').eq('user_id', state.me.id)
    .order('created_at', { ascending: false }).limit(60));
  if (rows.some((n) => !n.read)) {
    q(sb.from('notifications').update({ read: true }).eq('user_id', state.me.id).eq('read', false))
      .then(refreshUnread).catch(() => {});
  }
  const target = (n) => (['signup', 'report'].includes(n.kind) && state.me.is_admin ? '#/admin' : n.match_id ? '#/jogos' : null);
  return h('div', { class: 'stack', style: 'gap:8px' },
    backHeader('Notificações'),
    rows.length ? h('div', {}, rows.map((n) => {
      const inner = [h('span', { class: 'dot' + (n.read ? '' : ' on') }),
        h('div', { class: 'grow' }, h('div', { style: 'line-height:1.4' }, n.body), h('div', { class: 'tiny muted' }, timeAgo(n.created_at)))];
      const href = target(n);
      return href ? h('a', { class: 'notif', href }, inner) : h('div', { class: 'notif' }, inner);
    })) : h('p', { class: 'empty' }, 'Sem notificações. Quando alguém te desafiar, vais vê-lo aqui.'));
}

// ---------------------------------------------------------------------
// Perfil, estatísticas e medalhas
// ---------------------------------------------------------------------

/** Gráfico de linha simples (valores por mês, últimos 6 meses). */
function lineChart(points, { invert = false, fmt = (v) => v, label }) {
  const W = 320, H = 70;
  const vals = points.map((p) => p.v);
  let min = Math.min(...vals); let max = Math.max(...vals);
  if (max - min < 0.001) { min -= 1; max += 1; }
  const xy = vals.map((v, i) => {
    const t = (v - min) / (max - min);
    return [Math.round((i / (vals.length - 1)) * (W - 12)) + 6, Math.round(invert ? 6 + t * (H - 12) : H - 6 - t * (H - 12))];
  });
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', String(H));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${label}: de ${fmt(vals[0])} para ${fmt(vals[vals.length - 1])}`);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' '));
  path.setAttribute('fill', 'none'); path.style.stroke = 'var(--chart)';
  path.setAttribute('stroke-width', '2.5'); path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  xy.forEach(([x, y], i) => {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', i === xy.length - 1 ? 4 : 2.5);
    c.style.fill = 'var(--chart)';
    svg.append(c);
  });
  return h('div', { class: 'stack', style: 'gap:6px' }, svg,
    h('div', { class: 'row tiny muted', style: 'justify-content:space-between' }, points.map((p) => h('span', {}, p.m))));
}

/** Valor no fim de cada um dos últimos 6 meses (o último conhecido até essa data). */
function monthly(history, key, fallback) {
  const now = new Date();
  const out = [];
  const rows = history.filter((r) => r[key] != null);
  for (let i = 5; i >= 0; i--) {
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const before = rows.filter((r) => new Date(r.created_at) < end);
    const v = before.length ? Number(before[before.length - 1][key]) : (rows.length ? Number(rows[0][key]) : fallback);
    const m = new Date(end.getFullYear(), end.getMonth() - 1, 1).toLocaleDateString('pt-PT', { month: 'short' }).replace('.', '').toUpperCase();
    out.push({ m, v });
  }
  return out;
}

const MEDALS = [
  { id: 'first', art: ['ball', ''], title: 'Primeiro jogo', test: (s) => s.games >= 1, goal: (s) => `${Math.min(s.games, 1)}/1` },
  { id: 'ten', art: ['medal', '10'], title: '10 jogos', test: (s) => s.games >= 10, goal: (s) => `${Math.min(s.games, 10)}/10` },
  { id: 'streak5', art: ['medal', '5×'], title: '5 vitórias seguidas', test: (s) => s.best_streak >= 5, goal: (s) => `${Math.min(s.best_streak, 5)}/5` },
  { id: 'fifty', art: ['medal', '50'], title: '50 jogos', test: (s) => s.games >= 50, goal: (s) => `${Math.min(s.games, 50)}/50` },
  { id: 'champ', art: ['trophy', ''], title: 'Campeão do mês', test: (s) => s.champ > 0, goal: (s) => (s.champ > 1 ? `${s.champ}x` : s.champ ? '1x' : '0/1') },
];

function medalsBlock(stats) {
  return h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px' },
    MEDALS.map((md) => {
      const got = md.test(stats);
      return h('div', {
        class: 'card', style: `text-align:center;padding:12px 6px;${got ? 'border-color:var(--gold-line);background:var(--gold-bg)' : 'opacity:.55'}`,
        'aria-label': `${md.title}: ${got ? 'conquistada' : 'por conquistar'}`,
      },
      h('div', { class: got ? 'medal-on' : 'medal-off' }, art(md.art[0], 46, md.art[1])),
      h('div', { class: 'tiny strong', style: 'margin-top:4px' }, md.title),
      h('div', { class: 'tiny muted' }, got ? 'Conquistada' : md.goal(stats)));
    }));
}

async function viewProfile(id) {
  const [myMatches] = await Promise.all([loadMyMatches(), loadProfiles(), loadFavorites()]);
  const pid = id || state.me.id;
  const p = state.profiles.get(pid);
  if (!p) return h('p', { class: 'empty' }, 'Atleta não encontrado.');
  const isMe = pid === state.me.id;
  const hidden = p.visibility === 'private' && !isMe && !state.me.is_admin;
  const [statsRows, champs, history, games] = await Promise.all([
    rpc('player_stats', { p_user: pid }),
    rpc('champions'),
    hidden ? [] : q(sb.from('level_history').select('level,points,ladder_pos,created_at').eq('user_id', pid).order('created_at', { ascending: true })),
    hidden ? [] : q(sb.from('matches').select('*').in('status', ['played']).or(`challenger.eq.${pid},opponent.eq.${pid}`)
      .order('played_at', { ascending: false }).limit(15)),
  ]);
  const st = statsRows[0] || { games: 0, wins: 0, losses: 0, best_streak: 0, current_streak: 0 };
  st.champ = champs.filter((c) => c.user_id === pid).length;
  const winPct = st.games ? Math.round((st.wins / st.games) * 100) : 0;

  const header = h('div', { class: 'row', style: 'justify-content:space-between' },
    h('a', { href: isMe ? '#/inicio' : '#/encontrar', class: 'icon-btn', 'aria-label': 'Voltar' }, icon('back')),
    h('h1', { style: 'font-size:18px' }, 'Perfil de jogador'),
    isMe ? h('a', { href: '#/editar', class: 'icon-btn', 'aria-label': 'Editar perfil' }, icon('edit', 18)) : h('span', { style: 'width:44px' }));

  return h('div', { class: 'stack', style: 'gap:16px' },
    header,
    h('section', { class: 'stack', style: 'align-items:center;gap:6px;text-align:center' },
      avatar(p, 100),
      h('h2', { style: 'font-size:22px;margin-top:6px' }, p.name),
      h('div', { class: 'small muted' }, `${CONFIG.CLUB_NAME} · ${p.turma}`),
      h('div', { class: 'row', style: 'gap:6px;justify-content:center;flex-wrap:wrap' },
        leagueChip(p),
        provisional(p) ? h('span', { class: 'chip warn' }, `Nível provisório · ${p.wins + p.losses}/5 jogos`) : null,
        p.verified ? h('span', { class: 'chip accent' }, '✓ Atleta verificado') : h('span', { class: 'chip warn' }, 'Por verificar'),
        p.visibility === 'private' ? h('span', { class: 'chip' }, 'Perfil privado') : null,
        st.current_streak >= 3 ? h('span', { class: 'chip warn' }, `${st.current_streak} vitórias seguidas`) : null),
      !hidden && p.availability ? h('div', { class: 'tiny' }, `Livre: ${p.availability}`) : null),
    h('div', { class: 'stat-grid' },
      h('div', { class: 'stat' }, h('b', { class: 'up', 'data-count': p.level, 'data-dec': 1 }, fmtLevel(p.level)), h('span', {}, 'Nível')),
      h('div', { class: 'stat' }, h('b', {}, p.age != null ? p.age : '—'), h('span', {}, 'Idade')),
      h('div', { class: 'stat' }, h('b', {}, p.ladder_pos ? p.ladder_pos + 'º' : '—'), h('span', {}, 'Escada')),
      h('div', { class: 'stat' }, h('b', { 'data-count': p.points }, p.points), h('span', {}, 'Pontos'))),
    !isMe ? h('div', { class: 'row' },
      canPlay(p) ? h('a', { href: '#/desafiar/' + p.id, class: 'btn primary big grow' }, `Desafiar ${p.name.split(' ')[0]}`) : h('span', { class: 'grow' }),
      favButton(p),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Partilhar perfil', onclick: () => shareProfile(p) }, '↗')) : null,
    isMe ? h('div', { class: 'actions' },
      h('button', { class: 'btn primary', type: 'button', onclick: inviteFriends }, 'Convidar amigos'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => shareProfile(p) }, 'Partilhar perfil')) : null,
    !isMe ? h2hBlock(myMatches, p) : null,

    h('section', { class: 'card stack', 'aria-label': 'Estatísticas' },
      h('span', { class: 'strong small' }, 'Estatísticas'),
      h('div', { class: 'stat-grid' },
        h('div', {}, h('b', { class: 'lvl' }, st.games), h('div', { class: 'tiny muted' }, 'Jogos')),
        h('div', {}, h('b', { class: 'lvl' }, `${winPct}%`), h('div', { class: 'tiny muted' }, 'Vitórias')),
        h('div', {}, h('b', { class: 'lvl' }, st.best_streak), h('div', { class: 'tiny muted' }, 'Melhor sequência')),
        h('div', {}, h('b', { class: 'lvl' }, '#' + rankOf(p.id)), h('div', { class: 'tiny muted' }, 'Pontos'))),
      h('div', { class: 'row small', style: 'justify-content:space-between' },
        h('span', {}, h('b', { class: 'up' }, st.wins), ' vitórias'),
        h('span', {}, h('b', { class: 'down' }, st.losses), ' derrotas')),
      h('div', { class: 'split' },
        h('i', { style: `width:${st.games ? winPct : 50}%;background:${st.games ? 'var(--accent)' : 'var(--track)'}` }),
        h('i', { style: `flex:1;background:${st.games ? 'var(--loss)' : 'var(--track)'}` }))),

    h('section', { class: 'stack' }, h('h2', {}, 'Conquistas e medalhas'), medalsBlock(st)),

    hidden ? h('p', { class: 'empty' }, `🔒 ${p.name.split(' ')[0]} tem o perfil privado: a evolução e o histórico de jogos não são públicos.`) : [
      h('section', { class: 'card stack', 'aria-label': 'Evolução do nível' },
        h('span', { class: 'strong small' }, 'Evolução do nível'),
        lineChart(monthly(history, 'level', p.level), { fmt: fmtLevel, label: 'Evolução do nível' })),
      h('section', { class: 'card stack', 'aria-label': 'Evolução no ranking' },
        h('span', { class: 'strong small' }, 'Evolução no ranking (pontos)'),
        lineChart(monthly(history, 'points', 0), { fmt: (v) => `${v} pts`, label: 'Evolução dos pontos' })),
      h('section', { class: 'stack' },
        h('div', { class: 'sec-head' }, h('h2', {}, 'Histórico de jogos'), isMe ? h('a', { href: '#/jogos', class: 'small' }, 'Todos os jogos') : null),
        games.length ? games.map((m) => {
          const won = m.winner === p.id;
          const other = prof(m.challenger === p.id ? m.opponent : m.challenger);
          const delta = m.challenger === p.id ? m.delta_challenger : m.delta_opponent;
          return h('div', { class: 'card row', style: 'padding:10px 12px' },
            h('span', { class: 'chip ' + (won ? 'accent' : 'loss'), style: 'width:32px;justify-content:center;padding:0' }, won ? 'V' : 'D'),
            h('div', { class: 'grow' },
              h('div', { class: 'strong small' }, 'vs ', other.name, m.ladder ? ' · escada' : ''),
              h('div', { class: 'tiny muted' }, `${new Date(m.played_at).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })} · ${m.score}`)),
            h('span', { class: 'strong small ' + (delta >= 0 ? 'up' : 'down') }, fmtDelta(delta)));
        }) : h('p', { class: 'empty' }, 'Ainda sem jogos confirmados.'))],
    isMe ? h('button', { class: 'btn ghost', onclick: () => sb.auth.signOut() }, icon('logout', 18), 'Terminar sessão') : null);
}

async function viewEdit() {
  await loadProfiles();
  const me = state.me;
  const priv = (await rpc('my_private'))[0] || {};
  const name = h('input', { class: 'input', maxlength: 60, required: true, value: me.name });
  const turma = turmaPicker(me.turma);
  const birth = h('input', { class: 'input', type: 'date', value: priv.birth_date || '', max: new Date().toISOString().slice(0, 10) });
  const avail = h('input', { class: 'input', maxlength: 120, value: priv.availability || '', placeholder: 'Ex.: sáb. manhã, dom. tarde, 3ª depois das 19h' });
  const vis = h('select', { class: 'input' },
    h('option', { value: 'public', selected: me.visibility === 'public' }, 'Público: todos os atletas veem o meu perfil completo'),
    h('option', { value: 'private', selected: me.visibility === 'private' }, 'Privado: só nome, turma, nível e ranking'));
  const photo = h('input', { class: 'input', type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  const preview = h('div', {}, avatar(me, 88));
  const msg = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn primary big', type: 'submit' }, 'Guardar');

  photo.addEventListener('change', () => {
    const f = photo.files[0];
    if (!f) return;
    preview.replaceChildren(h('span', { class: 'avatar', style: 'width:88px;height:88px' }, h('img', { src: URL.createObjectURL(f), alt: '' })));
  });

  return h('div', { class: 'stack', style: 'gap:16px' },
    backHeader('Editar perfil', '#/perfil'),
    h('form', {
      class: 'form',
      onsubmit: async (ev) => {
        ev.preventDefault();
        msg.textContent = '';
        submit.disabled = true;
        try {
          const changes = {
            name: name.value.trim() || me.name, turma: turma.value() || me.turma,
            birth_date: birth.value || null, availability: avail.value.trim(), visibility: vis.value,
          };
          const f = photo.files[0];
          if (f) {
            if (f.size > 3 * 1024 * 1024) throw new Error('A fotografia tem de ter menos de 3 MB.');
            const ext = { 'image/png': 'png', 'image/webp': 'webp' }[f.type] || 'jpg';
            const path = `${me.id}/avatar-${Date.now()}.${ext}`;
            const up = await sb.storage.from('avatars').upload(path, f, { upsert: true, contentType: f.type });
            if (up.error) throw up.error;
            changes.avatar_url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
          }
          await q(sb.from('profiles').update(changes).eq('id', me.id));
          toast('Perfil guardado.');
          location.hash = '#/perfil';
        } catch (e) { msg.textContent = friendlyError(e); submit.disabled = false; }
      },
    },
    h('div', { class: 'row' }, preview, h('label', { class: 'field grow' }, h('span', {}, 'Fotografia'), photo)),
    h('label', { class: 'field' }, h('span', {}, 'Nome'), name),
    h('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0' }, h('legend', { class: 'legend' }, 'Turmas (podes escolher mais do que uma)'), turma.el),
    h('label', { class: 'field' }, h('span', {}, 'Data de nascimento (nunca é mostrada; só a idade, em perfis públicos)'), birth),
    h('label', { class: 'field' }, h('span', {}, 'Quando costumas estar livre'), avail),
    h('label', { class: 'field' }, h('span', {}, 'Visibilidade do perfil'), vis),
    h('label', { class: 'field' }, h('span', {}, 'Aparência (neste aparelho)'),
      h('select', { class: 'input', onchange: (e) => setTheme(e.target.value) },
        [['auto', 'Automático (igual ao telemóvel)'], ['dark', 'Modo escuro'], ['light', 'Modo claro']].map(([v, t]) =>
          h('option', { value: v, selected: themePref() === v }, t)))),
    h('p', { class: 'note', style: 'margin:0' }, 'O nível não se edita à mão: muda com os resultados confirmados. O teu email nunca é mostrado a outros atletas.'),
    msg, submit),
    me.is_admin ? h('a', { href: '#/admin', class: 'btn ghost' }, icon('shield', 18), 'Área do treinador') : adminCodeBlock(),
    deleteAccountBlock());
}

// ---------------------------------------------------------------------
// Comunidade
// ---------------------------------------------------------------------

async function viewCommunity() {
  const [posts, matches] = await Promise.all([
    q(sb.from('posts').select('*').order('created_at', { ascending: false }).limit(40)),
    loadMyMatches(),
    loadProfiles(),
  ]);
  const me = state.me;
  const faced = new Set(matches.filter((m) => m.status === 'played').map((m) => (m.challenger === me.id ? m.opponent : m.challenger)));
  const live = posts.filter((p) => (p.play_at ? new Date(p.play_at) > Date.now() - 3 * 3600000 : Date.now() - new Date(p.created_at) < 7 * 86400000));
  const newbies = players().filter((p) => p.id !== me.id && !faced.has(p.id))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 8);

  const body = h('textarea', { class: 'input', maxlength: 280, required: true, placeholder: 'Ex.: Estou disponível sábado das 15h às 18h. Alguém?' });
  // Dia: os próximos 7 dias em quadrados iguais; horas: listas de meia em meia hora
  const day = { value: '' };
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
  const dayBtns = days.map((d, i) => h('button', {
    type: 'button', class: 'day-pill', 'aria-pressed': 'false',
    'aria-label': d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }),
    onclick: (ev) => {
      const b = ev.currentTarget, on = b.getAttribute('aria-pressed') !== 'true';
      dayBtns.forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', String(on));
      day.value = on ? iso(d) : '';
    },
  }, h('small', {}, i === 0 ? 'Hoje' : ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()]), h('b', {}, String(d.getDate()))));
  const times = [];
  for (let m = 7 * 60; m <= 23 * 60; m += 30) times.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  const timeSel = (label) => h('select', { class: 'input', 'aria-label': label },
    h('option', { value: '' }, '--:--'), times.map((t) => h('option', { value: t }, t.replace(':', 'h').replace('h00', 'h'))));
  const from = timeSel('Das');
  const until = timeSel('Até');
  const msg = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Publicar');

  return h('div', { class: 'stack', style: 'gap:16px' },
    h('div', { class: 'row', style: 'justify-content:space-between' }, h('h1', {}, 'Comunidade'),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: inviteFriends }, 'Convidar amigos')),
    h('form', {
      class: 'card form',
      onsubmit: async (ev) => {
        ev.preventDefault();
        submit.disabled = true;
        try {
          const at = (t) => (day.value && t ? new Date(`${day.value}T${t}`).toISOString() : null);
          if (from.value && until.value && until.value <= from.value) throw new Error('A hora final tem de ser depois da inicial.');
          if ((from.value || until.value) && !day.value) throw new Error('Escolhe o dia.');
          await q(sb.from('posts').insert({ body: body.value.trim(), play_at: at(from.value || (day.value ? '09:00' : '')), play_until: at(until.value) }));
          toast('Publicado! Os jogadores do teu nível foram avisados.');
          render();
        } catch (e) { msg.textContent = friendlyError(e); submit.disabled = false; }
      },
    },
    h('div', { class: 'row', style: 'gap:8px' },
      h('span', { class: 'live-dot', style: 'width:12px;height:12px;border-radius:6px;background:var(--accent);flex-shrink:0' }),
      h('b', {}, 'Open to Play')),
    h('label', { class: 'field' }, h('span', {}, 'Mensagem'), body),
    h('fieldset', { class: 'field', style: 'border:0;padding:0;margin:0' }, h('legend', { class: 'legend' }, 'Dia (opcional)'),
      h('div', { class: 'day-pills' }, dayBtns)),
    h('div', { class: 'time-pair' },
      h('label', { class: 'field' }, h('span', {}, 'Das'), from),
      h('label', { class: 'field' }, h('span', {}, 'Até'), until)),
    h('p', { class: 'note', style: 'margin:0' }, 'Os atletas com nível parecido ao teu recebem uma notificação.'),
    msg, submit),

    h('section', { class: 'stack' },
      h('h2', {}, 'Quem quer jogar'),
      live.length ? live.map((post) => {
        const a = prof(post.author);
        const mine = post.author === me.id;
        return h('article', { class: 'card stack' },
          h('div', { class: 'row' }, avatar(a, 40),
            h('div', { class: 'grow' },
              h('a', { href: '#/perfil/' + a.id, class: 'strong small', style: 'color:var(--text)' }, a.name),
              h('div', { class: 'tiny muted' }, `Nível ${fmtLevel(a.level)} · ${a.turma} · ${timeAgo(post.created_at)}`))),
          h('p', { style: 'margin:0;line-height:1.45' }, post.body),
          post.play_at ? h('div', { class: 'chip accent', style: 'align-self:flex-start' },
            fmtDate(post.play_at), post.play_until ? ' – ' + new Date(post.play_until).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) : '') : null,
          h('div', { class: 'actions' },
            !mine && canPlay(a) ? h('a', { href: '#/desafiar/' + a.id, class: 'btn primary sm' }, 'Quero jogar') : null,
            mine || me.is_admin ? actionBtn('Apagar', 'danger sm', () => q(sb.from('posts').delete().eq('id', post.id)), 'Publicação apagada.') : null));
      }) : h('p', { class: 'empty' }, 'Ainda ninguém publicou. Sê o primeiro!')),

    h('section', { class: 'stack' },
      h('div', { class: 'sec-head' }, h('h2', {}, 'Jogadores novos para ti'), h('span', { class: 'tiny up' }, '+20 pts no 1º jogo')),
      newbies.length ? h('div', { class: 'hscroll' }, newbies.map((p) =>
        h('article', { class: 'card sugg' },
          h('div', { class: 'court' }, avatar(p, 36)),
          h('div', {},
            h('a', { href: '#/perfil/' + p.id, class: 'strong ellipsis', style: 'display:block;color:var(--text)' }, p.name),
            h('div', { class: 'tiny muted ellipsis' }, `Nível ${fmtLevel(p.level)} · ${p.turma}`)),
          h('a', { href: '#/desafiar/' + p.id, class: 'btn primary sm' }, 'Desafiar'))))
        : h('p', { class: 'empty' }, 'Já jogaste com toda a gente. Impressionante!')));
}

// ---------------------------------------------------------------------
// Ranking e escada
// ---------------------------------------------------------------------

async function viewRanking() {
  await housekeeping();
  const [rankMatches] = await Promise.all([loadMyMatches(), loadProfiles()]);
  const tab = state.tabs.ranking || 'ladder';
  const me = state.me;
  let rows;
  const targets = new Set(ladderTargets(rankMatches).map((p) => p.id));
  if (tab === 'mes') {
    const stats = await rpc('month_stats', { p_month: monthStart(0) });
    rows = stats.map((s, i) => ({ pos: i + 1, p: prof(s.user_id), main: `${s.games} jogos`, sub: `${s.wins} vitórias · ${s.opponents} adversários` }));
  } else if (tab === 'ladder') {
    rows = players().filter((p) => p.ladder_pos).sort((a, b) => a.ladder_pos - b.ladder_pos)
      .map((p) => {
        const idle = p.last_played_at ? Math.floor((Date.now() - new Date(p.last_played_at)) / 86400000) : null;
        return { pos: p.ladder_pos, p, main: fmtLevel(p.level), ladder: targets.has(p.id),
          sub: `${league(p).name} · ${p.wins}V ${p.losses}D${idle != null && idle >= 30 ? ` · ${idle} dias sem jogar` : ''}` };
      });
  } else {
    const lg = state.tabs.league || '';
    const list = players().filter((p) => !lg || league(p).name === lg).sort(tab === 'nivel'
      ? (a, b) => b.level - a.level || b.points - a.points
      : (a, b) => b.points - a.points || b.level - a.level);
    rows = list.map((p, i) => ({
      pos: i + 1, p,
      main: tab === 'nivel' ? fmtLevel(p.level) : `${p.points} pts`,
      sub: `${p.turma} · ${p.wins}V ${p.losses}D · ${tab === 'nivel' ? p.points + ' pts' : 'nível ' + fmtLevel(p.level)}`,
    }));
  }
  const labels = { ladder: 'Escada', pontos: 'Pontos', nivel: 'Nível', mes: 'Mês' };
  const explain = {
    ladder: 'Desafia quem está até 3 lugares acima. Se ganhares, ficas com o lugar. Não podes repetir o mesmo adversário na escada em 2 semanas. Quem é desafiado tem 5 dias para responder: não responder = perde o lugar; recusar não tem penalização. 2 meses sem jogar = desce 2 lugares.',
    pontos: 'Vitória +25 · derrota +10 · 1º jogo contra alguém +20 · outra turma +20 · outra divisão +30 · ganhar a uma divisão acima +20. A partir do 3º jogo com a mesma pessoa no mesmo mês, os pontos contam a metade.',
    nivel: 'O nível sobe ou desce em cada jogo conforme o resultado e o nível do adversário.',
    mes: `Jogos confirmados em ${monthName(monthStart(0))}.`,
  };
  return h('div', { class: 'stack', style: 'gap:14px' },
    h('h1', {}, 'Ranking TENNOVA'),
    h('div', { class: 'tabs', role: 'tablist' }, Object.keys(labels).map((k) =>
      h('button', { class: tab === k ? 'on' : '', role: 'tab', 'aria-selected': tab === k,
        onclick: () => { state.tabs.ranking = k; render(); } }, labels[k]))),
    tab === 'ladder' ? h('div', { class: 'card stack', style: 'gap:6px;padding:12px 14px' },
      [['up', 'Desafia até 3 lugares acima. Se ganhares, ficas com o lugar. Não repetes o mesmo adversário em 2 semanas.'],
        ['pulse', 'Quem é desafiado tem 5 dias para responder. Não responder = perde o lugar. Recusar não tem penalização.'],
        ['trend', '2 meses sem jogar = desce 2 lugares.']].map(([ic, t]) =>
        h('div', { class: 'row small', style: 'gap:10px;align-items:flex-start' }, h('span', { class: 'mi-ico' }, icon(ic, 15)), h('span', {}, t))))
      : h('p', { class: 'tiny muted', style: 'margin:0' }, explain[tab]),
    tab === 'pontos' || tab === 'nivel' ? h('div', { class: 'hscroll' },
      [''].concat(CONFIG.LEAGUES.map((l) => l.name)).map((n) => h('button', {
        class: 'chip' + ((state.tabs.league || '') === n ? ' accent' : ''), type: 'button', style: 'border:0;cursor:pointer;height:32px',
        onclick: () => { state.tabs.league = n; render(); },
      }, n || 'Todas as divisões'))) : null,
    rows.length ? h('ol', { class: 'list' }, rows.map((r) =>
      h('li', { class: 'card player' + (r.p.id === me.id ? ' me-row' : ''), style: 'padding:10px 14px' },
        h('span', { class: 'pos' }, r.pos),
        avatar(r.p, 38),
        h('div', { class: 'grow' },
          h('a', { href: '#/perfil/' + r.p.id, class: 'strong small', style: 'color:var(--text)' }, r.p.name, r.p.id === me.id ? ' (tu)' : ''),
          h('div', { class: 'tiny muted ellipsis' }, r.sub)),
        r.ladder ? h('a', { href: `#/desafiar/${r.p.id}/ladder`, class: 'btn primary sm' }, 'Desafiar')
          : h('span', { class: 'lvl', style: 'font-size:15px' }, r.main))))
      : h('p', { class: 'empty' }, tab === 'mes' ? 'Ainda não há jogos confirmados este mês.' : 'Ainda não há atletas aprovados.'));
}

// ---------------------------------------------------------------------
// Desafios e prémios
// ---------------------------------------------------------------------

async function viewPrizes() {
  await loadProfiles();
  const me = state.me;
  const year = new Date().getFullYear();
  const [lastMonth, thisMonth, raffle, myMatches, yearRows] = await Promise.all([
    rpc('month_stats', { p_month: monthStart(-1) }),
    rpc('month_stats', { p_month: monthStart(0) }),
    q(sb.from('raffles').select('*').order('month', { ascending: false }).limit(1)),
    loadMyMatches(),
    rpc('year_stats', { p_year: year }),
  ]);
  const pom = lastMonth[0];
  const myYear = yearRows.findIndex((r) => r.user_id === me.id);
  const mine = thisMonth.find((s) => s.user_id === me.id) || { games: 0 };
  const leader = thisMonth[0];
  const min = CONFIG.RAFFLE_MIN_GAMES;
  const ws = weekStart();
  const weekly = myMatches.filter((m) => m.status === 'played' && new Date(m.played_at) >= ws &&
    !sameTurma(prof(m.challenger === me.id ? m.opponent : m.challenger).turma, me.turma)).length;
  const goal = CONFIG.WEEKLY_CHALLENGE.goal;
  const daysLeft = Math.ceil((new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1) - new Date()) / 86400000);

  return h('div', { class: 'stack', style: 'gap:14px' },
    h('div', {}, h('h1', {}, 'Competir'),
      h('div', { class: 'small muted' }, `${monthName(monthStart(0))} · ${daysLeft === 1 ? 'último dia' : `faltam ${daysLeft} dias`}`)),

    pom ? h('section', { class: 'card gold row', 'aria-label': 'Campeão do mês' },
      avatar(prof(pom.user_id), 50),
      h('div', { class: 'grow' },
        h('div', { class: 'kicker' }, `Campeão do mês · ${monthName(monthStart(-1))}`),
        h('div', { class: 'strong' }, prof(pom.user_id).name),
        h('div', { class: 'tiny muted' }, `${pom.games} jogos · ${pom.wins} vitórias · ${pom.opponents} adversários`)))
      : h('section', { class: 'card gold' }, h('div', { class: 'kicker' }, 'Campeão do mês'),
        h('div', { class: 'small', style: 'margin-top:4px' }, 'Ainda sem vencedor. No fim do mês, quem tiver mais jogos confirmados ganha.')),

    h('section', { class: 'card stack', style: 'border-color:var(--gold-line)', 'aria-label': `Jogador do ano ${year}` },
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('span', { class: 'strong row', style: 'gap:8px' }, art('trophy', 30), `Jogador do ano ${year}`),
        h('span', { class: 'chip warn' }, 'Prémio: aula particular')),
      yearRows.length ? h('ol', { class: 'list' }, yearRows.slice(0, 3).map((r, i) =>
        h('li', { class: 'row small' + (r.user_id === me.id ? ' strong' : '') },
          h('span', { class: 'pos', style: 'font-size:14px' }, i + 1), avatar(prof(r.user_id), 28),
          h('span', { class: 'grow' }, prof(r.user_id).name, r.user_id === me.id ? ' (tu)' : ''),
          h('span', { class: 'muted' }, `${r.games} jogos`))))
        : h('p', { class: 'small muted', style: 'margin:0' }, 'Ainda não há jogos confirmados este ano.'),
      myYear > 2 ? h('div', { class: 'tiny muted' }, `Estás em ${myYear + 1}º lugar, com ${yearRows[myYear].games} jogos.`)
        : myYear === -1 ? h('div', { class: 'tiny muted' }, 'Ainda não tens jogos confirmados este ano.') : null,
      h('div', { class: 'tiny muted' }, 'Ganha quem fizer mais jogos confirmados até 31 de dezembro (desempate: vitórias).')),
    missionsBlock(missions(myMatches)),
    h('a', { href: '#/regras', class: 'card row', style: 'color:var(--text)' },
      h('span', { class: 'tile-ico' }, icon('book', 22)),
      h('div', { class: 'grow' }, h('div', { class: 'strong' }, 'Como funciona'), h('div', { class: 'tiny muted' }, 'Nível, pontos, escada, divisões e prémios explicados')),
      h('span', { class: 'small' }, 'Ler')),
    h('a', { href: '#/torneios', class: 'card row', style: 'color:var(--text)' },
      art('trophy', 40),
      h('div', { class: 'grow' }, h('div', { class: 'strong' }, 'Torneios'), h('div', { class: 'tiny muted' }, 'Inscreve-te, vê os quadros e acompanha os resultados')),
      h('span', { class: 'small' }, 'Ver')),
    await rivalryCard(),

    h('section', { class: 'card stack', 'aria-label': 'Sorteio do mês' },
      h('div', { class: 'row small', style: 'justify-content:space-between' },
        h('span', { class: 'strong' }, 'Sorteio do mês'), h('span', { class: 'muted' }, `${mine.games}/${min} jogos`)),
      h('div', { class: 'bar dark' }, h('i', { style: `width:${Math.min(100, (mine.games / min) * 100)}%` })),
      h('div', { class: 'tiny muted' }, mine.games >= min ? 'Já estás no sorteio!' : `Faltam ${min - mine.games} jogos para entrares.`),
      leader ? h('div', { class: 'tiny' }, `Líder do mês: ${prof(leader.user_id).name} com ${leader.games} jogos`) : null,
      raffle[0] ? h('div', { class: 'tiny muted' }, `Último sorteio (${monthName(raffle[0].month)}): ganhou ${prof(raffle[0].winner).name}`) : null),

    h('section', { class: 'card stack', 'aria-label': 'Divisões' },
      h('div', { class: 'sec-head' }, h('h2', {}, 'Categorias'), h('span', { class: 'tiny muted' }, 'Nível')),
      h('div', { class: 'lg-table' }, CONFIG.LEAGUES.flatMap((l) => [
        h('div', {}, h('div', {}, h('div', { class: 'strong' }, l.name, league(me) === l ? h('span', { class: 'lg-you' }, 'TU') : null),
          h('div', { class: 'tiny muted' }, l.desc))),
        h('div', { class: 'lg-range' }, h('span', { class: 'lg-chip', style: `--lg-bg:${l.bg};--lg-c:${l.color}` }, leagueRange(l))),
      ])),
      h('p', { class: 'note', style: 'margin:0' }, 'A tua categoria muda sozinha com o teu nível, que vem dos resultados confirmados.')),
    h('h2', {}, 'Prémios'),
    h('div', { class: 'prize-grid' }, CONFIG.PRIZES.map((p) => h('div', { class: 'prize-card' },
      h('div', { class: 'prize-art' }, art(p.when === 'Mês' ? 'ball' : p.when === 'Ano' ? 'medal' : 'trophy', 64, p.when === 'Ano' ? '1.º' : '')),
      h('span', { class: 'prize-when' }, p.when === 'Época' ? 'Fim da época' : p.when === 'Ano' ? 'Anual' : 'Mensal'),
      h('div', { class: 'prize-title' }, p.title), h('div', { class: 'tiny muted' }, p.desc)))),
    h('p', { class: 'note', style: 'margin:0' }, 'Só contam jogos com resultado confirmado pelos dois atletas.'),
    me.is_admin ? h('a', { href: '#/admin', class: 'btn ghost' }, icon('shield', 18), 'Área do treinador') : null);
}

// ---------------------------------------------------------------------
// Área do treinador (administradores)
// ---------------------------------------------------------------------

async function viewAdmin() {
  await loadProfiles();
  if (!state.me.is_admin) return h('p', { class: 'empty' }, 'Só para administradores.');
  const tab = state.tabs.admin || 'contas';
  const labels = { contas: 'Contas', denuncias: 'Denúncias', resultados: 'Jogos', torneios: 'Torneios', sorteio: 'Sorteio' };
  let content;

  if (tab === 'contas') {
    const accounts = await rpc('admin_accounts');
    const pending = accounts.filter((a) => !a.verified && a.status === 'active');
    const others = accounts.filter((a) => a.verified || a.status !== 'active');
    const accCard = (a) => h('div', { class: 'card stack' },
      h('div', { class: 'row' }, avatar(prof(a.id), 40),
        h('div', { class: 'grow' },
          h('a', { href: '#/perfil/' + a.id, class: 'strong small', style: 'color:var(--text)' }, a.name, a.is_admin ? ' · admin' : ''),
          h('div', { class: 'tiny muted ellipsis' }, a.email),
          h('div', { class: 'tiny muted' }, `${a.turma} · desde ${new Date(a.created_at).toLocaleDateString('pt-PT')} · ${a.games} jogos · ${a.cancellations} cancelamentos`),
          a.level_answers ? h('div', { class: 'tiny muted', style: 'margin-top:4px' },
            `Questionário: ${[a.level_answers.anos, a.level_answers.frequencia, a.level_answers.jogo].filter(Boolean).join(' · ')}`,
            a.level_answers.sugerido != null ? ` → sugerido ${fmtLevel(a.level_answers.sugerido)}` : '',
            a.level_answers.escolhido != null && a.level_answers.escolhido !== a.level_answers.sugerido ? `, escolheu ${fmtLevel(a.level_answers.escolhido)}` : '') : null),
        h('span', { class: 'chip ' + (a.status !== 'active' ? 'loss' : a.verified ? 'accent' : 'warn') },
          a.status !== 'active' ? 'Suspensa' : a.verified ? 'Verificada' : 'Por verificar')),
      (() => {
        const p = prof(a.id);
        const sel = h('select', { class: 'input', style: 'min-height:40px;padding:6px 10px;width:auto;flex:1', 'aria-label': `Nível de ${a.name}` }, levelOptions(Math.round(Number(p.level) * 2) / 2));
        return h('div', { class: 'row', style: 'gap:8px' },
          h('span', { class: 'tiny muted', style: 'white-space:nowrap' }, `Nível ${fmtLevel(p.level)}${provisional(p) ? ' (provisório)' : ''}`),
          h('div', { class: 'grow' }, sel),
          actionBtn('Acertar', 'ghost sm', () => rpc('admin_set_level', { p_user: a.id, p_level: Number(sel.value) }), 'Nível atualizado.'));
      })(),
      a.id === state.me.id ? null : h('div', { class: 'actions' },
        !a.verified ? actionBtn('Aprovar atleta', 'primary sm', () => rpc('admin_set_verified', { p_user: a.id, p_verified: true }), 'Atleta aprovado.')
          : actionBtn('Retirar verificação', 'ghost sm', () => rpc('admin_set_verified', { p_user: a.id, p_verified: false }), 'Verificação retirada.'),
        a.status === 'active'
          ? actionBtn('Suspender', 'danger sm', () => rpc('admin_set_status', { p_user: a.id, p_status: 'suspended' }), 'Conta suspensa.')
          : actionBtn('Reativar', 'ghost sm', () => rpc('admin_set_status', { p_user: a.id, p_status: 'active' }), 'Conta reativada.')));
    content = [
      h('h2', {}, `Por verificar (${pending.length})`),
      h('p', { class: 'note', style: 'margin:0' }, 'Confirma que cada pessoa é mesmo atleta do clube antes de aprovar. Se o nível que a pessoa escolheu não estiver certo, acerta-o antes de aprovar: assim entra no lugar certo da escada.'),
      pending.length ? pending.map(accCard) : h('p', { class: 'empty' }, 'Nenhuma conta à espera.'),
      h('h2', {}, `Todas as contas (${others.length})`),
      others.map(accCard),
    ];
  } else if (tab === 'denuncias') {
    const reports = await q(sb.from('reports').select('*').eq('status', 'open').order('created_at', { ascending: true }));
    const ids = [...new Set(reports.map((r) => r.match_id))];
    const ms = ids.length ? await q(sb.from('matches').select('*').in('id', ids)) : [];
    const byId = new Map(ms.map((m) => [m.id, m]));
    content = reports.length ? reports.map((r) => {
      const m = byId.get(r.match_id);
      return h('div', { class: 'card stack' },
        h('div', { class: 'small strong' }, m ? `${prof(m.challenger).name} vs ${prof(m.opponent).name}: ${m.score}` : 'Jogo'),
        m ? h('div', { class: 'tiny muted' }, `Confirmado ${m.played_at ? timeAgo(m.played_at) : ''} · venceu ${prof(m.winner).name}${m.ladder_to ? ' · mudou a escada' : ''}`) : null,
        h('div', { class: 'small' }, h('b', {}, prof(r.reporter).name, ': '), '“', r.reason, '”'),
        h('div', { class: 'actions' },
          actionBtn('Manter resultado', 'ghost sm', () => rpc('admin_resolve_report', { p_report: r.id, p_annul: false }), 'Denúncia rejeitada.'),
          actionBtn('Anular resultado', 'danger sm', () => rpc('admin_resolve_report', { p_report: r.id, p_annul: true }), 'Resultado anulado.')));
    }) : h('p', { class: 'empty' }, 'Sem denúncias abertas.');
  } else if (tab === 'resultados') {
    const [pending, tmatches] = await Promise.all([
      q(sb.from('matches').select('*').eq('status', 'accepted').not('score', 'is', null).order('reported_at', { ascending: true })),
      q(sb.from('matches').select('*').not('tournament_id', 'is', null).in('status', ['pending', 'accepted']).is('score', null)),
    ]);
    content = [
      h('h2', {}, 'Jogos de torneio por jogar'),
      h('p', { class: 'note', style: 'margin:0' }, 'Se um atleta se lesionar ou faltar, dá a vitória ao adversário por W.O. O nível e os pontos não mudam.'),
      tmatches.length ? tmatches.map((m) => h('div', { class: 'card stack' },
        h('div', { class: 'small strong' }, `${prof(m.challenger).name} vs ${prof(m.opponent).name}`),
        h('div', { class: 'tiny muted' }, m.scheduled_at ? fmtDate(m.scheduled_at) : 'Data a combinar'),
        h('div', { class: 'actions' },
          actionBtn(`W.O.: ganha ${prof(m.challenger).name.split(' ')[0]}`, 'ghost sm', () => rpc('admin_walkover', { p_match: m.id, p_winner: m.challenger }), 'W.O. registado.'),
          actionBtn(`W.O.: ganha ${prof(m.opponent).name.split(' ')[0]}`, 'ghost sm', () => rpc('admin_walkover', { p_match: m.id, p_winner: m.opponent }), 'W.O. registado.'))))
        : h('p', { class: 'empty' }, 'Nenhum jogo de torneio por jogar.'),
      h('h2', {}, 'Resultados por confirmar'),
      h('p', { class: 'note', style: 'margin:0' }, 'Valida quando o outro atleta não confirmou ao fim de 48 h.'),
      pending.length ? pending.map((m) => {
        const late = Date.now() - new Date(m.reported_at).getTime() > 48 * 3600 * 1000;
        return h('div', { class: 'card stack' },
          h('div', { class: 'small strong' }, `${prof(m.challenger).name} vs ${prof(m.opponent).name}: ${m.score}`),
          h('div', { class: 'tiny muted' }, `Registado por ${prof(m.reported_by).name} ${timeAgo(m.reported_at)} · venceu ${prof(m.winner).name}`),
          h('div', { class: 'actions' }, actionBtn(late ? 'Validar resultado' : 'Validar já (ainda não passaram 48 h)', late ? 'primary sm' : 'ghost sm',
            () => rpc('admin_confirm', { p_match: m.id }), 'Resultado validado.')));
      }) : h('p', { class: 'empty' }, 'Nada por validar.')];
  } else if (tab === 'torneios') {
    const ts = await q(sb.from('tournaments').select('*').order('created_at', { ascending: false }).limit(20));
    const counts = await q(sb.from('tournament_players').select('tournament_id'));
    const name = h('input', { class: 'input', required: true, maxlength: 80, placeholder: 'Ex.: Torneio de Natal' });
    const date = h('input', { class: 'input', type: 'date' });
    const max = h('select', { class: 'input' }, [4, 8, 16, 32, 64].map((n) => h('option', { value: n, selected: n === 16 }, `${n} atletas`)));
    const msg = h('p', { class: 'error', role: 'alert' });
    content = [
      h('form', {
        class: 'card form',
        onsubmit: async (ev) => {
          ev.preventDefault();
          try {
            await rpc('admin_create_tournament', { p_name: name.value.trim(), p_starts: date.value || null, p_max: Number(max.value) });
            toast('Torneio criado. Todos os atletas foram avisados.');
            render();
          } catch (e) { msg.textContent = friendlyError(e); }
        },
      }, h('h2', {}, 'Novo torneio (eliminatórias)'),
      h('label', { class: 'field' }, h('span', {}, 'Nome'), name),
      h('div', { class: 'duo' }, h('label', { class: 'field' }, h('span', {}, 'Início'), date), h('label', { class: 'field' }, h('span', {}, 'Máximo'), max)),
      msg, h('button', { class: 'btn primary', type: 'submit' }, 'Criar e abrir inscrições')),
      ts.map((t) => h('div', { class: 'card stack' },
        h('a', { href: '#/torneio/' + t.id, class: 'strong', style: 'color:var(--text)' }, t.name),
        h('div', { class: 'tiny muted' }, `${counts.filter((c) => c.tournament_id === t.id).length}/${t.max_players} inscritos · ${t.status === 'open' ? 'inscrições abertas' : t.status === 'running' ? 'a decorrer' : 'terminado'}`),
        t.status === 'open' ? h('div', { class: 'actions' }, actionBtn('Fechar inscrições e gerar quadro', 'primary sm',
          () => rpc('admin_start_tournament', { p_t: t.id }), 'Quadro gerado! Os jogos foram criados.')) : null)),
    ];
  } else {
    const prev = monthStart(-1);
    const [lastMonth, raffles] = await Promise.all([
      rpc('month_stats', { p_month: prev }),
      q(sb.from('raffles').select('*').order('month', { ascending: false }).limit(6)),
    ]);
    const done = raffles.find((r) => r.month === prev);
    const eligible = lastMonth.filter((s) => s.games >= CONFIG.RAFFLE_MIN_GAMES).length;
    content = [
      h('section', { class: 'card stack' },
        h('h2', {}, `Sorteio de ${monthName(prev)}`),
        done ? h('p', { class: 'small', style: 'margin:0' }, `Feito: ganhou ${prof(done.winner).name} (${done.entrants} participantes).`)
          : [h('p', { class: 'small muted', style: 'margin:0' }, `${eligible} atleta(s) com ${CONFIG.RAFFLE_MIN_GAMES}+ jogos.`),
            actionBtn('Fazer sorteio', 'primary', () => rpc('draw_raffle', { p_month: prev, p_min: CONFIG.RAFFLE_MIN_GAMES }), 'Sorteio feito!')]),
      h('h2', {}, `Mais jogos em ${monthName(prev)}`),
      lastMonth.length ? h('ol', { class: 'list' }, lastMonth.slice(0, 5).map((s, i) =>
        h('li', { class: 'card player', style: 'padding:10px 14px' },
          h('span', { class: 'pos' }, i + 1), avatar(prof(s.user_id), 34),
          h('span', { class: 'grow strong small' }, prof(s.user_id).name),
          h('span', { class: 'small' }, `${s.games} jogos · ${s.wins}V`))))
        : h('p', { class: 'empty' }, 'Sem jogos no mês passado.'),
    ];
  }

  const observing = state.me.is_player === false;
  const roleCard = h('section', { class: 'card stack', style: 'border-color:#3A4A6A' },
    h('div', { class: 'row', style: 'justify-content:space-between' },
      h('span', { class: 'strong' }, 'O meu papel'),
      h('span', { class: 'chip ' + (observing ? '' : 'accent') }, observing ? 'Só observo' : 'Também jogo')),
    h('p', { class: 'note', style: 'margin:0' }, observing
      ? 'Controlas tudo, mas não apareces no ranking, na escada nem nas listas de jogadores, e ninguém te pode desafiar.'
      : 'Apareces no ranking e na escada como os outros atletas e podes ser desafiado.'),
    actionBtn(observing ? 'Passar a jogar também' : 'Passar a só observar', 'ghost sm',
      () => rpc('admin_set_playing', { p_on: observing }), observing ? 'Agora também jogas.' : 'Modo "só observo" ativo.'));
  return h('div', { class: 'stack', style: 'gap:14px' },
    backHeader('Área do treinador', '#/premios'),
    roleCard,
    h('div', { class: 'tabs', role: 'tablist' }, Object.keys(labels).map((k) =>
      h('button', { class: tab === k ? 'on' : '', role: 'tab', 'aria-selected': tab === k,
        onclick: () => { state.tabs.admin = k; render(); } }, labels[k]))),
    content);
}

// =====================================================================
// Comunidade competitiva: divisões, favoritos, head to head, missões,
// rivalidade, chat, calendário, convites e torneios
// =====================================================================

function league(p) {
  return CONFIG.LEAGUES.find((l) => Number(p.level) >= l.min) || CONFIG.LEAGUES[CONFIG.LEAGUES.length - 1];
}
function leagueChip(p) {
  const l = league(p);
  return h('span', { class: 'lg-chip', style: `--lg-bg:${l.bg};--lg-c:${l.color};min-width:0` }, l.name);
}
// Intervalo de nível de cada categoria, sempre no mesmo formato: "3,0 – 3,9"
function leagueRange(l) {
  const L = CONFIG.LEAGUES, i = L.indexOf(l);
  const lo = i === L.length - 1 ? 1 : l.min;
  const hi = i === 0 ? 7 : L[i - 1].min - 0.1;
  return `${fmtLevel(lo)} – ${fmtLevel(hi)}`;
}

async function loadFavorites() {
  const rows = await q(sb.from('favorites').select('fav_id'));
  state.favs = new Set(rows.map((r) => r.fav_id));
  return state.favs;
}
function favButton(p) {
  const on = state.favs && state.favs.has(p.id);
  return h('button', {
    class: 'icon-btn', type: 'button', 'aria-pressed': on ? 'true' : 'false',
    'aria-label': on ? `Tirar ${p.name} dos favoritos` : `Guardar ${p.name} nos favoritos`,
    style: on ? 'color:var(--gold);border-color:var(--gold-line)' : '',
    onclick: async (ev) => {
      ev.currentTarget.disabled = true;
      try {
        if (on) await q(sb.from('favorites').delete().eq('fav_id', p.id));
        else await q(sb.from('favorites').insert({ fav_id: p.id }));
        toast(on ? 'Removido dos favoritos.' : 'Guardado nos favoritos.');
        render();
      } catch (e) { toast(friendlyError(e), true); }
    },
  }, on ? '★' : '☆');
}

/** Head to head entre mim e outro atleta, a partir dos meus jogos. */
function headToHead(matches, otherId) {
  const me = state.me.id;
  const games = matches.filter((m) => m.status === 'played' && [m.challenger, m.opponent].includes(otherId))
    .sort((a, b) => new Date(b.played_at) - new Date(a.played_at));
  const mine = games.filter((m) => m.winner === me).length;
  return { games, mine, theirs: games.length - mine };
}
function h2hBlock(matches, o) {
  const r = headToHead(matches, o.id);
  const me = state.me;
  const title = r.games.length >= 3 && Math.abs(r.mine - r.theirs) <= 1 ? 'Rivalidade'
    : r.games.length ? 'Head to Head' : 'Head to Head · primeiro encontro';
  return h('section', { class: 'card stack navy', 'aria-label': 'Head to Head' },
    h('div', { class: 'row', style: 'justify-content:space-between' },
      h('span', { class: 'strong small' }, title),
      h('span', { class: 'tiny muted' }, `${r.games.length} encontro${r.games.length === 1 ? '' : 's'}`)),
    h('div', { class: 'vs' },
      h('div', { class: 'who' }, avatar(me, 48), h('span', { class: 'tiny' }, 'Tu'),
        h('b', { style: 'font-family:var(--display);font-size:30px' }, r.mine), h('span', { class: 'tiny muted' }, 'Vitórias')),
      h('b', { class: 'muted', style: 'font-family:var(--display)' }, 'VS'),
      h('div', { class: 'who' }, avatar(o, 48), h('span', { class: 'tiny' }, o.name.split(' ')[0]),
        h('b', { style: 'font-family:var(--display);font-size:30px' }, r.theirs), h('span', { class: 'tiny muted' }, 'Vitórias'))),
    r.games.length ? [
      h('div', { class: 'small' }, h('span', { class: 'muted' }, 'Último resultado: '),
        `${r.games[0].winner === me.id ? 'ganhaste' : 'perdeste'} ${r.games[0].score} · ${new Date(r.games[0].played_at).toLocaleDateString('pt-PT')}`),
      h('details', {}, h('summary', { class: 'tiny', style: 'cursor:pointer' }, 'Histórico de encontros'),
        h('div', { class: 'stack', style: 'gap:4px;margin-top:8px' }, r.games.map((m) =>
          h('div', { class: 'row tiny' },
            h('span', { class: 'chip ' + (m.winner === me.id ? 'accent' : 'loss'), style: 'height:20px' }, m.winner === me.id ? 'V' : 'D'),
            h('span', { class: 'grow' }, m.score),
            h('span', { class: 'muted' }, new Date(m.played_at).toLocaleDateString('pt-PT')))))),
    ] : h('div', { class: 'small muted' }, 'Nunca jogaram. O primeiro jogo vale +20 pontos aos dois.'));
}

/** Missões semanais (de segunda a domingo). */
function missions(matches) {
  const me = state.me;
  const ws = weekStart();
  const before = new Set(matches.filter((m) => m.status === 'played' && new Date(m.played_at) < ws)
    .map((m) => (m.challenger === me.id ? m.opponent : m.challenger)));
  const week = matches.filter((m) => m.status === 'played' && new Date(m.played_at) >= ws);
  const other = (m) => prof(m.challenger === me.id ? m.opponent : m.challenger);
  const newChallenges = matches.filter((m) => m.challenger === me.id && new Date(m.created_at) >= ws && !before.has(m.opponent)).length;
  const aboveGames = week.filter((m) => m.ladder || other(m).points > me.points || Number(other(m).level) > Number(me.level)).length;
  const crossTurma = week.filter((m) => !sameTurma(other(m).turma, me.turma)).length;
  const crossLeague = week.filter((m) => league(other(m)) !== league(me)).length;
  return [
    { icon: 'ball', text: 'Realiza dois jogos esta semana', n: week.length, goal: 2 },
    { icon: 'userPlus', text: 'Desafia alguém novo', n: newChallenges, goal: 1 },
    { icon: 'trophy', text: 'Ganha três encontros', n: week.filter((m) => m.winner === me.id).length, goal: 3 },
    { icon: 'up', text: 'Joga contra alguém acima de ti no ranking', n: aboveGames, goal: 1 },
    { icon: 'shuffle', text: 'Joga contra alguém de outra divisão', n: crossLeague, goal: 1 },
    { icon: 'users', text: CONFIG.WEEKLY_CHALLENGE.text, n: crossTurma, goal: CONFIG.WEEKLY_CHALLENGE.goal },
  ].map((x) => ({ ...x, done: x.n >= x.goal }));
}
function missionsBlock(list, compact = false) {
  const shown = compact ? list.filter((x) => !x.done).slice(0, 2) : list;
  const done = list.filter((x) => x.done).length;
  return h('section', { class: 'card stack', 'aria-label': 'Missões semanais' },
    h('div', { class: 'row', style: 'justify-content:space-between' },
      h('span', { class: 'strong' }, 'Missões da semana'),
      h('span', { class: 'chip ' + (done === list.length ? 'accent' : '') }, `${done}/${list.length}`)),
    shown.length ? shown.map((x) => h('div', { class: 'stack', style: 'gap:6px' },
      h('div', { class: 'row small' }, h('span', { class: 'mi-ico' + (x.done ? ' done' : '') }, icon(x.icon, 16)),
        h('span', { class: 'grow' + (x.done ? ' muted' : '') }, x.text),
        h('span', { class: 'tiny strong ' + (x.done ? 'up' : '') }, x.done ? '✓ Feita' : `${Math.min(x.n, x.goal)}/${x.goal}`)),
      h('div', { class: 'bar dark', style: 'height:6px' }, h('i', { style: `width:${Math.min(100, (x.n / x.goal) * 100)}%` }))))
      : h('p', { class: 'small up', style: 'margin:0' }, 'Todas as missões cumpridas esta semana!'),
    compact ? h('a', { href: '#/premios', class: 'small' }, 'Ver todas as missões') : null);
}

async function rivalryCard() {
  const r = (await rpc('rivalry_of_month'))[0];
  if (!r) return null;
  const a = prof(r.p1); const b = prof(r.p2);
  return h('section', { class: 'card stack navy', style: 'text-align:center', 'aria-label': 'Rivalidade do mês' },
    h('div', { style: 'font-family:var(--display);font-weight:700;font-size:20px;letter-spacing:.04em' }, 'RIVALIDADE DO MÊS'),
    h('div', { class: 'vs' },
      h('a', { href: '#/perfil/' + a.id, class: 'who', style: 'color:var(--text)' }, avatar(a, 64), h('span', { class: 'strong' }, a.name.split(' ')[0]),
        h('b', { style: 'font-family:var(--display);font-size:34px' }, r.wins1), h('span', { class: 'tiny muted' }, 'Vitórias')),
      h('b', { class: 'muted', style: 'font-family:var(--display)' }, 'VS'),
      h('a', { href: '#/perfil/' + b.id, class: 'who', style: 'color:var(--text)' }, avatar(b, 64), h('span', { class: 'strong' }, b.name.split(' ')[0]),
        h('b', { style: 'font-family:var(--display);font-size:34px' }, r.wins2), h('span', { class: 'tiny muted' }, 'Vitórias'))),
    h('div', { style: 'border-top:1px solid #2B3A5A;padding-top:10px' },
      h('div', { class: 'strong' }, 'Quem vai ganhar o próximo encontro?'),
      h('div', { class: 'tiny muted', style: 'margin-top:4px' }, `${r.total} encontros realizados · ${r.this_month} este mês`)));
}

async function inviteFriends() {
  const url = location.origin + location.pathname;
  const text = `Junta-te a mim no TENNOVA CHALLENGE: desafios, ranking e torneios do ${CONFIG.CLUB_NAME} 🎾`;
  try {
    if (navigator.share) await navigator.share({ title: 'TENNOVA CHALLENGE', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast('Convite copiado. Envia-o por WhatsApp!'); }
  } catch { /* cancelado */ }
}
async function shareProfile(p) {
  const url = `${location.origin}${location.pathname}#/perfil/${p.id}`;
  const text = `${p.name} · nível ${fmtLevel(p.level)} · ${league(p).name} no TENNOVA CHALLENGE`;
  try {
    if (navigator.share) await navigator.share({ title: 'TENNOVA CHALLENGE', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast('Link do perfil copiado.'); }
  } catch { /* cancelado */ }
}

/** Ficheiro .ics para adicionar um jogo ao calendário do telemóvel. */
function icsLink(m) {
  if (!m.scheduled_at) return null;
  const o = prof(m.challenger === state.me.id ? m.opponent : m.challenger);
  const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = new Date(m.scheduled_at);
  const end = new Date(start.getTime() + 90 * 60000);
  const clean = (s) => String(s).replace(/[\\,;\n]/g, ' ');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TENNOVA CHALLENGE//PT', 'BEGIN:VEVENT',
    `UID:${m.id}@tennova`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`,
    `SUMMARY:${clean('Ténis vs ' + o.name)}`, `LOCATION:${clean(m.place || CONFIG.CLUB_NAME)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return h('a', { class: 'btn ghost sm', href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'jogo-tennova.ics' }, 'Adicionar ao calendário');
}

function calendarView(matches) {
  const upcoming = matches.filter((m) => ['pending', 'accepted'].includes(m.status) && !m.score)
    .sort((a, b) => new Date(a.scheduled_at || 8.64e15) - new Date(b.scheduled_at || 8.64e15));
  if (!upcoming.length) return h('p', { class: 'empty' }, 'Sem jogos agendados.');
  const groups = new Map();
  for (const m of upcoming) {
    const key = m.scheduled_at ? new Date(m.scheduled_at).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Data a combinar';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  return [...groups.entries()].map(([day, list]) => h('section', { class: 'stack' },
    h('h2', { style: 'font-size:15px' }, day.charAt(0).toUpperCase() + day.slice(1)),
    list.map((m) => {
      const o = prof(m.challenger === state.me.id ? m.opponent : m.challenger);
      return h('div', { class: 'card row', style: 'padding:10px 12px' },
        h('div', { style: 'width:52px;text-align:center' },
          h('b', { style: 'font-family:var(--display);font-size:17px' }, m.scheduled_at ? new Date(m.scheduled_at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) : '—')),
        avatar(o, 36),
        h('div', { class: 'grow' },
          h('div', { class: 'strong small' }, o.name, m.tournament_id ? ' · torneio' : m.ladder ? ' · escada' : ''),
          h('div', { class: 'tiny muted' }, `${m.place || 'Campo a combinar'} · ${m.status === 'pending' ? 'por confirmar' : 'confirmado'}`)),
        h('a', { href: '#/jogo/' + m.id, class: 'small' }, 'Abrir'));
    })));
}

// ---------------------------------------------------------------------
// Jogo: detalhes + chat
// ---------------------------------------------------------------------

async function viewMatch(id) {
  await loadProfiles();
  const m = await q(sb.from('matches').select('*').eq('id', id).maybeSingle());
  if (!m || ![m.challenger, m.opponent].includes(state.me.id)) return h('p', { class: 'empty' }, 'Jogo não encontrado.');
  const msgs = await q(sb.from('messages').select('*').eq('match_id', id).order('created_at', { ascending: true }).limit(200));
  const list = h('div', { class: 'stack', style: 'gap:6px', role: 'log', 'aria-live': 'polite' });
  const bubble = (x) => {
    const mine = x.sender === state.me.id;
    return h('div', { style: `align-self:${mine ? 'flex-end' : 'flex-start'};max-width:80%;background:${mine ? 'var(--accent)' : 'var(--surface-2)'};color:${mine ? 'var(--accent-ink)' : 'var(--text)'};padding:8px 12px;border-radius:16px;${mine ? 'border-bottom-right-radius:4px' : 'border-bottom-left-radius:4px'}` },
      h('div', { style: 'white-space:pre-wrap;line-height:1.4' }, x.body),
      h('div', { class: 'tiny', style: 'opacity:.7;margin-top:2px' }, new Date(x.created_at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })));
  };
  const seen = new Set();
  const add = (x) => { if (seen.has(x.id)) return; seen.add(x.id); list.append(bubble(x)); };
  msgs.forEach(add);
  if (!msgs.length) list.append(h('p', { class: 'empty', id: 'chat-empty' }, 'Combinem aqui o dia, a hora e o campo.'));

  if (state.chat) sb.removeChannel(state.chat);
  state.chat = sb.channel('chat-' + id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${id}` },
      (p) => { document.getElementById('chat-empty')?.remove(); add(p.new); })
    .subscribe();

  const input = h('input', { class: 'input', maxlength: 500, placeholder: 'Escreve uma mensagem…', 'aria-label': 'Mensagem', autocomplete: 'off' });
  const send = h('button', { class: 'btn primary', type: 'submit' }, 'Enviar');
  const quick = ['Pode ser a esta hora?', 'Eu levo as bolas 🎾', 'Chego 5 min atrasado', 'Até já!'];
  return h('div', { class: 'stack', style: 'gap:14px' },
    backHeader('Jogo', '#/jogos'),
    (() => { const c = matchCard(m); c.querySelectorAll(`a[href="#/jogo/${id}"]`).forEach((x) => x.remove()); return c; })(),
    icsLink(m),
    h('h2', {}, 'Chat'),
    list,
    h('div', { class: 'hscroll' }, quick.map((t) => h('button', { class: 'chip', type: 'button', style: 'border:0;cursor:pointer;height:32px', onclick: () => { input.value = t; input.focus(); } }, t))),
    h('form', {
      class: 'row',
      onsubmit: async (ev) => {
        ev.preventDefault();
        const body = input.value.trim();
        if (!body) return;
        send.disabled = true;
        try {
          const row = await q(sb.from('messages').insert({ match_id: id, body }).select().single());
          document.getElementById('chat-empty')?.remove();
          add(row);
          input.value = '';
        } catch (e) { toast(friendlyError(e), true); }
        send.disabled = false;
        input.focus();
      },
    }, h('div', { class: 'grow' }, input), send));
}

// ---------------------------------------------------------------------
// Torneios
// ---------------------------------------------------------------------

async function viewTournaments() {
  await loadProfiles();
  const [ts, mine] = await Promise.all([
    q(sb.from('tournaments').select('*').order('created_at', { ascending: false }).limit(30)),
    q(sb.from('tournament_players').select('tournament_id,user_id')),
  ]);
  const count = (id) => mine.filter((x) => x.tournament_id === id).length;
  const joined = (id) => mine.some((x) => x.tournament_id === id && x.user_id === state.me.id);
  const label = { open: 'Inscrições abertas', running: 'A decorrer', finished: 'Terminado' };
  return h('div', { class: 'stack', style: 'gap:14px' },
    backHeader('Torneios', '#/premios'),
    ts.length ? ts.map((t) => h('a', { href: '#/torneio/' + t.id, class: 'card stack', style: 'color:var(--text)' },
      h('div', { class: 'row' },
        art('trophy', 40),
        h('div', { class: 'grow' },
          h('div', { class: 'strong' }, t.name),
          h('div', { class: 'tiny muted' }, `${t.starts_on ? 'Início ' + new Date(t.starts_on + 'T00:00:00').toLocaleDateString('pt-PT') + ' · ' : ''}${count(t.id)}/${t.max_players} inscritos`)),
        h('span', { class: 'chip ' + (t.status === 'open' ? 'accent' : t.status === 'running' ? 'warn' : '') }, label[t.status])),
      joined(t.id) ? h('div', { class: 'tiny up' }, '✓ Estás inscrito') : null,
      t.winner ? h('div', { class: 'tiny', style: 'color:var(--gold)' }, `Campeão: ${prof(t.winner).name}`) : null))
      : h('p', { class: 'empty' }, 'Ainda não há torneios. O treinador cria-os na Área do treinador.'));
}

async function viewTournament(id) {
  await loadProfiles();
  const t = await q(sb.from('tournaments').select('*').eq('id', id).maybeSingle());
  if (!t) return h('p', { class: 'empty' }, 'Torneio não encontrado.');
  const [players, bracket] = await Promise.all([
    q(sb.from('tournament_players').select('*').eq('tournament_id', id)),
    q(sb.from('bracket').select('*').eq('tournament_id', id)),
  ]);
  const joined = players.some((x) => x.user_id === state.me.id);
  const roundName = (r) => {
    const left = t.rounds - r;
    return left === 0 ? 'Final' : left === 1 ? 'Meias-finais' : left === 2 ? 'Quartos de final' : `Ronda ${r}`;
  };
  const slotView = (b) => {
    const line = (uid) => {
      const won = b.winner && uid && b.winner === uid;
      return h('div', { class: 'row small', style: `padding:6px 8px;border-radius:8px;${won ? 'background:var(--win-bg)' : ''}` },
        uid ? avatar(prof(uid), 22) : h('span', { style: 'width:22px' }),
        h('span', { class: 'grow ellipsis ' + (won ? 'strong' : '') + (uid ? '' : ' muted') }, uid ? prof(uid).name : (b.round === 1 ? 'Isento' : 'A definir')),
        won ? h('span', { class: 'tiny up' }, '✓') : null);
    };
    return h('div', { class: 'card', style: 'padding:6px;min-width:200px' }, line(b.p1), line(b.p2),
      b.match_id && [b.p1, b.p2].includes(state.me.id) ? h('a', { href: '#/jogo/' + b.match_id, class: 'tiny', style: 'display:block;padding:4px 8px' }, 'Abrir jogo') : null);
  };
  const rounds = [];
  for (let r = 1; r <= (t.rounds || 0); r++) {
    const slots = bracket.filter((b) => b.round === r).sort((a, b) => a.slot - b.slot);
    rounds.push(h('div', { class: 'stack', style: 'gap:8px;justify-content:space-around' },
      h('div', { class: 'tiny strong muted', style: 'text-transform:uppercase;letter-spacing:.05em' }, roundName(r)),
      slots.length ? slots.map(slotView) : h('div', { class: 'tiny muted' }, 'A definir')));
  }
  return h('div', { class: 'stack', style: 'gap:14px' },
    backHeader(t.name, '#/torneios'),
    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' },
      h('span', { class: 'chip ' + (t.status === 'open' ? 'accent' : 'warn') }, t.status === 'open' ? 'Inscrições abertas' : t.status === 'running' ? 'A decorrer' : 'Terminado'),
      t.starts_on ? h('span', { class: 'chip' }, 'Início ' + new Date(t.starts_on + 'T00:00:00').toLocaleDateString('pt-PT')) : null,
      h('span', { class: 'chip' }, `${players.length}/${t.max_players} inscritos`)),
    t.winner ? h('section', { class: 'card gold row' }, avatar(prof(t.winner), 50),
      h('div', {}, h('div', { class: 'kicker' }, 'Campeão'), h('div', { class: 'strong' }, prof(t.winner).name))) : null,
    t.status === 'open' ? h('div', { class: 'actions' },
      joined ? actionBtn('Cancelar inscrição', 'ghost', () => rpc('join_tournament', { p_t: id, p_join: false }), 'Inscrição cancelada.')
        : actionBtn('Inscrever-me', 'primary', () => rpc('join_tournament', { p_t: id, p_join: true }), 'Inscrito! Boa sorte 🎾')) : null,
    t.status === 'open' ? h('section', { class: 'stack' }, h('h2', {}, 'Inscritos'),
      players.length ? h('div', { class: 'stack', style: 'gap:6px' }, players.map((x) => h('div', { class: 'row small' }, avatar(prof(x.user_id), 30),
        h('span', { class: 'grow' }, prof(x.user_id).name), h('span', { class: 'muted' }, `nível ${fmtLevel(prof(x.user_id).level)}`))))
        : h('p', { class: 'empty' }, 'Ainda sem inscritos.'),
      h('p', { class: 'note', style: 'margin:0' }, 'Quando o treinador fechar as inscrições, o quadro é gerado por nível (cabeças de série).'))
      : h('section', { class: 'stack' }, h('h2', {}, 'Quadro'),
        h('div', { style: 'display:flex;gap:12px;overflow-x:auto;padding-bottom:6px' }, rounds),
        h('p', { class: 'note', style: 'margin:0' }, 'Os jogos do torneio aparecem em "Jogos". Combinem a data no chat; quando o resultado é confirmado, o vencedor avança sozinho.')));
}


// ---------------------------------------------------------------------
// Como funciona (regras para os atletas)
// ---------------------------------------------------------------------

function viewRules() {
  const L = CONFIG.LEAGUES;
  const sec = (ico, title, items) => h('section', { class: 'card stack' },
    h('div', { class: 'row' }, h('span', { class: 'tile-ico' }, icon(ico, 20)), h('h2', {}, title)),
    h('ul', { style: 'margin:0;padding-left:20px;line-height:1.55', class: 'small' }, items.map((t) => h('li', { style: 'margin:4px 0' }, t))));
  return h('div', { class: 'stack', style: 'gap:14px' },
    backHeader('Como funciona', '#/premios'),
    h('a', { href: 'regulamento.html', target: '_blank', rel: 'noopener', class: 'btn ghost' }, icon('book', 18), 'Regulamento numa página (para imprimir)'),
    h('p', { class: 'muted', style: 'margin:0;line-height:1.5' }, `O TENNOVA CHALLENGE é a competição interna do ${CONFIG.CLUB_NAME}. Desafias, jogas, registas o resultado e sobes.`),
    sec('ball', 'Um jogo, do início ao fim', [
      'Encontra um adversário em Jogadores (ou no Mural) e envia o desafio com dia, hora e campo.',
      'O adversário aceita; combinem os detalhes no chat do jogo.',
      'Depois do jogo, um de vocês regista o resultado e o outro confirma. Só conta depois de confirmado.',
      'Não concordas com o resultado? Toca em "Não concordo" e registem outra vez. Se já estiver confirmado e estiver errado, usa "Denunciar resultado" e o treinador decide.',
    ]),
    sec('pulse', 'Lesões e imprevistos', [
      'Primeiro tenta adiar: em qualquer jogo marcado há o botão "Adiar" para mudar o dia, a hora e o campo.',
      'Se não der para adiar, cancela e marca "É por lesão". O jogo fica sem efeito (sem pontos, sem mexer na escada) e não conta como desistência.',
      'O teu adversário é avisado e pode desafiar outra pessoa ou publicar no Open to Play.',
      'Nos torneios os jogos não se cancelam: adiem, ou o treinador dá o jogo por W.O. e o adversário passa à ronda seguinte.',
    ]),
    sec('trend', 'O teu nível', [
      'Vai de 1.0 a 7.0 e muda a cada jogo confirmado: ganhar a alguém mais forte faz subir muito, ganhar a alguém mais fraco faz subir pouco.',
      'Nos teus primeiros 5 jogos o nível é provisório e mexe mais, para chegares depressa ao teu nível real.',
      'Ninguém altera o nível à mão, a não ser o treinador quando aprova a tua conta.',
    ]),
    sec('plus', 'Pontos', [
      'Vitória +25 · derrota +10 (jogar conta sempre).',
      'Primeiro jogo contra alguém +20 · contra alguém de outra turma +20.',
      'Contra alguém de outra divisão +30, e +20 extra se ganhares a alguém de uma divisão acima.',
      'A partir do 3º jogo com a mesma pessoa em 30 dias, os pontos desse jogo contam a metade. Joga com pessoas diferentes!',
    ]),
    sec('ladder', 'Escada', [
      'Entras logo acima de quem tem nível mais baixo do que tu.',
      'Podes desafiar quem está até 3 lugares acima. Se ganhares, ficas com o lugar.',
      'Não podes desafiar a mesma pessoa na escada mais de uma vez em 2 semanas. Assim jogas com mais gente.',
      'Se fores desafiado tens 5 dias para responder. Se não responderes, perdes o lugar. Recusar não tem penalização.',
      '2 meses sem jogar = desces 2 lugares.',
    ]),
    sec('layers', 'Categorias', [...L.map((l) => `${l.name}: nível ${leagueRange(l)}.`), 'A tua categoria muda sozinha com o teu nível.']),
    sec('target', 'Missões, medalhas e prémios', [
      'Todas as semanas há missões novas (recomeçam à segunda-feira).',
      'Medalhas: primeiro jogo, 10 jogos, 5 vitórias seguidas, 50 jogos e campeão do mês.',
      `Campeão do mês: quem fizer mais jogos confirmados no mês (ganha a medalha). Jogador do ano: quem fizer mais jogos confirmados no ano. Sorteio mensal entre quem fizer ${CONFIG.RAFFLE_MIN_GAMES} ou mais jogos.`,
      ...CONFIG.PRIZES.map((p) => `${p.title}: ${p.desc.charAt(0).toLowerCase() + p.desc.slice(1)}.`),
    ]),
    sec('lock', 'Privacidade e respeito', [
      'O teu email e data de nascimento nunca aparecem a outros atletas.',
      'Podes pôr o perfil privado (Perfil → Editar) e apagar a conta quando quiseres.',
      'Resultados inventados ou contas falsas levam à suspensão da conta pelo treinador.',
    ]),
    h('a', { href: 'privacidade.html', class: 'small', style: 'text-align:center' }, 'Política de privacidade'));
}


/** Início para o treinador em modo "só observo": resumo do clube. */
async function observerHome() {
  const me = state.me;
  const [accounts, thisMonth, reports, pending] = await Promise.all([
    rpc('admin_accounts'),
    rpc('month_stats', { p_month: monthStart(0) }),
    q(sb.from('reports').select('id').eq('status', 'open')),
    q(sb.from('matches').select('id,reported_at').eq('status', 'accepted').not('score', 'is', null)),
  ]);
  const waiting = accounts.filter((a) => !a.verified && a.status === 'active').length;
  const games = Math.round(thisMonth.reduce((t, r) => t + r.games, 0) / 2);
  const late = pending.filter((m) => Date.now() - new Date(m.reported_at) > 48 * 3600 * 1000).length;
  const ladder = players().filter((p) => p.ladder_pos).sort((a, b) => a.ladder_pos - b.ladder_pos).slice(0, 5);
  const todo = [
    waiting ? [`${waiting} conta${waiting === 1 ? '' : 's'} por aprovar`, '#/admin'] : null,
    reports.length ? [`${reports.length} denúncia${reports.length === 1 ? '' : 's'} por decidir`, '#/admin'] : null,
    late ? [`${late} resultado${late === 1 ? '' : 's'} sem confirmação há mais de 48 h`, '#/admin'] : null,
  ].filter(Boolean);
  const stat = (n, l) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, l));
  return h('div', { class: 'stack', style: 'gap:16px' },
    h('p', { class: 'muted', style: 'margin:0' }, `Olá, ${me.name.split(' ')[0]} · modo "só observo"`),
    h('section', { class: 'hero', 'aria-label': 'Resumo do clube' },
      h('div', { class: 'label' }, `${CONFIG.CLUB_NAME} · ${monthName(monthStart(0))}`),
      h('div', { class: 'big', style: 'font-size:44px' }, `${games} jogo${games === 1 ? '' : 's'}`),
      h('div', { class: 'small strong' }, `confirmados este mês por ${thisMonth.length} atleta${thisMonth.length === 1 ? '' : 's'}`)),
    h('div', { class: 'stat-grid' },
      stat(players().length, 'Atletas'), stat(waiting, 'Por aprovar'), stat(reports.length, 'Denúncias'), stat(pending.length, 'Por confirmar')),
    h('section', { class: 'card stack' },
      h('div', { class: 'sec-head' }, h('h2', {}, 'Para fazeres'), h('a', { href: '#/admin', class: 'small' }, 'Área do treinador')),
      todo.length ? todo.map(([t, href]) => h('a', { href, class: 'row small', style: 'color:var(--text)' },
        h('span', { class: 'dot on' }), h('span', { class: 'grow' }, t), h('span', { class: 'muted' }, '›')))
        : h('p', { class: 'small muted', style: 'margin:0' }, 'Está tudo em dia. ✓')),
    h('section', { class: 'stack' },
      h('div', { class: 'sec-head' }, h('h2', {}, 'Topo da escada'), h('a', { href: '#/ranking', class: 'small' }, 'Ver ranking')),
      ladder.length ? ladder.map((p) => h('a', { href: '#/perfil/' + p.id, class: 'card player', style: 'padding:10px 14px;color:var(--text)' },
        h('span', { class: 'pos' }, p.ladder_pos), avatar(p, 34),
        h('div', { class: 'grow' }, h('div', { class: 'strong small' }, p.name), h('div', { class: 'tiny muted' }, `${league(p).name} · ${p.wins}V ${p.losses}D`)),
        h('span', { class: 'lvl', style: 'font-size:15px' }, fmtLevel(p.level))))
        : h('p', { class: 'empty' }, 'Ainda não há atletas aprovados. Partilha o link com o clube!')),
    await rivalryCard());
}
