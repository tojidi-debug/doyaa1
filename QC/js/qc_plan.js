/* [품감] 품감업무일정 탭(GitHub 사이트 전용) — FY2026 감사인 감리 일정·배정(구글 사이트 대시보드를 QC 화면 모양으로 옮김, 2026-12-03)
   · 기본 일정·배정은 js/qc_plan_data.js(공개 — 사용자 지정)
   · 개인 일정(추가·수정·삭제)·완료 표시·고른 담당자는 이 브라우저 localStorage 키 하나(qcPlan:v1)에만 덮어써 저장 — 서버·다른 사람에게 가지 않는다
   · 화면: 담당자 고르기 · 다음 할 일 · 역할 칩(누르면 거르기) · 캘린더 / 할 일 표 / 역할별 배정 · 찾기 · 상세 창 · 공지 요약 */
import { PEOPLE, AUDITORS, TOPICS, HOLIDAYS, STEPS, FEATURED, NOTICE, BANNERS } from './qc_plan_data.js';

const pane = document.getElementById('tab-plan');
const KEY = 'qcPlan:v1';
const MINE = '내 일정';
const REVIEW = ['1차검토', '2차검토', '팀장검토'];
const ROLE = {          // 역할 → 칩 이름 · 색 줄임(css .pl-c-*)
  '팀장(조직)': ['팀장', 'lead'], '팀원(개별)': ['팀원', 'mem'], '1차검토': ['1차', 'r1'], '2차검토': ['2차', 'r2'],
  '팀장검토': ['팀장검토', 'rl'], '주제담당': ['주제', 'tp'], '공통·회의': ['회의·공지', 'com'], [MINE]: [MINE, 'mine'],
};
const FIELD = { '팀장(조직)': 'lead', '팀원(개별)': 'member', '1차검토': 'r1', '2차검토': 'r2', '팀장검토': 'r_lead' };
const WD = ['일', '월', '화', '수', '목', '금', '토'];

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ymd(new Date());
const dayText = (s) => { const d = parse(s); return `${d.getMonth() + 1}.${d.getDate()}(${WD[d.getDay()]})`; };
const dday = (s) => { const n = Math.round((parse(s) - parse(today())) / 864e5); return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`; };
const okDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(parse(s).getTime());

/* ── 저장(이 브라우저에만, 키 하나를 덮어씀) ── */
let db = { v: 1, me: '', mine: [], done: {}, over: {} };   // over = 기본 일정을 이 브라우저에서 고치거나 지운 것(단계 id → 바뀐 칸만)
function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}');
    db = {
      v: 1, me: PEOPLE.includes(o.me) ? o.me : '',
      mine: Array.isArray(o.mine) ? o.mine.filter((e) => e && okDate(e.date) && e.title) : [],
      done: o.done && typeof o.done === 'object' ? o.done : {},
      over: o.over && typeof o.over === 'object' ? o.over : {},
      aios: o.aios && Array.isArray(o.aios.list) ? o.aios : null,           // AIOS.html 에서 마지막으로 읽은 일정(읽을 때마다 통째로 바꿈)
      hol: o.hol && typeof o.hol === 'object' ? o.hol : {},                 // AIOS 등에서 읽은 공휴일(캘린더 휴일 바탕에만)
      aiosHide: Array.isArray(o.aiosHide) ? o.aiosHide : [], aiosDone: Array.isArray(o.aiosDone) ? o.aiosDone : [],
    };
  } catch { /* 읽지 못하면 빈 상태로 — 화면은 그대로 돈다 */ }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch { toast('이 브라우저에 저장하지 못했습니다(사생활 보호 창·저장 막힘)'); return false; }
}
const doneSet = () => new Set(db.done[st.user || '*'] || []);
function setDone(id, on) {
  const k = st.user || '*', s = doneSet();
  on ? s.add(id) : s.delete(id);
  db.done[k] = [...s];
  save();
}

/* ── 상태 ── */
const st = { user: '', view: 'cal', ym: '', role: 'ALL', q: '' };

function profile(name) {
  const p = { lead: [], member: [], r1: [], r2: [], r_lead: [], topics: TOPICS.filter((t) => t.person === name) };
  AUDITORS.forEach((a) => Object.values(FIELD).forEach((f) => { if (a[f].includes(name)) p[f].push(a); }));
  p.roles = new Set(['공통·회의']);
  Object.entries(FIELD).forEach(([r, f]) => { if (p[f].length) p.roles.add(r); });
  if (p.topics.length) p.roles.add('주제담당');
  p.firms = new Set(Object.values(FIELD).flatMap((f) => p[f].map((a) => a.auditor))).size;
  return p;
}

/* 기본 일정 + 이 브라우저에서 고친 것(over) — 지운 것은 hidden */
const range = (a, b) => dayText(a) + (b && b > a ? `~${dayText(b)}` : '');
function stepOf(id) {
  const b = STEPS.find((x) => x.id === id);
  if (!b) return null;
  const o = db.over[id];
  if (!o) return b;
  const date = o.date || b.date, end = o.end !== undefined ? o.end : (b.end || '');
  return { ...b, ...o, date, end, edited: true, roleInstructions: { ...b.roleInstructions, ...(o.roleInstructions || {}) },
    displayDate: o.date !== undefined || o.end !== undefined ? range(date, end) : b.displayDate };
}
const allSteps = () => STEPS.map((x) => stepOf(x.id)).filter((x) => !x.hidden);

/* AIOS.html 일정 — id 는 a:날짜|제목. 지운 것(aiosHide)·이미 내 일정에 같은 것은 빼고 */
const aKey = (e) => `${e.date}|${e.title}`;
function aiosList() {
  if (!db.aios) return [];
  const hide = new Set(db.aiosHide), done = new Set(db.aiosDone), have = new Set(db.mine.map(aKey));
  return db.aios.list.filter((e) => !hide.has(aKey(e)) && !have.has(aKey(e))).map((e) => ({ ...e, id: `a:${aKey(e)}`, aios: true, memo: '', done: done.has(aKey(e)) }));
}

/* 지금 담당자의 일정(기본 단계 + 내 일정) — 담당자를 안 골랐으면 전체 단계 */
function items() {
  const prof = st.user ? profile(st.user) : null;
  const steps = allSteps().map((s) => {
    const roles = prof ? s.applicableRoles.filter((r) => prof.roles.has(r)) : s.applicableRoles;
    return roles.length ? { ...s, kind: 'step', roles } : null;
  }).filter(Boolean);
  const mine = [...db.mine, ...aiosList()].map((e) => ({ ...e, kind: 'mine', roles: [MINE], shortTitle: e.title, displayDate: dayText(e.date) + (e.end && e.end > e.date ? `~${dayText(e.end)}` : '') }));
  return { prof, list: [...steps, ...mine].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'mine') - (b.kind === 'mine') || (a.time || '').localeCompare(b.time || '')) };
}

function stepText(s, prof) {
  const ins = s.roles.flatMap((r) => s.roleInstructions[r] || []).join(' ');
  const firms = prof ? s.roles.flatMap((r) => (FIELD[r] ? prof[FIELD[r]] : []).map((a) => a.auditor)).join(' ') : '';
  const tps = prof && s.roles.includes('주제담당') ? prof.topics.map((t) => t.topic).join(' ') : '';
  return `${s.stepLabel} ${s.displayDate} ${s.shortTitle} ${(s.docs || []).join(' ')} ${s.memo || ''} ${s.roles.join(' ')} ${ins} ${firms} ${tps}`;
}
function filtered() {
  const { prof, list } = items();
  const q = st.q.trim().toLowerCase();
  return {
    prof,
    list: list.filter((it) => {
      if (st.role === 'REV' && !it.roles.some((r) => REVIEW.includes(r))) return false;
      if (st.role !== 'ALL' && st.role !== 'REV' && !it.roles.includes(st.role)) return false;
      if (!q) return true;
      const t = it.kind === 'mine' ? `${it.title} ${it.memo || ''} ${it.time || ''} ${it.displayDate} ${MINE}` : stepText(it, prof);
      return t.toLowerCase().includes(q);
    }),
  };
}
const spans = (it) => { const out = [it.date]; if (it.end && it.end > it.date) { const d = parse(it.date); while (ymd(d) < it.end) { d.setDate(d.getDate() + 1); out.push(ymd(d)); } } return out; };
const tone = (it) => (it.kind === 'mine' ? 'mine' : (ROLE[it.roles.find((r) => r !== '공통·회의') || '공통·회의'] || ROLE['공통·회의'])[1]);
const roleShort = (roles) => roles.filter((r) => r !== '공통·회의').map((r) => ROLE[r]?.[0] || r).join('·') || '회의·공지';
const chip = (r) => `<span class="pl-role pl-c-${(ROLE[r] || ROLE['공통·회의'])[1]}">${esc(r)}</span>`;

/* 캘린더 달 목록 — 기본 일정 달 + 내 일정 달 + 이번 달 */
function pillMonths() {   // 달 단추 — 기본 일정 달 + 이번 달(내 일정이 여러 해에 걸쳐도 단추는 짧게)
  return [...new Set([...allSteps().flatMap((s) => [s.date.slice(0, 7), (s.end || s.date).slice(0, 7)]), today().slice(0, 7)])].sort();
}
function months() {   // ‹ › 로 갈 수 있는 달 — 일정이 있는 처음~끝
  const set = new Set([...pillMonths(), ...db.mine.map((e) => e.date.slice(0, 7)), ...aiosList().map((e) => e.date.slice(0, 7))]);
  const all = [...set].sort();
  const out = [];
  let [y, m] = all[0].split('-').map(Number);
  const last = all[all.length - 1];
  while (`${y}-${pad(m)}` <= last) { out.push(`${y}-${pad(m)}`); m += 1; if (m > 12) { m = 1; y += 1; } }
  return out;
}

/* ── 뼈대 ── */
function skeleton() {
  pane.innerHTML = `
  <section class="qs-card pl-head">
    <div class="pl-top">
      <span class="pl-fy">FY26</span>
      <h2 title="감사인 감리 · 2026.12 ~ 2027.2">품감업무일정</h2>
      <label class="pl-who">
        <input id="plWho" class="qs-input" list="plPeople" maxlength="10" placeholder="담당자 (상근 ${PEOPLE.length}명)" aria-label="담당자" autocomplete="off">
        <datalist id="plPeople">${PEOPLE.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
      </label>
      <span id="plQuick" class="pl-quick"></span>
      <span class="pl-prog" title="고른 담당자 기본 일정 중 완료 표시한 수"><i><b id="plBar"></b></i><em id="plProg">0/0</em></span>
      <span class="qs-grow"></span>
      <span id="plNext" class="pl-next"></span>
      <button id="plNoticeBtn" class="qs-btn pl-sm" type="button" title="핵심 공지 요약">공지</button>
      <button id="plLink" class="qs-btn pl-sm" type="button" title="이 담당자 화면으로 바로 여는 주소 복사">링크</button>
    </div>
    <div id="plKpi" class="pl-kpis" role="group" aria-label="역할로 거르기"></div>
  </section>
  <section class="qs-card pl-body">
    <div class="pl-bar">
      <div class="pl-seg" role="tablist">
        <button type="button" data-v="cal" aria-pressed="true">캘린더</button><button type="button" data-v="tbl" aria-pressed="false">할 일 표</button><button type="button" data-v="asg" aria-pressed="false">역할별 배정</button>
      </div>
      <input id="plQ" class="qs-input pl-q" type="search" maxlength="40" placeholder="일정 · 감사인 · 주제 · 내 일정 찾기" aria-label="일정 찾기">
      <button id="plReset" class="qs-btn" type="button">초기화</button>
      <span class="qs-grow"></span>
      <button id="plRefresh" class="qs-btn pl-tool" type="button" title="새로고침 — AIOS.html 다시 읽고 화면 새로 그리기">⟳ 새로고침</button>
      <button id="plAios" class="qs-btn pl-tool pl-aios" type="button">AIOS 연결</button><input id="plAiosFile" type="file" accept=".html,.htm,.ics,.md,.txt" hidden>
      <button id="plImp" class="qs-btn pl-tool" type="button" title="AIOS.html 같은 내 캘린더 파일에서 내 일정 가져오기 — 이 PC 브라우저 안에서만 읽음">가져오기</button>
      <button id="plAdd" class="qs-btn qs-primary pl-tool" type="button" title="이 브라우저에만 저장 — 다른 사람에게 보이지 않습니다">+ 내 일정</button>
      <details class="pl-more"><summary class="qs-btn" title="내 일정 백업·옮기기">⋯</summary>
        <div class="pl-menu">
          <button id="plExport" type="button">내 일정 백업 파일로 저장</button>
          <label>백업 파일 불러오기<input id="plImport" type="file" accept=".json,application/json" hidden></label>
          <button id="plWipe" type="button">내 일정 모두 지우기</button>
          <button id="plAiosOff" type="button" hidden>AIOS 연결 끊기</button>
          <button id="plRestore" type="button" data-srestore="hidden">지운 기본 일정 되살리기</button>
          <button id="plRestoreAll" type="button" data-srestore="all">기본 일정 모두 원래대로</button>
          <p>내 일정·완료 표시·기본 일정 고친 것은 이 컴퓨터 브라우저에만 저장됩니다(다른 사람·서버에 보내지 않음). 다른 PC로 옮길 때만 백업 파일을 쓰세요.</p>
        </div>
      </details>
    </div>
    <div id="plView"></div>
  </section>
  <div id="plShade" class="pl-shade" hidden></div>
  <aside id="plSide" class="pl-side" hidden aria-labelledby="plSideT"></aside>
  <div id="plToast" class="pl-toast" hidden></div>`;
}

/* ── 그리기 ── */
function renderHead() {
  const nHid = Object.values(db.over).filter((o) => o.hidden).length, nEd = Object.keys(db.over).length;
  $('plRestore').hidden = !nHid; $('plRestore').textContent = `지운 기본 일정 되살리기 (${nHid})`;
  $('plRestoreAll').hidden = !nEd; $('plRestoreAll').textContent = `기본 일정 모두 원래대로 (${nEd})`;
  $('plWho').value = st.user;
  $('plQuick').innerHTML = FEATURED.map((n) => `<button type="button" data-who="${esc(n)}" class="${n === st.user ? 'is-on' : ''}">${esc(n)}</button>`).join('')
    + (st.user ? '<button type="button" data-who="" title="담당자 없이 전체 일정">전체</button>' : '');
  const { prof, list } = items();
  const steps = list.filter((i) => i.kind === 'step');
  const done = doneSet();
  const n = steps.filter((s) => done.has(s.id)).length;
  $('plBar').style.width = steps.length ? `${Math.round((n / steps.length) * 100)}%` : '0';
  $('plProg').textContent = `${n}/${steps.length}`;
  // 다음 할 일(오늘 이후 첫 미완료)
  const t = today();
  const nx = list.find((i) => (i.end || i.date) >= t && !(i.kind === 'step' ? done.has(i.id) : i.done));
  $('plNext').innerHTML = nx
    ? `<span class="pl-dd">${dday(nx.date)}</span><a href="#" data-open="${esc(nx.id)}" data-kind="${nx.kind}" title="다음 할 일 · ${esc(roleShort(nx.roles))}">${esc(nx.displayDate)} ${esc(nx.shortTitle)}</a>`
    : '<span class="qs-muted">남은 일정 없음</span>';
  // 역할 칩(숫자 = 맡은 감사인 수 · 일정 수)
  const cnt = (r) => list.filter((i) => i.roles.includes(r)).length;
  const defs = [['ALL', st.user ? `전체 <b>${prof.firms}개사</b>` : `전체 일정 <b>${list.length}</b>`]];
  if (st.user) {
    Object.entries(FIELD).forEach(([r, f]) => { if (prof[f].length) defs.push([r, `${ROLE[r][0]} <b>${prof[f].length}</b>`]); });
    if (prof.r1.length + prof.r2.length + prof.r_lead.length > 1) defs.push(['REV', `리뷰어 <b>${prof.r1.length + prof.r2.length + prof.r_lead.length}</b>`]);
    if (prof.topics.length) defs.push(['주제담당', `주제 <b>${prof.topics.length}</b>`]);
  } else {
    Object.keys(FIELD).concat('주제담당').forEach((r) => defs.push([r, `${ROLE[r][0]} <b>${cnt(r)}</b>`]));
  }
  defs.push(['공통·회의', `회의·공지 <b>${cnt('공통·회의')}</b>`]);
  defs.push([MINE, `${MINE} <b>${db.mine.length + aiosList().length}</b>`]);
  $('plKpi').innerHTML = defs.map(([k, label]) => {
    const c = k === 'ALL' ? 'all' : k === 'REV' ? 'r2' : (ROLE[k] || ROLE['공통·회의'])[1];
    return `<button type="button" data-role="${esc(k)}" class="pl-k pl-c-${c}${st.role === k ? ' is-on' : ''}" aria-pressed="${st.role === k}">${label}</button>`;
  }).join('');
}

function renderView() {
  pane.querySelectorAll('.pl-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === st.view)));
  if (st.view === 'cal') renderCal(); else if (st.view === 'tbl') renderTbl(); else renderAsg();
}

function evBtn(it, done, pos = '', more = '') {
  const d = it.kind === 'step' ? done.has(it.id) : it.done;
  const lab = `${it.time ? it.time + ' ' : ''}${it.shortTitle}`;
  const span = more.includes('is-multi') && !more.includes('cut-l') ? ` <span class="pl-span">${esc(it.displayDate)}</span>` : '';
  return `<button type="button" class="pl-ev pl-c-${tone(it)}${d ? ' is-done' : ''}${more}"${pos ? ` style="${pos}"` : ''} data-open="${esc(it.id)}" data-kind="${it.kind}" title="${esc(`${it.displayDate} ${lab} (${roleShort(it.roles)})`)}">${d ? '✓ ' : ''}${esc(lab)}${span}</button>`;
}

function renderCal() {
  const ms = months();
  if (!ms.includes(st.ym)) st.ym = ms.includes(today().slice(0, 7)) ? today().slice(0, 7) : ms[0];
  const [y, m] = st.ym.split('-').map(Number);
  const { list } = filtered();
  const done = doneSet();
  const first = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate(), t = today();
  const start = new Date(y, m - 1, 1 - first);                      // 첫 주 일요일
  const nWeeks = Math.ceil((first + days) / 7);
  const weeks = [];
  for (let w = 0; w < nWeeks; w += 1) {
    const ds = [...Array(7)].map((_, i) => { const d = new Date(start); d.setDate(start.getDate() + w * 7 + i); return ymd(d); });
    // 이 주에 걸친 일 — 여러 날 일은 칸을 합쳐 한 막대(주 밖은 잘라서), 긴 것 먼저, 줄(lane) 나누기
    const lo = ds.find((k) => k.startsWith(st.ym)), hi = [...ds].reverse().find((k) => k.startsWith(st.ym));   // 이 달 날짜만(앞뒤 달 칸엔 안 그림)
    const evs = list.map((it) => {
      const a = it.date, b = it.end && it.end > it.date ? it.end : it.date;
      if (!lo || b < lo || a > hi) return null;
      return { it, s0: ds.indexOf(a < lo ? lo : a), e0: ds.indexOf(b > hi ? hi : b), cutL: a < lo, cutR: b > hi };
    }).filter(Boolean).sort((p, q) => p.s0 - q.s0 || (q.e0 - q.s0) - (p.e0 - p.s0));
    const lanes = [];
    evs.forEach((e) => { let l = lanes.findIndex((end) => end < e.s0); if (l < 0) { l = lanes.length; lanes.push(-1); } lanes[l] = e.e0; e.lane = l; });
    const cells = ds.map((k, i) => {
      const d = Number(k.slice(8)), hol = HOLIDAYS[k] || db.hol[k];
      if (k.slice(0, 7) !== st.ym) return `<div class="pl-day is-out" style="grid-column:${i + 1}"></div>`;
      const wk = i === 0 || i === 6;   // 토·일은 연한 회색 바탕, 평일 휴일(대체공휴일 포함)은 진한 핑크 바탕(2026-12-03 사용자 지정)
      const cls = ['pl-day', hol || i === 0 ? 'is-sun' : i === 6 ? 'is-sat' : '', wk ? 'is-wkend' : '', hol && !wk ? 'is-hol' : '', k === t ? 'is-today' : ''].filter(Boolean).join(' ');
      return `<div class="${cls}" style="grid-column:${i + 1}"><div class="pl-dn"><b>${d}</b>${hol ? `<small>${esc(hol)}</small>` : ''}<button type="button" class="pl-plus" data-add="${k}" title="${m}.${d} 내 일정 추가" aria-label="${m}월 ${d}일 내 일정 추가">+</button></div></div>`;
    }).join('');
    const bars = evs.map((e) => evBtn(e.it, done, `grid-column:${e.s0 + 1} / span ${e.e0 - e.s0 + 1};grid-row:${e.lane + 2}`, (e.e0 > e.s0 ? ' is-multi' : '') + (e.cutL ? ' cut-l' : '') + (e.cutR ? ' cut-r' : ''))).join('');
    weeks.push(`<div class="pl-week" style="grid-template-rows:22px${' auto'.repeat(lanes.length)} 1fr">${cells}${bars}</div>`);
  }
  const inMonth = list.filter((it) => spans(it).some((d) => d.startsWith(st.ym)));
  $('plView').innerHTML = `
    <div class="pl-calbar">
      <button type="button" class="qs-btn pl-nav" data-mv="-1" aria-label="이전 달"${ms.indexOf(st.ym) <= 0 ? ' disabled' : ''}>‹</button>
      <b class="pl-month">${y}년 ${m}월</b>
      <button type="button" class="qs-btn pl-nav" data-mv="1" aria-label="다음 달"${ms.indexOf(st.ym) >= ms.length - 1 ? ' disabled' : ''}>›</button>
      <span class="pl-pills">${[...new Set([...pillMonths(), st.ym])].sort().map((x) => `<button type="button" data-ym="${x}" class="${x === st.ym ? 'is-on' : ''}">${Number(x.slice(5))}월</button>`).join('')}</span>
      <span class="qs-grow"></span>
      <span class="pl-legend">${['lead', 'mem', 'r1', 'com', 'mine'].map((c) => `<i class="pl-c-${c}"></i>${{ lead: '팀장(조직)', mem: '팀원(개별)', r1: '리뷰', com: '그 외', mine: MINE }[c]}`).join(' ')}</span>
    </div>
    <div class="pl-cal"><div class="pl-wdrow">${WD.map((w, i) => `<div class="pl-wd${i === 0 ? ' is-sun' : i === 6 ? ' is-sat' : ''}">${w}</div>`).join('')}</div>${weeks.join('')}</div>
    <div class="pl-month-list">${inMonth.length ? inMonth.map((it) => evBtn({ ...it, shortTitle: `${it.displayDate} ${it.shortTitle}` }, done)).join('') : '<span class="qs-muted">이 달 일정 없음</span>'}</div>`;
  fitCal();
}

/* 캘린더 행 높이 — 화면 높이에 맞춰 스크롤 없이 가득(2026-12-03 사용자 지정). 좁은 화면은 css 기본값 */
function fitCal() {
  const c = pane.querySelector('.pl-cal');
  if (!c || pane.hidden) return;
  c.style.removeProperty('--pl-row');
  if (innerWidth <= 760) return;
  const weeks = c.querySelectorAll('.pl-week').length;
  const head = c.querySelector('.pl-wdrow').offsetHeight;
  const r = c.getBoundingClientRect();
  const below = pane.getBoundingClientRect().bottom - r.bottom;          // 카드 아래 여백·탭 아래 여백
  const avail = innerHeight - (r.top + scrollY) - below - head - weeks - 2;
  c.style.setProperty('--pl-row', `${Math.max(56, Math.min(150, Math.floor(avail / weeks)))}px`);
}

function renderTbl() {
  const { list } = filtered();
  const done = doneSet(), t = today();
  $('plView').innerHTML = `
    <div class="pl-tblhead"><b>${esc(st.user ? `${st.user} 님 할 일` : '전체 일정')}</b><span class="pl-count">${list.length}건</span></div>
    <div class="qs-table-wrap pl-tw"><table class="qs-table pl-t">
      <thead><tr><th class="c">✓</th><th>날짜</th><th class="c">D</th><th>일정</th><th>역할</th><th class="pl-hide-s">메모</th><th></th></tr></thead>
      <tbody>${list.length ? list.map((it) => {
        const d = it.kind === 'step' ? done.has(it.id) : it.done;
        const late = !d && (it.end || it.date) < t;
        return `<tr class="${d ? 'is-done' : ''}${late ? ' is-late' : ''}">
          <td class="c"><input type="checkbox" data-done="${esc(it.id)}" data-kind="${it.kind}"${d ? ' checked' : ''} aria-label="완료"></td>
          <td>${esc(it.displayDate)}${it.time ? ` <span class="qs-muted">${esc(it.time)}</span>` : ''}</td>
          <td class="c pl-dcol">${d ? '' : esc(dday(it.date))}</td>
          <td class="pl-title"><a href="#" data-open="${esc(it.id)}" data-kind="${it.kind}">${esc(it.shortTitle)}</a>${it.kind === 'step' ? ` <span class="qs-muted">${esc(it.stepLabel)}</span>` : ''}</td>
          <td>${it.roles.map(chip).join(' ')}</td>
          <td class="pl-hide-s pl-memo" title="${esc(it.memo || '')}">${esc(it.memo || '')}</td>
          <td class="c"><button type="button" class="pl-mini" ${it.kind === 'mine' ? 'data-edit' : 'data-sedit'}="${esc(it.id)}">수정</button></td></tr>`;
      }).join('') : '<tr><td colspan="7" class="pl-empty">일정 없음</td></tr>'}</tbody>
    </table></div>`;
}

function firmRows(arr, q) {
  return arr.filter((a) => !q || `${a.auditor} ${a.type} ${a.seq} ${[...a.lead, ...a.member, ...a.r1, ...a.r2, ...a.r_lead].join(' ')}`.toLowerCase().includes(q))
    .map((a) => `<tr><td class="pl-firm" title="${esc(a.auditor)}">${esc(a.auditor)}</td><td class="qs-muted">${esc(a.type)} ${a.seq}</td><td>${esc(a.lead.join(','))}</td><td>${esc(a.member.join(','))}</td><td>${esc(a.r1.join(','))}</td><td>${esc(a.r2.join(','))}</td><td>${esc(a.r_lead.join(','))}</td></tr>`).join('');
}
const FIRM_HEAD = '<thead><tr><th>감사인</th><th>구분</th><th>팀장</th><th>팀원</th><th>1차</th><th>2차</th><th>팀장검토</th></tr></thead>';

function renderAsg() {
  const q = st.q.trim().toLowerCase();
  if (!st.user) {   // 담당자 없이 — 전체 배정표 한 장
    const rows = firmRows(AUDITORS, q);
    const tps = TOPICS.filter((t) => !q || `${t.category} ${t.topic} ${t.person}`.toLowerCase().includes(q));
    $('plView').innerHTML = `<p class="qs-muted pl-tip">담당자를 고르면 그 사람 몫만 역할별로 보입니다.</p>
      <div class="qs-table-wrap pl-tw"><table class="qs-table pl-t">${FIRM_HEAD}<tbody>${rows || '<tr><td colspan="7" class="pl-empty">없음</td></tr>'}</tbody></table></div>
      <h3 class="pl-h">분류 주제 담당</h3>
      <div class="qs-table-wrap pl-tw"><table class="qs-table pl-t"><thead><tr><th>구분</th><th>주제</th><th>담당</th></tr></thead><tbody>${tps.map((t) => `<tr><td>${esc(t.category)}</td><td class="pl-firm">${esc(t.topic)}</td><td>${esc(t.person)}</td></tr>`).join('')}</tbody></table></div>`;
    return;
  }
  const prof = profile(st.user);
  const show = (r) => st.role === 'ALL' || st.role === r || (st.role === 'REV' && REVIEW.includes(r));
  const jump = { '팀장(조직)': 'step-2', '팀원(개별)': 'step-1', '1차검토': 'step-12', '2차검토': 'step-12', '팀장검토': 'step-13' };
  const cards = [];
  if (prof.topics.length && show('주제담당')) {
    const tps = prof.topics.filter((t) => !q || `${t.category} ${t.topic}`.toLowerCase().includes(q));
    cards.push(`<div class="pl-card pl-c-tp"><div class="pl-card-h">${chip('주제담당')}<b>${tps.length}건</b><a href="#" data-open="step-3" data-kind="step">1.6 상세 →</a></div>
      <ul class="pl-topics">${tps.map((t) => `<li><span class="qs-muted">[${esc(t.category)}]</span> ${esc(t.topic)}</li>`).join('')}</ul></div>`);
  }
  Object.entries(FIELD).forEach(([r, f]) => {
    if (!prof[f].length || !show(r)) return;
    const rows = firmRows(prof[f], q);
    const n = rows ? rows.split('<tr>').length - 1 : 0;
    cards.push(`<div class="pl-card"><div class="pl-card-h">${chip(r)}<b>${n}개사</b><a href="#" data-open="${jump[r]}" data-kind="step">일정 상세 →</a></div>
      <div class="pl-tw2"><table class="qs-table pl-t pl-t-s">${FIRM_HEAD}<tbody>${rows || '<tr><td colspan="7" class="pl-empty">없음</td></tr>'}</tbody></table></div></div>`);
  });
  $('plView').innerHTML = `<div class="pl-cards">${cards.join('') || '<p class="qs-muted">배정 항목 없음</p>'}</div>`;
}

function renderAll() { renderHead(); renderView(); aiosBtn(); }

/* ── 옆 창: 기본 일정 상세 · 내 일정 쓰기 ── */
function openSide(html) {
  $('plSide').innerHTML = html;
  $('plSide').hidden = false; $('plShade').hidden = false;
  requestAnimationFrame(() => $('plSide').classList.add('is-open'));
  $('plSide').querySelector('[autofocus]')?.focus();
}
function closeSide() {
  $('plSide').classList.remove('is-open');
  $('plSide').hidden = true; $('plShade').hidden = true;
}
const banner = (b) => `<div class="pl-ban pl-ban-${b.tone}"><b>${b.title}</b>${b.lines.map((l) => `<p>• ${l}</p>`).join('')}${b.table ? `<table class="pl-ntab"><thead><tr>${b.table.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.table.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}</div>`;

function openStep(id) {
  const base = stepOf(id);
  if (!base) return;
  const prof = st.user ? profile(st.user) : null;
  const mineR = new Set(prof ? base.applicableRoles.filter((r) => prof.roles.has(r)) : []);
  const done = doneSet().has(id);
  // 역할별 할 일 — 이 일정의 모든 역할(내 역할은 위·강조, 나머지는 흐리게)
  const order = [...base.applicableRoles].sort((a, b) => mineR.has(b) - mineR.has(a));
  const todo = order.map((r) => `<tr class="${mineR.has(r) ? 'is-me' : prof ? 'is-other' : ''}"><th>${chip(r)}${mineR.has(r) ? '<em>내 역할</em>' : ''}</th>
    <td>${(base.roleInstructions[r] || []).map((x) => `<p>${esc(x)}</p>`).join('')}</td></tr>`).join('');
  // 내 배정 — 역할마다 감사인 이름만 한 줄(마우스 오버로 팀 구성)
  const asg = prof ? [...mineR].map((r) => {
    if (r === '주제담당') return prof.topics.length ? `<div class="pl-asg"><span>${chip(r)}</span><span>${prof.topics.map((t) => `<i title="${esc(t.category)}">${esc(t.topic)}</i>`).join('')}</span></div>` : '';
    const arr = FIELD[r] ? prof[FIELD[r]] : [];
    return arr.length ? `<div class="pl-asg"><span>${chip(r)}<b>${arr.length}</b></span><span>${arr.map((a) => `<i title="${esc(`${a.type} ${a.seq} · 팀장 ${a.lead.join(',')} · 팀원 ${a.member.join(',')} · 1차 ${a.r1.join(',')} · 2차 ${a.r2.join(',')} · 팀장검토 ${a.r_lead.join(',')}`)}">${esc(a.auditor.replace(/공인회계사감사반/, '감사반'))}</i>`).join('')}</span></div>` : '';
  }).join('') : '';
  const note = base.specialBanner && BANNERS[base.specialBanner];
  openSide(`
    <div class="pl-side-h"><div><span class="pl-step">${esc(base.stepLabel)}</span> <b class="pl-when">${esc(base.displayDate)}</b> <span class="pl-dd pl-dd-s">${esc(dday(base.date))}</span>
      <h3 id="plSideT">${esc(base.shortTitle)}</h3></div>
      <button type="button" class="pl-x" data-close aria-label="닫기">✕</button></div>
    <div class="pl-side-b">
      ${base.edited ? '<p class="pl-edited">이 브라우저에서 고친 일정입니다 — 다른 사람 화면은 그대로</p>' : ''}
      <dl class="pl-facts">
        ${base.memo ? `<dt>메모</dt><dd class="pl-memo2">${esc(base.memo)}</dd>` : ''}
        ${base.docs ? `<dt>작성 문서</dt><dd>${base.docs.map((d) => `<span class="pl-doc">${esc(d)}</span>`).join('')}</dd>` : ''}
        ${note ? `<dt>참고</dt><dd class="pl-note">${esc(note.title)}</dd>` : ''}
      </dl>
      <h4>역할별 할 일${prof ? ` <span class="qs-muted">— ${esc(st.user)}</span>` : ''}</h4>
      <table class="pl-todo"><tbody>${todo}</tbody></table>
      ${asg ? `<h4>내 배정</h4>${asg}` : ''}
    </div>
    <div class="pl-side-f">${st.user ? `<label><input type="checkbox" data-done="${esc(id)}" data-kind="step"${done ? ' checked' : ''}> 완료 표시</label>` : '<span class="qs-muted">담당자를 고르면 내 역할·배정·완료 표시가 보입니다</span>'}
      <span class="qs-grow"></span><button type="button" class="qs-btn pl-sm" data-sedit="${esc(id)}">수정·삭제</button><button type="button" class="qs-btn pl-sm" data-add="${base.date}">이 날 내 일정 +</button><button type="button" class="qs-btn pl-sm" data-close>닫기</button></div>`);
}

/* 기본 일정 고치기·지우기 — 이 브라우저에만(사용자 지정 2026-12-03). 바뀐 칸만 over 에 적고, 원래대로 되돌릴 수 있다 */
function openStepEdit(id) {
  const b = STEPS.find((x) => x.id === id), e = stepOf(id);
  if (!b) return;
  openSide(`
    <form id="plStepForm" class="pl-form" autocomplete="off" data-sid="${esc(id)}">
      <div class="pl-side-h"><div><span class="pl-step">${esc(b.stepLabel)}</span> <span class="qs-muted">기본 일정 수정 — 이 브라우저에만 저장, 다른 사람 화면은 그대로</span>
        <h3 id="plSideT">${esc(e.shortTitle)}</h3></div><button type="button" class="pl-x" data-close aria-label="닫기">✕</button></div>
      <div class="pl-side-b">
        <label>제목 <input name="shortTitle" class="qs-input" maxlength="60" required value="${esc(e.shortTitle)}" autofocus></label>
        <div class="pl-row2"><label>날짜 <input name="date" type="date" class="qs-input" required value="${esc(e.date)}"></label>
          <label>끝나는 날 <input name="end" type="date" class="qs-input" value="${esc(e.end || '')}"></label></div>
        <label>작성 문서 <small>쉼표로 나눔</small><input name="docs" class="qs-input" maxlength="300" value="${esc((e.docs || []).join(', '))}"></label>
        ${b.applicableRoles.map((r) => `<label>${chip(r)} 할 일 <small>한 줄에 하나</small><textarea name="ri:${esc(r)}" class="qs-input" rows="3" maxlength="1500">${esc((e.roleInstructions[r] || []).join('\n'))}</textarea></label>`).join('')}
        <label>메모 <textarea name="memo" class="qs-input" rows="2" maxlength="1000">${esc(e.memo || '')}</textarea></label>
        <p id="plFormMsg" class="pl-msg" role="alert"></p>
      </div>
      <div class="pl-side-f"><button type="button" class="qs-btn pl-del" data-shide="${esc(id)}" title="이 브라우저에서만 숨김 — ⋯ 메뉴에서 되살릴 수 있음">삭제</button>
        ${e.edited ? `<button type="button" class="qs-btn" data-sreset="${esc(id)}">원래대로</button>` : ''}<span class="qs-grow"></span>
        <button type="button" class="qs-btn" data-close>취소</button><button type="submit" class="qs-btn qs-primary">저장</button></div>
    </form>`);
}

function saveStepForm(f) {
  const id = f.dataset.sid, b = STEPS.find((x) => x.id === id);
  const v = new FormData(f), g = (k) => String(v.get(k) || '').trim();
  const msg = (t) => { $('plFormMsg').textContent = t; };
  const date = g('date'), end = g('end');
  if (!g('shortTitle')) return msg('제목을 적어 주세요.');
  if (!okDate(date)) return msg('날짜를 골라 주세요.');
  if (end && (!okDate(end) || end < date)) return msg('끝나는 날이 시작 날보다 앞입니다.');
  const o = {};
  const want = { shortTitle: g('shortTitle'), date, end: end > date ? end : '', memo: g('memo'),
    docs: g('docs').split(/\s*[,，]\s*/).filter(Boolean) };
  if (want.shortTitle !== b.shortTitle) o.shortTitle = want.shortTitle;
  if (want.date !== b.date) o.date = want.date;
  if (want.end !== (b.end || '')) o.end = want.end;
  if (want.memo) o.memo = want.memo;
  if (want.docs.join('|') !== (b.docs || []).join('|')) o.docs = want.docs;
  b.applicableRoles.forEach((r) => {
    const lines = String(v.get(`ri:${r}`) || '').split('\n').map((x) => x.trim()).filter(Boolean);
    if (lines.join('|') !== (b.roleInstructions[r] || []).join('|')) (o.roleInstructions ||= {})[r] = lines;
  });
  if (Object.keys(o).length) db.over[id] = o; else delete db.over[id];
  if (!save()) return;
  st.ym = date.slice(0, 7);
  renderAll(); openStep(id); toast(Object.keys(o).length ? '일정을 고쳤습니다(이 브라우저에만)' : '원래 일정 그대로입니다');
}

function openMine(id, date) {
  const e = db.mine.find((x) => x.id === id) || aiosList().find((x) => x.id === id) || { id: '', date: date || (st.ym && !today().startsWith(st.ym) ? `${st.ym}-01` : today()), end: '', time: '', title: '', memo: '', done: false };
  openSide(`
    <form id="plForm" class="pl-form" autocomplete="off">
      <div class="pl-side-h"><div><span class="pl-step pl-c-mine">${MINE}</span> <span class="qs-muted">${e.aios ? 'AIOS.html 에서 읽은 일정 — 고치면 내 일정으로 따로 저장' : '이 브라우저에만 저장 — 다른 사람에게 보이지 않음'}</span>
        <h3 id="plSideT">${e.id ? '내 일정 수정' : '내 일정 추가'}</h3></div><button type="button" class="pl-x" data-close aria-label="닫기">✕</button></div>
      <div class="pl-side-b">
        <label>제목 <input name="title" class="qs-input" maxlength="80" required value="${esc(e.title)}" autofocus placeholder="예: 나우회계법인 심의안 초안 마감"></label>
        <div class="pl-row2"><label>날짜 <input name="date" type="date" class="qs-input" required value="${esc(e.date)}"></label>
          <label>끝나는 날 <input name="end" type="date" class="qs-input" value="${esc(e.end || '')}"></label></div>
        <label>시간 <input name="time" type="time" class="qs-input" value="${esc(e.time || '')}"></label>
        <label>메모 <textarea name="memo" class="qs-input" rows="4" maxlength="1000">${esc(e.memo || '')}</textarea></label>
        ${e.id ? `<label class="pl-chk"><input name="done" type="checkbox"${e.done ? ' checked' : ''}> 완료</label>` : ''}
        <p id="plFormMsg" class="pl-msg" role="alert"></p>
      </div>
      <div class="pl-side-f">${e.id ? `<button type="button" class="qs-btn pl-del" data-del="${esc(e.id)}">삭제</button>` : ''}<span class="qs-grow"></span>
        <button type="button" class="qs-btn" data-close>취소</button><button type="submit" class="qs-btn qs-primary">저장</button></div>
      <input type="hidden" name="mid" value="${esc(e.id)}">
    </form>`);
}

function saveForm(f) {
  const v = Object.fromEntries(new FormData(f));
  const title = String(v.title || '').trim(), date = v.date, end = v.end || '';
  const msg = (t) => { $('plFormMsg').textContent = t; };
  if (!title) return msg('제목을 적어 주세요.');
  if (!okDate(date)) return msg('날짜를 골라 주세요.');
  if (end && (!okDate(end) || end < date)) return msg('끝나는 날이 시작 날보다 앞입니다.');
  if (String(v.mid || '').startsWith('a:')) { db.aiosHide.push(v.mid.slice(2)); v.mid = ''; }   // AIOS 일정을 고치면 → 내 일정으로 옮김
  const rec = { id: v.mid || `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date, end: end && end > date ? end : '', time: v.time || '', title, memo: String(v.memo || '').trim(), done: !!v.done, at: new Date().toISOString() };
  const i = db.mine.findIndex((x) => x.id === rec.id);
  if (i >= 0) db.mine[i] = rec; else db.mine.push(rec);
  if (!save()) return;
  st.ym = date.slice(0, 7);
  closeSide(); renderAll(); toast(i >= 0 ? '내 일정을 고쳤습니다' : '내 일정을 더했습니다');
}

/* ── 내 일정 가져오기(AIOS.html 등) — 파일은 이 브라우저 안에서만 읽고 어디에도 보내지 않는다(2026-12-03 사용자 지정) ──
   읽는 모양: ① 「4일(금) 제목」 목록(+ 「26년 12월」 머리) ② 스크립트 속 {date:'2026-12-04', title:'…'} · {'2026-12-04': '…'} ③ 2026-12-04 / 2026.12.4 가 든 줄 ④ .ics */
let impCands = [], impOlds = [];
/* 같은 일인지 — 띄어쓰기·기호 빼고 두 글자씩 절반 넘게 겹치면(「양정소위 안건배포」≈「안건 배포」, 「양정위원회(2시)」≈「양정위(2시)」) */
const sig = (t) => { const x = String(t).toLowerCase().replace(/[\s\p{P}\p{S}]/gu, ''); const b = new Set(); for (let i = 0; i < x.length - 1; i += 1) b.add(x.slice(i, i + 2)); return b; };
const like = (a, b) => { const A = sig(a), B = sig(b); if (!A.size || !B.size) return a === b; let n = 0; A.forEach((x) => { if (B.has(x)) n += 1; }); return n / Math.min(A.size, B.size) >= 0.5; };
const HOLI_RE = /^(신정|설|설날|설연휴|구정|추석|추석연휴|한가위|삼일절|3[·.]?1절|어린이날|현충일|광복절|개천절|한글날|성탄절|크리스마스|기독탄신일|부처님오신날|석가탄신일|근로자의날|노동절|제헌절|국군의날|(대통령|국회의원|전국동시지방|지방)선거(일)?|선거일|임시공휴일|대체공휴일|대체휴일|대체휴무)(\(.*\))?$/;
const HOLI = { test: (t) => HOLI_RE.test(String(t || '').replace(/\s+/g, '')) };   // 공휴일(띄어쓰기 무시) — 일정으로 안 가져오고 휴일 표시에만
const WDS = '일월화수목금토';
const unq = (x) => x.replace(/^["'`]|["'`]$/g, '').replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, ' ').replace(/\\(.)/g, '$1');
const iso = (y, m, d) => { const t = new Date(y, m - 1, d); return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d ? ymd(t) : ''; };
const yy = (y) => (Number(y) < 100 ? 2000 + Number(y) : Number(y));

function fromIcs(txt) {
  const out = [];
  txt.replace(/\r?\n[ \t]/g, '').split(/BEGIN:VEVENT/).slice(1).forEach((b) => {
    const g = (k) => (b.match(new RegExp(`^${k}[^:\\n]*:(.*)$`, 'm')) || [])[1] || '';
    const ds = g('DTSTART').match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/), de = g('DTEND').match(/(\d{4})(\d{2})(\d{2})(T)?/);
    if (!ds) return;
    const date = iso(+ds[1], +ds[2], +ds[3]);
    let end = '';
    if (de) { const e = new Date(+de[1], +de[2] - 1, +de[3]); if (!de[4]) e.setDate(e.getDate() - 1); end = ymd(e) > date ? ymd(e) : ''; }
    out.push({ date, end, time: ds[4] ? `${ds[4]}:${ds[5]}` : '', title: g('SUMMARY').replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim() });
  });
  return out;
}

function fromScripts(src) {
  const out = [];
  const TITLE = /\b(?:title|text|name|label|summary|content|subject|memo|desc|event|task)\b["']?\s*:\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/;
  // {date:'2026-12-04', title:'…', end:'…', time:'…'}
  const re2 = /\{[^{}]{0,600}?\b(?:date|start|day|when|dt|startDate)\b["']?\s*:\s*["'](\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?[^"']*["'][^{}]{0,600}?\}/g;
  let m;
  while ((m = re2.exec(src))) {
    const t = m[0].match(TITLE);
    if (!t) continue;
    const e = m[0].match(/\b(?:end|endDate|to|until)\b["']?\s*:\s*["'](\d{4})-(\d{1,2})-(\d{1,2})/), tm = m[0].match(/\btime\b["']?\s*:\s*["'](\d{1,2}:\d{2})/);
    out.push({ date: iso(+m[1], +m[2], +m[3]), end: e ? iso(+e[1], +e[2], +e[3]) : '', time: tm ? tm[1].padStart(5, '0') : (m[4] ? `${m[4].padStart(2, '0')}:${m[5]}` : ''), title: unq(t[2]) });
  }
  // {'2026-12-04': '제목'} · ['a','b'] · {title:…}
  const re1 = /["'](\d{4})-(\d{2})-(\d{2})["']\s*:\s*(\[[^\]]{0,800}\]|"(?:\\.|[^"\\\n]){1,160}"|'(?:\\.|[^'\\\n]){1,160}'|\{[^{}]{0,600}\})/g;
  while ((m = re1.exec(src))) {
    const date = iso(+m[1], +m[2], +m[3]), v = m[4];
    if (v[0] === '[') (v.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g) || []).forEach((x) => out.push({ date, end: '', time: '', title: unq(x) }));
    else if (v[0] === '{') { const t = v.match(TITLE); if (t) out.push({ date, end: '', time: '', title: unq(t[2]) }); }
    else out.push({ date, end: '', time: '', title: unq(v) });
  }
  return out;
}

function fromText(txt, base) {
  const out = [];
  const head = txt.match(/(\d{2,4})\s*년\s*(\d{1,2})\s*월/);
  let [by, bm] = base ? base.split('-').map(Number) : [0, 0];
  if (head && !base) { by = yy(head[1]); bm = +head[2]; }
  // 「4일(금) 제목」 — 다음 「N일(요)」 또는 줄 끝까지가 제목
  const lines = txt.split(/\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const flat = lines.join('\n');
  const tok = /(\d{1,2})\s*일\s*\(([일월화수목금토])\)/g;
  const hits = [...flat.matchAll(tok)];
  if (by && bm) hits.forEach((h, i) => {
    const restAll = flat.slice(h.index + h[0].length, i + 1 < hits.length ? hits[i + 1].index : undefined);
    const parts = restAll.split('\n').map((x) => x.trim());
    const title = (parts[0] || parts.find(Boolean) || '').slice(0, 80);
    const date = iso(by, bm, +h[1]);
    if (!date || !title) return;
    out.push({ date, end: '', time: (title.match(/(\d{1,2}):(\d{2})/) || [])[0] || '', title, warn: WDS[parse(date).getDay()] !== h[2] ? '요일 안 맞음' : '' });
  });
  // 날짜가 든 줄(2026-12-04 · 2026.12.4 · 2026/12/4)
  lines.forEach((l) => {
    const d = l.match(/(20\d{2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?/);
    if (!d) return;
    const title = l.replace(d[0], '').replace(/^[\s\-*•·|:]+|\[[ xX]\]|📅|⏳|🛫|✅/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (title && !/^\(?[일월화수목금토]\)?$/.test(title)) out.push({ date: iso(+d[1], +d[2], +d[3]), end: '', time: '', title });
  });
  return { out, base: by && bm ? `${by}-${pad(bm)}` : '' };
}

function htmlText(html) {
  const d = new DOMParser().parseFromString(html, 'text/html');   // 스크립트는 돌리지 않는다(글만 읽음)
  d.querySelectorAll('script,style,noscript,template,svg').forEach((e) => e.remove());
  d.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  d.body?.querySelectorAll('*').forEach((e) => { if (/^(DIV|P|LI|TR|TD|TH|H\d|SECTION|ARTICLE|HEADER|FOOTER|UL|OL|TABLE|BUTTON)$/.test(e.tagName)) e.append('\n'); });
  return d.body ? d.body.textContent : '';
}

function impShow(list, base, from) {
  const seen = new Set(), have = new Set(db.mine.map((e) => `${e.date}|${e.title}`));
  const nHol = keepHol(list);
  impCands = list.filter((c) => c.date && c.title && !HOLI.test(c.title)).map((c) => ({ ...c, title: c.title.replace(/\s+/g, ' ').trim().slice(0, 80) }))
    .filter((c) => { const k = `${c.date}|${c.title}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => ({ ...c, state: have.has(`${c.date}|${c.title}`) ? '이미 있음' : HOLI.test(c.title) || HOLIDAYS[c.date] === c.title ? '휴일' : c.warn || '' }));
  if (base) $('plImpBase').value = base;
  $('plImpOut').innerHTML = impCands.length ? `
    <div class="pl-imp-h"><b>${impCands.length}건</b> 찾음 <span class="qs-muted">(${esc(from)}${nHol ? ` · 공휴일 ${nHol}건은 빼고 캘린더 휴일 표시에만` : ''})</span><span class="qs-grow"></span>
      <button type="button" class="pl-mini" data-impall="1">모두</button><button type="button" class="pl-mini" data-impall="0">없음</button></div>
    <div class="pl-imp-w"><table class="qs-table pl-imp-t"><tbody>${impCands.map((c, i) => `<tr class="${c.state ? 'is-dim' : ''}">
      <td class="c"><input type="checkbox" data-ci="${i}"${c.state === '' || c.state === '요일 안 맞음' ? ' checked' : ''} aria-label="가져오기"></td>
      <td>${esc(range(c.date, c.end))}</td><td class="pl-firm" title="${esc(c.title)}">${esc(c.time && !c.title.includes(c.time) ? `${c.time} ` : '')}${esc(c.title)}</td><td class="qs-muted">${esc(c.state)}</td></tr>`).join('')}</tbody></table></div>`
    + oldsHtml()
    : '<p class="pl-msg">일정을 찾지 못했습니다. AIOS 화면 아래 일정 목록(예: 「4일(금) 건강검진」)을 복사해 아래 칸에 붙여넣고 [읽기]를 눌러 보세요.</p>';
  impCount();
}
/* 새로 가져오는 일과 같은 일인데 날짜·이름이 다른 기존 내 일정·AIOS 일정(앞뒤 3주 안) — 지울 후보(사용자 지정 2026-12-03: 옛 일정은 지우고 새 내역으로) */
function findOlds() {
  if (!impCands.length) return [];
  const keys = new Set(impCands.map((c) => `${c.date}|${c.title}`));
  const ds = impCands.map((c) => c.date).sort();
  const lo = new Date(parse(ds[0])); lo.setDate(lo.getDate() - 21);
  const hi = new Date(parse(ds[ds.length - 1])); hi.setDate(hi.getDate() + 21);
  return [...db.mine.map((e) => ({ ...e, from: '내 일정' })), ...aiosList().map((e) => ({ ...e, from: 'AIOS' }))]
    .filter((e) => e.date >= ymd(lo) && e.date <= ymd(hi) && !keys.has(`${e.date}|${e.title}`) && impCands.some((c) => like(c.title, e.title)))
    .sort((a, b) => a.date.localeCompare(b.date));
}
function oldsHtml() {
  impOlds = findOlds();
  if (!impOlds.length) return '';
  return `<div class="pl-imp-h pl-imp-old"><b>바꾸며 지울 기존 일정 ${impOlds.length}건</b> <span class="qs-muted">— 같은 일인데 날짜·이름이 다른 것(체크한 것만 지움)</span></div>
    <div class="pl-imp-w"><table class="qs-table pl-imp-t"><tbody>${impOlds.map((e, i) => `<tr>
      <td class="c"><input type="checkbox" data-oi="${i}" checked aria-label="지우기"></td><td>${esc(range(e.date, e.end))}</td>
      <td class="pl-firm pl-strike" title="${esc(e.title)}">${esc(e.title)}</td><td class="qs-muted">${esc(e.from)}</td></tr>`).join('')}</tbody></table></div>`;
}
function keepHol(list) {   // 공휴일 → db.hol(같은 날은 덮어씀), 건수
  let n = 0;
  list.forEach((c) => { if (c.date && HOLI.test(c.title)) { db.hol[c.date] = c.title.replace(/\s+/g, ' ').trim(); n += 1; } });
  if (n) save();
  return n;
}
function impCount() {
  const n = pane.querySelectorAll('.pl-imp-t input[data-ci]:checked').length;
  const b = pane.querySelector('[data-impgo]');
  const o = pane.querySelectorAll('.pl-imp-t input[data-oi]:checked').length;
  if (b) { b.disabled = !n && !o; b.textContent = `고른 ${n}건 가져오기${o ? ` · 옛 일정 ${o}건 지우기` : ''}`; }
}
async function impFile(f) {
  if (f.size > 30 * 1024 * 1024) { toast('30MB 이하 파일만 읽습니다'); return; }
  const { list, base } = parseAny(f.name, await f.text());
  impShow(list, base || $('plImpBase').value, f.name);
}
function parseAny(name, txt) {
  if (/\.ics$/i.test(name) || /BEGIN:VCALENDAR/.test(txt)) return { list: fromIcs(txt), base: '' };
  if (/<html|<body|<div|<script/i.test(txt)) {
    const t = fromText(htmlText(txt), '');
    const sc = fromScripts(txt);
    const list = [...sc, ...t.out.filter((x) => !sc.length || x.warn !== undefined)];
    return { list: list.length ? list : t.out, base: t.base };
  }
  const t = fromText(txt, '');
  return { list: t.out, base: t.base };
}

/* ── AIOS 연결 — 한 번 고르면 브라우저가 그 파일을 기억(IndexedDB), 다음부터 탭을 열 때·돌아올 때·5분마다 저절로 다시 읽는다.
   웹 페이지는 정해진 경로(C:\…)를 스스로 열 수 없어 처음 한 번은 사용자가 골라야 한다. 파일 이름·일정은 이 브라우저에만 */
const idb = (mode, fn) => new Promise((res, rej) => {
  const r = indexedDB.open('qcPlan', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('h');
  r.onerror = () => rej(r.error);
  r.onsuccess = () => { try { const tx = r.result.transaction('h', mode); const q = fn(tx.objectStore('h')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); } catch (e) { rej(e); } };
});
const getH = () => idb('readonly', (o) => o.get('aios')).catch(() => null);
let aiosState = '';   // '' 연결 안 함 · ok · ask(권한 다시) · gone(파일 없음)
async function aiosRead(h, quiet) {
  try {
    const f = await h.getFile();
    if (db.aios && db.aios.mod === f.lastModified && db.aios.name === f.name) { aiosState = 'ok'; aiosBtn(); return; }
    const { list } = parseAny(f.name, await f.text());
    const seen = new Set();
    const clean = list.filter((c) => c.date && c.title).map((c) => ({ date: c.date, end: c.end && c.end > c.date ? c.end : '', time: c.time || '', title: c.title.replace(/\s+/g, ' ').trim().slice(0, 80) }))
      .filter((c) => !HOLI.test(c.title) && HOLIDAYS[c.date] !== c.title && !seen.has(aKey(c)) && seen.add(aKey(c)));
    keepHol(list);
    if (!clean.length) { aiosState = 'ok'; aiosBtn(); if (!quiet) toast(`${f.name} 에서 일정을 찾지 못했습니다 — [가져오기]의 붙여넣기를 써 보세요`); return; }
    db.aios = { name: f.name, mod: f.lastModified, at: new Date().toISOString(), list: clean };
    save(); aiosState = 'ok'; renderAll();
    if (!quiet) toast(`${f.name} 일정 ${clean.length}건을 읽었습니다(이 브라우저에만)`);
  } catch { aiosState = 'gone'; aiosBtn(); if (!quiet) toast('AIOS 파일을 읽지 못했습니다 — 옮겼거나 지웠으면 다시 연결해 주세요'); }
}
async function aiosAuto() {   // 사용자 동작 없이 — 이미 허용된 때만
  const h = await getH();
  if (!h) { aiosState = ''; aiosBtn(); return; }
  let p = 'prompt';
  try { p = await h.queryPermission({ mode: 'read' }); } catch { /* 예전 브라우저 */ }
  if (p === 'granted') await aiosRead(h, true); else { aiosState = 'ask'; aiosBtn(); }
}
async function aiosClick() {   // 단추 — 연결 · 권한 다시 · 새로 읽기
  let h = await getH();
  if (h) {
    try { if ((await h.requestPermission({ mode: 'read' })) === 'granted') { await aiosRead(h, false); return; } } catch { /* 아래에서 새로 고름 */ }
  }
  if (!window.showOpenFilePicker) { $('plAiosFile').click(); return; }   // 지원 안 하는 브라우저 — 이번 한 번만 읽음
  try {
    [h] = await window.showOpenFilePicker({ id: 'qcPlanAios', startIn: h || 'downloads', multiple: false,   // 연결했던 파일 폴더(예: ObsidianVault), 처음이면 다운로드 폴더
      types: [{ description: 'AIOS·캘린더', accept: { 'text/html': ['.html', '.htm'], 'text/calendar': ['.ics'], 'text/plain': ['.md', '.txt'] } }] });
  } catch { return; }   // 취소
  await idb('readwrite', (o) => o.put(h, 'aios')).catch(() => toast('이 브라우저는 파일 연결을 기억하지 못합니다 — 이번만 읽습니다'));
  if (db.aios && db.aios.name !== h.name) { db.aiosHide = []; db.aiosDone = []; }
  db.aios = db.aios && db.aios.name === h.name ? { ...db.aios, mod: 0 } : null;
  await aiosRead(h, false);
}
async function aiosUnlink() {
  await idb('readwrite', (o) => o.delete('aios')).catch(() => {});
  db.aios = null; db.aiosHide = []; db.aiosDone = []; save(); aiosState = ''; renderAll(); toast('AIOS 연결을 끊고 읽은 일정을 지웠습니다');
}
function aiosBtn() {
  const b = $('plAios');
  if (!b) return;
  const n = db.aios ? db.aios.list.length : 0, when = db.aios ? new Date(db.aios.at) : null;
  const at = when ? `${when.getMonth() + 1}/${when.getDate()} ${pad(when.getHours())}:${pad(when.getMinutes())}` : '';
  b.classList.toggle('is-ask', aiosState === 'ask' || aiosState === 'gone');
  b.textContent = aiosState === 'ok' ? `AIOS ✓ ${n}건` : aiosState === 'ask' ? 'AIOS 새로 읽기' : aiosState === 'gone' ? 'AIOS 다시 연결' : db.aios ? `AIOS ${n}건` : 'AIOS 연결';
  b.title = aiosState === '' && !db.aios ? '내 AIOS.html(Obsidian 캘린더)을 한 번 고르면 다음부터 저절로 읽어 내 일정에 보입니다 — 이 PC 브라우저에만'
    : `${db.aios ? `${db.aios.name} · ${n}건 · ${at} 읽음` : ''}${aiosState === 'ask' ? ' — 눌러서 읽기 허용(「방문할 때마다 허용」을 고르면 다음부터 저절로)' : ' — 누르면 지금 다시 읽기'}`;
  const u = $('plAiosOff'); if (u) u.hidden = !db.aios && aiosState === '';
}
function impText(txt, from) {
  const base = $('plImpBase').value;
  const hasHead = /(\d{2,4})\s*년\s*(\d{1,2})\s*월/.test(txt);
  const t = /BEGIN:VCALENDAR/.test(txt) ? { out: fromIcs(txt), base: '' } : fromText(txt, hasHead ? '' : base);
  impShow(t.out, t.base, from === 'paste' ? '붙여넣은 글' : from);
}
function impGo() {
  const pick = [...pane.querySelectorAll('.pl-imp-t input[data-ci]:checked')].map((x) => impCands[+x.dataset.ci]);
  const drop = [...pane.querySelectorAll('.pl-imp-t input[data-oi]:checked')].map((x) => impOlds[+x.dataset.oi]);
  drop.forEach((e) => { if (e.aios) db.aiosHide.push(aKey(e)); else db.mine = db.mine.filter((x) => x.id !== e.id); });
  const have = new Set(db.mine.map((e) => `${e.date}|${e.title}`));
  const add = pick.filter((c) => !have.has(`${c.date}|${c.title}`)).map((c) => ({ id: `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, date: c.date, end: c.end && c.end > c.date ? c.end : '', time: c.time || '', title: c.title, memo: '', done: false, src: 'AIOS', at: new Date().toISOString() }));
  db.mine.push(...add);
  if (!save()) return;
  closeSide(); renderAll(); toast(`내 일정 ${add.length}건을 가져왔습니다${drop.length ? ` · 옛 일정 ${drop.length}건 지움` : ''}(이 브라우저에만)`);
}
function openImport() {
  impCands = [];
  openSide(`<div class="pl-side-h"><div><span class="pl-step pl-c-mine">${MINE}</span> <span class="qs-muted">파일은 이 PC 브라우저 안에서만 읽습니다 — 서버·홈페이지로 보내지 않음</span>
      <h3 id="plSideT">내 일정 가져오기</h3></div><button type="button" class="pl-x" data-close aria-label="닫기">✕</button></div>
    <div class="pl-side-b pl-form">
      <label>① 파일 고르기 <small>AIOS.html · 캘린더(.ics) · 메모(.md·.txt)</small>
        <input id="plImpFile" type="file" class="qs-input" accept=".html,.htm,.ics,.md,.txt,text/html,text/calendar,text/plain"></label>
      <label>② 또는 붙여넣기 <small>AIOS 캘린더 아래 일정 목록을 복사해서</small>
        <textarea id="plImpText" class="qs-input" rows="4" placeholder="26년 12월&#10;4일(금) [건강검진] => 용산&#10;7일(월) 답변서 기한"></textarea></label>
      <div class="pl-imp-row"><label>기준 연월 <small>「4일(금)」처럼 달이 없을 때</small><input id="plImpBase" type="month" class="qs-input" value="${esc(st.ym || today().slice(0, 7))}"></label>
        <button type="button" class="qs-btn" data-impread>읽기</button></div>
      <div id="plImpOut"></div>
      <p class="qs-muted pl-imp-tip">휴일·이미 있는 일정은 빼고 체크됩니다. 다시 가져와도 같은 날·같은 제목은 겹치지 않습니다.</p>
    </div>
    <div class="pl-side-f"><span class="qs-grow"></span><button type="button" class="qs-btn" data-close>닫기</button><button type="button" class="qs-btn qs-primary" data-impgo disabled>고른 0건 가져오기</button></div>`);
}

function openNotice() {
  openSide(`<div class="pl-side-h"><div><h3 id="plSideT">핵심 공지 요약</h3></div><button type="button" class="pl-x" data-close aria-label="닫기">✕</button></div>
    <div class="pl-side-b">${NOTICE.map((n) => `${banner(n)}${n.step ? `<p class="pl-r"><a href="#" data-open="${n.step}" data-kind="step">관련 일정 →</a></p>` : ''}`).join('')}</div>
    <div class="pl-side-f"><span class="qs-grow"></span><button type="button" class="qs-btn" data-close>닫기</button></div>`);
}

/* ── 담당자 ── */
function setUser(name, quiet) {
  name = (name || '').trim();
  if (name && !PEOPLE.includes(name)) { const p = PEOPLE.find((x) => x.includes(name)); if (!p) { toast(`상근 ${PEOPLE.length}명 목록에서 골라 주세요`); $('plWho').value = st.user; return; } name = p; }
  st.user = name; st.role = 'ALL';
  db.me = name; save();
  try { const u = new URL(location.href); if (name) u.searchParams.set('user', name); else u.searchParams.delete('user'); history.replaceState(history.state, '', u); } catch { /* 주소 못 바꿔도 화면은 돈다 */ }
  if (!quiet) renderAll();
}

/* ── 백업(옮길 때만) ── */
function exportMine() {
  const blob = new Blob([JSON.stringify({ kind: 'qcPlan', v: 1, saved: new Date().toISOString(), mine: db.mine, done: db.done, over: db.over }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `품감업무일정_내일정_${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function importMine(file) {
  try {
    const o = JSON.parse(await file.text());
    if (o.kind !== 'qcPlan' || !Array.isArray(o.mine)) throw new Error('형식');
    const have = new Set(db.mine.map((e) => e.id));
    const add = o.mine.filter((e) => e && okDate(e.date) && e.title && !have.has(e.id)).map((e) => ({ id: String(e.id || `m${Math.random().toString(36).slice(2)}`), date: e.date, end: okDate(e.end) && e.end > e.date ? e.end : '', time: /^\d{2}:\d{2}$/.test(e.time || '') ? e.time : '', title: String(e.title).slice(0, 80), memo: String(e.memo || '').slice(0, 1000), done: !!e.done, at: e.at || '' }));
    db.mine.push(...add);
    if (o.over && typeof o.over === 'object') Object.entries(o.over).forEach(([k, x]) => { if (STEPS.some((st0) => st0.id === k) && x && typeof x === 'object') db.over[k] = x; });
    if (o.done && typeof o.done === 'object') Object.entries(o.done).forEach(([k, arr]) => { if (Array.isArray(arr)) db.done[k] = [...new Set([...(db.done[k] || []), ...arr.map(String)])]; });
    save(); renderAll(); toast(`내 일정 ${add.length}건을 불러왔습니다`);
  } catch { toast('품감업무일정 백업 파일이 아닙니다'); }
}

let toastT;
function toast(t) { const el = $('plToast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2400); }

/* ── 이벤트(한 곳에서) ── */
function wire() {
  $('plWho').addEventListener('change', (e) => setUser(e.target.value));
  $('plWho').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); setUser(e.target.value); } });
  $('plQ').addEventListener('input', (e) => { st.q = e.target.value; renderView(); });
  $('plNoticeBtn').addEventListener('click', openNotice);
  $('plAdd').addEventListener('click', () => openMine('', ''));
  $('plImp').addEventListener('click', openImport);
  $('plAios').addEventListener('click', aiosClick);
  $('plRefresh').addEventListener('click', async () => {
    load();
    const h = await getH();
    if (h) {
      let ok = false;
      try { ok = (await h.requestPermission({ mode: 'read' })) === 'granted'; } catch { /* 예전 브라우저 */ }
      if (ok) { if (db.aios) db.aios.mod = 0; await aiosRead(h, true); }
    }
    renderAll(); toast(h ? `새로 고쳤습니다${db.aios ? ` — AIOS ${db.aios.list.length}건` : ''}` : '새로 고쳤습니다');
  });
  $('plAiosOff').addEventListener('click', () => { pane.querySelector('.pl-more').open = false; aiosUnlink(); });
  $('plAiosFile').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await aiosRead({ name: f.name, getFile: async () => f }, false); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') aiosAuto(); });
  setInterval(() => { if (document.visibilityState === 'visible' && aiosState === 'ok') aiosAuto(); }, 5 * 60 * 1000);
  $('plShade').addEventListener('click', closeSide);
  $('plReset').addEventListener('click', () => { st.q = ''; st.role = 'ALL'; $('plQ').value = ''; renderAll(); });
  $('plLink').addEventListener('click', async () => {
    const u = new URL(location.href); if (st.user) u.searchParams.set('user', st.user); u.hash = 'plan';
    try { await navigator.clipboard.writeText(u.toString()); toast(st.user ? `${st.user} 님 화면 주소를 복사했습니다` : '주소를 복사했습니다'); } catch { prompt('주소', u.toString()); }   // eslint-disable-line no-alert
  });
  $('plExport').addEventListener('click', () => { pane.querySelector('.pl-more').open = false; exportMine(); });
  $('plImport').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; pane.querySelector('.pl-more').open = false; if (f) importMine(f); });
  let wipeArm = 0;
  $('plWipe').addEventListener('click', (e) => {
    if (!db.mine.length) { toast('지울 내 일정이 없습니다'); return; }
    if (Date.now() - wipeArm > 4000) { wipeArm = Date.now(); e.target.textContent = `한 번 더 누르면 ${db.mine.length}건 삭제`; return; }
    db.mine = []; save(); e.target.textContent = '내 일정 모두 지우기'; pane.querySelector('.pl-more').open = false; renderAll(); toast('내 일정을 모두 지웠습니다');
  });
  pane.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('#plForm')) saveForm(e.target); else if (e.target.matches('#plStepForm')) saveStepForm(e.target); });   // form.id 는 name="id" 칸에 가려지므로 matches 로
  pane.addEventListener('change', (e) => {
    if (e.target.dataset.ci !== undefined || e.target.dataset.oi !== undefined) { impCount(); return; }
    if (e.target.id === 'plImpFile') { const f = e.target.files[0]; if (f) impFile(f); return; }
    const c = e.target.closest('[data-done]');
    if (!c) return;
    if (c.dataset.kind === 'mine' && c.dataset.done.startsWith('a:')) { const k = c.dataset.done.slice(2); db.aiosDone = db.aiosDone.filter((x) => x !== k); if (c.checked) db.aiosDone.push(k); save(); }
    else if (c.dataset.kind === 'mine') { const m = db.mine.find((x) => x.id === c.dataset.done); if (m) { m.done = c.checked; save(); } }
    else if (st.user) setDone(c.dataset.done, c.checked);
    else { c.checked = false; toast('담당자를 먼저 고르세요'); return; }
    renderAll();
  });
  let delArm = '';
  pane.addEventListener('click', (e) => {
    const t = e.target.closest('button, a');
    if (!t) return;
    const d = t.dataset;
    if (d.close !== undefined) { closeSide(); return; }
    if (d.v) { st.view = d.v; renderView(); return; }
    if (d.role) { st.role = st.role === d.role && d.role !== 'ALL' ? 'ALL' : d.role; renderAll(); return; }
    if (d.who !== undefined) { setUser(d.who); return; }
    if (d.ym) { st.ym = d.ym; renderCal(); return; }
    if (d.mv) { const ms = months(); st.ym = ms[Math.max(0, Math.min(ms.length - 1, ms.indexOf(st.ym) + Number(d.mv)))]; renderCal(); return; }
    if (d.add) { e.preventDefault(); openMine('', d.add); return; }
    if (d.edit) { openMine(d.edit); return; }
    if (d.impread !== undefined) { impText($('plImpText').value, 'paste'); return; }
    if (d.impall !== undefined) { pane.querySelectorAll('.pl-imp-t input[data-ci], .pl-imp-t input[data-oi]').forEach((x) => { x.checked = d.impall === '1'; }); impCount(); return; }
    if (d.impgo !== undefined) { impGo(); return; }
    if (d.sedit) { openStepEdit(d.sedit); return; }
    if (d.sreset) { delete db.over[d.sreset]; save(); renderAll(); openStep(d.sreset); toast('원래 일정으로 되돌렸습니다'); return; }
    if (d.shide) {
      if (delArm !== d.shide) { delArm = d.shide; t.textContent = '한 번 더 누르면 삭제'; setTimeout(() => { delArm = ''; if (t.isConnected) t.textContent = '삭제'; }, 4000); return; }
      db.over[d.shide] = { ...(db.over[d.shide] || {}), hidden: true }; save(); delArm = ''; closeSide(); renderAll(); toast('일정을 지웠습니다 — ⋯ 메뉴에서 되살릴 수 있습니다');
      return;
    }
    if (d.srestore !== undefined) {
      Object.keys(db.over).forEach((k) => { if (d.srestore === 'all') delete db.over[k]; else if (db.over[k].hidden) { delete db.over[k].hidden; if (!Object.keys(db.over[k]).length) delete db.over[k]; } });
      save(); pane.querySelector('.pl-more').open = false; renderAll(); toast(d.srestore === 'all' ? '기본 일정을 모두 원래대로 돌렸습니다' : '지운 기본 일정을 되살렸습니다');
      return;
    }
    if (d.open) { e.preventDefault(); if (d.kind === 'mine') openMine(d.open); else openStep(d.open); return; }
    if (d.del) {
      if (delArm !== d.del) { delArm = d.del; t.textContent = '한 번 더 누르면 삭제'; setTimeout(() => { delArm = ''; if (t.isConnected) t.textContent = '삭제'; }, 4000); return; }
      if (d.del.startsWith('a:')) db.aiosHide.push(d.del.slice(2)); else db.mine = db.mine.filter((x) => x.id !== d.del);
      save(); delArm = ''; closeSide(); renderAll(); toast('내 일정을 지웠습니다');
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('plSide').hidden) closeSide(); });
  window.addEventListener('resize', () => { if (st.view === 'cal') fitCal(); });
  document.addEventListener('qc:tab', (e) => { if (e.detail === 'plan' && st.view === 'cal') requestAnimationFrame(fitCal); });
  window.addEventListener('storage', (e) => { if (e.key === KEY) { load(); renderAll(); } });   // 같은 PC 다른 창에서 고친 것도 바로
}

if (pane) {
  load();
  skeleton();
  let u = '';
  try { u = new URL(location.href).searchParams.get('user') || ''; } catch { /* 없음 */ }
  st.user = PEOPLE.includes(u) ? u : db.me;
  if (st.user !== db.me && PEOPLE.includes(u)) { db.me = u; save(); }
  wire();
  renderAll();
  aiosBtn();
  aiosAuto();
}
