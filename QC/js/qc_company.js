/* [품감] 회사 조회 탭 — GitHub 사이트 전용(2026-12-01 사용자 지정: 「최대한 심플하고 가독성 좋게」).
 *   여러 회사를 골라 한꺼번에: 전자공시 기업개황 · 감사보고서 목록(링크·개별/연결 PDF) · 재무제표 본표·주석(백만원) · 감사인 중요성 ·
 *   은행연합회 상세신용(사이트의 QC/creport 연결 프로그램을 그대로 씀 — 그 파일은 고치지 않고 읽어서 실행) · 감사보고서 ↔ 은행연합회 대사 → 엑셀 한 파일.
 *   자료는 모두 브라우저 안에서만 처리하고 어디에도 저장하지 않는다. DB 검색(../DB/db_search.html)에서 고른 회사를 넘겨받는다(localStorage qcCompany:queue). */
import { dartCompany, dartDocZip, dartList, hasRelay, saveFile } from './api.js';
import { showAlert } from './ui/dialog.js';
import { $, esc, toast } from './lookup_kit.js';

const MAX = 20;
const py = (fn, args) => window.QcStatic.sample(fn, args).then((o) => { if (o && o.error) { const d = o.error.detail; throw new Error(typeof d === 'string' ? d : (d && d.message) || '처리하지 못했습니다.'); } return o; });
const b2u = (b64) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const bizFmt = (b) => { b = String(b || '').replace(/\D/g, ''); return b.length === 10 ? `${b.slice(0, 3)}-${b.slice(3, 5)}-${b.slice(5)}` : b; };
const n0 = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 }));
const nk = (s) => String(s || '').replace(/주식회사|유한회사|\(주\)|㈜|\(유\)|[\s.,·()]/g, '').toLowerCase();
const today = () => new Date().toISOString().slice(0, 10);
const LAST = new Date().getFullYear() - 1;
const st = { corps: null, mat: null, aud: null, matByCorp: new Map(), basket: new Map(), res: new Map(), cur: null, sub: 'ov', running: false };
const keyOf = (c) => c.corp_code || `b${c.biz}`;                    // 고유번호가 없으면(수임신고에서 고른 회사) 사업자번호로
const fk = (s) => nk(s).replace(/회계법인/g, '');
const LV = ['명백 위반', '위반 가능', '임박'];
const lvOf = (h) => (h[4] === 1 ? 2 : h[5]);
const lvChip = (k) => (k == null ? '' : `<span class="gr ${k === 0 ? 'gr-상' : k === 1 ? 'gr-중' : 'gr-하'} co-lv${k}">${LV[k]}</span>`);

/* ── 화면 뼈대 ── */
function build() {
  const host = $('tab-co'); if (!host || host.dataset.ready) return; host.dataset.ready = '1';
  host.innerHTML = `
  <section class="qs-card rv-in">
    <div class="qs-card-head"><h2>회사 조회</h2><span class="qs-muted">(여러 회사를 골라 감사보고서 · 재무제표 · 중요성 · 은행연합회 신용정보를 한꺼번에 — 금액 백만원)</span></div>
    <form id="coF" class="rv-bar" autocomplete="off">
      <input id="coQ" class="qs-input co-q" maxlength="60" placeholder="회사명 · 사업자번호 · 고유번호 · 종목코드" aria-label="회사 찾기">
      <button class="qs-btn" type="submit">찾기</button>
      <a class="qs-btn" href="../DB/db_search.html#find" title="비등록회계법인 수임신고·연속감사 DB에서 골라 보내기">DB에서 고르기</a>
    </form>
    <div id="coHits" class="co-hits" hidden></div>
    <div class="co-basket"><span class="qs-muted">고른 회사 <b id="coN">0</b>/${MAX}</span><span id="coChips"></span></div>
    <div class="rv-bar co-set">
      <label>결산연도 <input id="coFrom" class="qs-input qs-num" type="number" min="2015" max="2100" value="2018"> ~ <input id="coTo" class="qs-input qs-num" type="number" min="2015" max="2100" value="${LAST}"></label>
      <label><input id="coSep" type="checkbox" checked> 개별</label><label><input id="coCon" type="checkbox" checked> 연결</label>
      <label><input id="coCr" type="checkbox" checked> 은행연합회</label>
      <label>조회기준일 <input id="coInq" class="qs-input" type="date" value="${LAST}-12-31" title="은행연합회 상세신용 조회기준일 — 감사보고서 결산일과 같게 두면 차입금 대사가 정확합니다"></label>
    </div>
    <div class="rv-bar">
      <button id="coRun" class="qs-btn qs-primary" type="button" disabled>일괄 조회</button>
      <button id="coXlsx" class="qs-btn" type="button" disabled title="요약·감사보고서·재무제표·주석·중요성·신용정보·대사 — 모든 금액 백만원, 저장 위치는 매번 같은 폴더">엑셀 다운로드</button>
      <button id="coPdf" class="qs-btn" type="button" disabled title="감사보고서 PDF(개별·연결)를 고른 폴더에 회사명_연도_구분.pdf 로 차례로 저장">PDF 저장</button>
      <button id="coReset" class="qs-btn" type="button">초기화</button>
      <span id="coState" class="qs-muted"></span>
    </div>
  </section>
  <section id="coOut" hidden></section>`;
  $('coF').addEventListener('submit', (e) => { e.preventDefault(); search(); });
  $('coHits').addEventListener('change', (e) => { const t = e.target.closest('[data-add]'); if (t) { t.checked ? add(JSON.parse(t.dataset.add)) : remove(keyOf(JSON.parse(t.dataset.add))); } });
  $('coHits').addEventListener('click', (e) => {
    const f = e.target.closest('[data-firm]'); if (f) { firmCompanies(Number(f.dataset.firm)); return; }
    const a = e.target.closest('[data-addall]'); if (a) { const A = st.audData; (st.firmList || []).filter((c) => rotLevel(c.biz) != null).forEach(add); document.querySelectorAll('#coHits [data-add]').forEach((x) => { x.checked = st.basket.has(keyOf(JSON.parse(x.dataset.add))); }); void A; }
  });
  $('coChips').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) remove(b.dataset.rm); });
  $('coRun').addEventListener('click', runAll);
  $('coXlsx').addEventListener('click', downloadXlsx);
  $('coPdf').addEventListener('click', savePdfs);
  $('coReset').addEventListener('click', reset);
  $('coOut').addEventListener('click', onOut);
  takeQueue();
}

/* ── 자료(전자공시 고유번호 목록 · 중요성 원장) ── */
async function gz(url) {
  const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${url} (${r.status})`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b) return JSON.parse(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  return JSON.parse(new TextDecoder().decode(b));
}
async function loadIndex() {
  if (!st.corps) st.corps = fetch('./qc/static/corps.json').then((r) => r.json()).catch(() => []);
  if (!st.mat) st.mat = gz('../DB/materiality.json.gz').then((d) => { d.co.forEach((c, j) => st.matByCorp.set(c[0], j)); d.byBiz = new Map(d.co.map((c, j) => [c[2], j]).filter(([b]) => b)); d.byCo = new Map(); d.m.forEach((r) => { if (!d.byCo.has(r[0])) d.byCo.set(r[0], []); d.byCo.get(r[0]).push(r); }); return d; }).catch(() => null);
  /* 수임신고 DB(비등록회계법인 수임 · 동일 이사 연속감사 판정) — 회계법인명으로 회사 찾기 · 회사별 수임 이력·로테이션 */
  if (!st.aud) st.aud = gz('../DB/audit_db.json.gz').then((A) => {
    const push = (mp, k, v) => { if (!mp.has(k)) mp.set(k, []); mp.get(k).push(v); };
    A.byBiz = new Map(A.co.map((c, i) => [c[2], i]).filter(([b]) => b)); A.coRows = new Map(); A.firmRows = new Map(); A.coHits = new Map();
    A.m.forEach((r, i) => { push(A.coRows, r[0], i); push(A.firmRows, r[3], i); });
    A.hits.forEach((h, i) => push(A.coHits, h[0], i));
    A.firmKey = A.firms.map((f) => `${fk(f[0])}|${fk(f[1])}`);
    return A;
  }).catch(() => null);
  st.audData = await st.aud;
  return [await st.corps, await st.mat, st.audData];
}

/* ── 찾기 · 바구니 ── */
async function search() {
  const q = $('coQ').value.trim(); if (!q) return;
  $('coState').textContent = '찾는 중…';
  const [corps, mat] = await loadIndex();
  const dg = q.replace(/\D/g, ''), qn = nk(q), out = new Map();
  const bizOf = (cc) => { const j = mat ? st.matByCorp.get(cc) : null; return j != null ? mat.co[j][2] : ''; };
  if (dg.length === 10 && mat) mat.co.forEach((c) => { if (c[2] === dg) out.set(c[0], { corp_code: c[0], name: c[1], biz: c[2] }); });
  for (const [cc, nm, sc] of corps) {
    if (out.size >= 40) break;
    if ((dg.length === 8 && cc === dg) || (dg.length === 6 && sc === dg) || (qn.length >= 2 && nk(nm).includes(qn))) out.set(cc, { corp_code: cc, name: nm, stock: sc, biz: bizOf(cc) });
  }
  const aud = await st.aud;
  const list = [...out.values()].sort((a, b) => (nk(a.name) === qn ? -1 : 0) - (nk(b.name) === qn ? -1 : 0) || a.name.length - b.name.length);
  const firms = aud && !/^[\d\s-]+$/.test(q) && fk(q) ? aud.firms.map((f, i) => [f, i]).filter(([, i]) => aud.firmKey[i].includes(fk(q))) : [];   // 회계법인명으로도 — 그 감사인이 수임한 회사를 고르게
  const lastAud = (cc) => { const j = mat ? st.matByCorp.get(cc) : null; if (j == null) return ''; const rs = mat.byCo.get(j) || []; const r = rs.reduce((a, x) => (!a || x[1] > a[1] ? x : a), null); return r ? `${mat.firms[r[3]]} (${String(r[1]).slice(0, 4)})` : ''; };
  $('coHits').hidden = false;
  const firmHtml = firms.length ? `<p class="co-h">감사인 ${firms.length}곳 <span class="qs-muted">— 누르면 그 감사인이 수임한 회사(비등록회계법인 수임신고)</span></p><div class="co-firms">${firms.slice(0, 20).map(([f, i]) => `<button type="button" class="qs-btn co-mini" data-firm="${i}" title="${esc(f[2] || '')}">${esc(f[0])} · ${new Set((aud.firmRows.get(i) || []).map((k) => aud.m[k][0])).size}곳${aud.hits.some((h) => h[4] === 0 && h[10].includes(i)) ? ' · 위반 있음' : ''}</button>`).join('')}</div>` : '';
  $('coHits').innerHTML = firmHtml + (list.length ? `<p class="co-h">회사 ${list.length}곳</p><table class="rs-table co-t"><thead><tr><th style="width:28px"></th><th>회사명</th><th>사업자번호</th><th>고유번호</th><th>상장</th><th>최근 감사인(중요성 원장)</th><th>연속감사</th></tr></thead><tbody>${list.map((c) => `<tr><td><input type="checkbox" data-add='${esc(JSON.stringify(c))}' ${st.basket.has(keyOf(c)) ? 'checked' : ''} aria-label="고르기"></td><td>${esc(c.name)}</td><td>${esc(bizFmt(c.biz))}</td><td>${esc(c.corp_code)}</td><td>${c.stock ? `<span class="gr gr-하">${esc(c.stock)}</span>` : ''}</td><td>${esc(lastAud(c.corp_code))}</td><td>${lvChip(rotLevel(c.biz))}</td></tr>`).join('')}</tbody></table>`
    : firms.length ? '' : `<p class="qs-muted">「${esc(q)}」에 맞는 회사·감사인이 없습니다.</p>`);
  $('coState').textContent = list.length >= 40 ? '40곳까지 보입니다 — 더 좁혀 주세요' : '';
}
/* 회사의 연속감사 판정(가장 무거운 것) — 수임신고 DB, 사업자번호로 */
function rotLevel(biz) {
  const A = st.audData; if (!A || !biz) return null; const ci = A.byBiz.get(String(biz).replace(/\D/g, '')); if (ci == null) return null;
  const hs = (A.coHits.get(ci) || []).map((i) => A.hits[i]); return hs.length ? Math.min(...hs.map(lvOf)) : null;
}
/* 감사인을 누르면 — 그 감사인이 수임한 회사(최근 사업연도 순) · 체크해서 담기 */
async function firmCompanies(fi) {
  const [, mat] = await loadIndex(); const A = st.audData;
  const rows = (A.firmRows.get(fi) || []).map((k) => A.m[k]);
  const by = new Map(); rows.forEach((r) => { const x = by.get(r[0]) || { ci: r[0], last: 0, n: new Set() }; x.last = Math.max(x.last, r[1]); x.n.add(r[1]); by.set(r[0], x); });
  const list = [...by.values()].sort((a, b) => b.last - a.last || b.n.size - a.n.size);
  const item = (ci) => { const c = A.co[ci]; const j = mat ? mat.byBiz.get(c[2]) : null; return { corp_code: j != null ? mat.co[j][0] : '', name: c[1], biz: c[2] }; };
  $('coHits').innerHTML = `<p class="co-h">${esc(A.firms[fi][0])} 수임 회사 ${list.length}곳 <span class="qs-muted">(비등록회계법인 수임신고 · 최근 사업연도 순)</span> <button type="button" class="qs-btn co-mini" data-addall="${fi}">위반·임박 회사 모두 담기</button></p>
    <table class="rs-table co-t"><thead><tr><th style="width:28px"></th><th>회사명</th><th>사업자번호</th><th>최근 사업연도</th><th class="num">수임 연수</th><th>연속감사</th></tr></thead><tbody>${list.map((x) => { const c = item(x.ci);
      return `<tr><td><input type="checkbox" data-add='${esc(JSON.stringify(c))}' ${st.basket.has(keyOf(c)) ? 'checked' : ''} aria-label="고르기"></td><td>${esc(c.name)}</td><td>${esc(bizFmt(c.biz))}</td><td>${x.last}</td><td class="num">${x.n.size}</td><td>${lvChip(rotLevel(c.biz))}</td></tr>`; }).join('')}</tbody></table>`;
  st.firmList = list.map((x) => item(x.ci));
}
function add(c) {
  if (st.basket.has(keyOf(c))) return;
  if (st.basket.size >= MAX) { toast(`한 번에 ${MAX}개 회사까지입니다.`); return; }
  st.basket.set(keyOf(c), c); chips();
}
function remove(k) { st.basket.delete(k); st.res.delete(k); chips(); document.querySelectorAll(`#coHits [data-add]`).forEach((x) => { if (keyOf(JSON.parse(x.dataset.add)) === k) x.checked = false; }); if (st.res.size) render(); }
function chips() {
  $('coN').textContent = st.basket.size;
  $('coChips').innerHTML = [...st.basket.values()].map((c) => `<span class="co-chip" title="${esc(bizFmt(c.biz))}">${esc(c.name)}<button type="button" data-rm="${esc(keyOf(c))}" aria-label="빼기">⨯</button></span>`).join('');
  $('coRun').disabled = !st.basket.size || st.running;
}
/* DB 검색에서 넘어온 회사(사업자번호만 있으면 중요성 원장·고유번호 목록으로 고유번호를 찾는다) */
async function takeQueue() {
  let q = null;
  try { q = JSON.parse(localStorage.getItem('qcCompany:queue') || 'null'); localStorage.removeItem('qcCompany:queue'); } catch { return; }
  if (!q || !Array.isArray(q.list) || Date.now() - q.at > 600000) return;
  const [corps, mat] = await loadIndex();
  const miss = [];
  for (const c of q.list) {
    let cc = c.corp_code;
    if (!cc && mat && c.biz) { const j = mat.co.findIndex((x) => x[2] === c.biz); if (j >= 0) cc = mat.co[j][0]; }
    if (!cc) { const hit = corps.find((x) => nk(x[1]) === nk(c.name)); if (hit) cc = hit[0]; }
    add({ corp_code: cc || '', name: c.name, biz: c.biz }); if (!cc) miss.push(c.name);
  }
  if (miss.length) showAlert(`전자공시 고유번호를 찾지 못한 회사(감사보고서·개황은 빠지고 수임·중요성·신용정보만): ${miss.join(', ')}`, { title: '회사 조회' });
  toast(`DB 검색에서 ${q.list.length}개 회사를 받았습니다.`);
}

/* ── 일괄 조회 ── */
const REPORT = /^(?:\[[^\]]*\]\s*)?(연결)?감사보고서\s*\((\d{4})\.(\d{2})\)/;
async function reports(cc, from, to) {
  const out = []; const end = today().replace(/-/g, '');
  for (let page = 1; page <= 5; page++) {
    const d = await dartList(cc, `${from}0101`, end, page);
    for (const x of d.list || []) {
      const m = REPORT.exec(String(x.report_nm || '').trim()); if (!m) continue;
      const fy = Number(m[2]); if (fy < from || fy > to) continue;
      out.push({ fy, kind: m[1] ? '연결' : '개별', name: x.report_nm.trim(), rcept_no: x.rcept_no, date: `${x.rcept_dt.slice(0, 4)}-${x.rcept_dt.slice(4, 6)}-${x.rcept_dt.slice(6)}`, auditor: x.flr_nm || '' });
    }
    if (!d.total_page || page >= Number(d.total_page)) break;
  }
  const best = new Map();                                   // 같은 해·같은 구분은 가장 최근 접수(정정본)
  for (const r of out) { const k = `${r.fy}|${r.kind}`; if (!best.has(k) || best.get(k).rcept_no < r.rcept_no) best.set(k, r); }
  return [...best.values()].sort((a, b) => b.fy - a.fy || a.kind.localeCompare(b.kind));
}
let CR = null;                                              // 은행연합회 — 사이트의 QC/creport 연결 함수(읽어서 함수 안에서 실행: 전역 이름 충돌 없음)
async function creport() {
  if (!CR) CR = Promise.all(['./creport/sheet.js', './creport/bridge.js'].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.text(); })))
    .then(([a, b]) => new Function(`${a}\n${b}\nreturn { connection, lookupCompany, sections, summary };`)());
  return CR;
}
const LOANS = (secs) => secs.filter((x) => x.rep === '31').reduce((a, x) => { const row = x.rows.find(([g]) => /^대출채권계$/.test(g)); if (!row) return a; const v = row[1]; const tot = x.cols.findIndex((c) => /총계$|^계$/.test(c)); return a + (tot >= 0 ? (v[tot] || 0) : v.reduce((s, y, j) => s + (/계$/.test(x.cols[j]) ? 0 : y || 0), 0)); }, 0);
const label = (s) => String(s || '').replace(/\([^)]*\)|[\sⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ\d.]/g, '');
const pick = (tables, stmt, re) => { for (const t of tables || []) { if (t.stmt !== stmt) continue; const r = t.rows.find((x) => re.test(label(x.label))); if (r && r.vals && r.vals[0] != null) return r.vals[0]; } return null; };

async function runAll() {
  if (!hasRelay()) { showAlert('전자공시 중계 주소가 없습니다.', { title: '회사 조회' }); return; }
  const from = Number($('coFrom').value) || 2018, to = Number($('coTo').value) || LAST;
  const kinds = [$('coSep').checked && '개별', $('coCon').checked && '연결'].filter(Boolean);
  const inq = $('coInq').value.replace(/-/g, '');
  st.running = true; chips(); $('coXlsx').disabled = $('coPdf').disabled = true;
  const [corps, mat] = await loadIndex(); const A = st.audData;
  let cr = null, conn = '';
  if ($('coCr').checked) { try { cr = await creport(); conn = await cr.connection(); } catch { conn = 'noext'; } }
  const list = [...st.basket.values()]; let i = 0;
  for (const c of list) {
    i += 1; const R = { ...c, key: keyOf(c), errors: [], reports: [], fin: [], materiality: [], credit: null, recon: [], audit: null };
    if (!R.corp_code) { const hit = corps.find((x) => nk(x[1]) === nk(c.name)); if (hit) R.corp_code = hit[0]; }
    st.res.set(R.key, R);
    const say = (t) => { $('coState').textContent = `${i}/${list.length} ${c.name} — ${t}`; };
    if (!R.corp_code) R.errors.push('전자공시 고유번호를 찾지 못해 기업개황·감사보고서는 건너뜀');
    else {
      try { say('기업개황'); R.overview = await dartCompany(R.corp_code); if (!R.biz && R.overview.bizr_no) R.biz = R.overview.bizr_no; } catch (e) { R.errors.push(`기업개황: ${e.message}`); }
      try { say('감사보고서 목록'); R.reports = (await reports(R.corp_code, from, to)).filter((r) => kinds.includes(r.kind)); } catch (e) { R.errors.push(`감사보고서 목록: ${e.message}`); }
    }
    if (A && R.biz) {                                         // 수임신고 DB — 수임 이력(비등록회계법인)·동일 이사 연속감사
      const ci = A.byBiz.get(String(R.biz).replace(/\D/g, ''));
      if (ci != null) R.audit = {
        rows: (A.coRows.get(ci) || []).map((k) => A.m[k]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((r) => ({ fy: r[1], kind: r[2] ? '연결' : '개별', firm: A.firms[r[3]][0], now: A.firms[r[3]][1], partner: A.pts[r[4]][1], reg: A.pts[r[4]][0], cls: ['상장', '금융', '대형', '소형'][r[5]], assets: r[8], fee: r[10], hours: r[11] })),
        hits: (A.coHits.get(ci) || []).map((k) => A.hits[k]).map((h) => ({ level: LV[lvOf(h)], lv: lvOf(h), partner: A.pts[h[1]][1], reg: A.pts[h[1]][0], cls: ['상장', '금융', '대형', '소형'][h[3]], run: h[6], years: h[7].join(', '), rule: h[8], remark: h[9], firms: h[10].map((f) => A.firms[f][0]).join(' → ') })) };
    }
    let k = 0;
    for (const r of R.reports) {
      k += 1; say(`원문 ${k}/${R.reports.length} (${r.fy} ${r.kind})`);
      try { const o = await py('co_fin', [await dartDocZip(r.rcept_no), r.rcept_no]); R.fin.push({ fy: r.fy, kind: r.kind, rcept_no: r.rcept_no, tables: o.tables, notes: o.notes, borrow: o.borrow }); }
      catch (e) { R.errors.push(`${r.fy} ${r.kind} 원문: ${e.message}`); }
    }
    const j = mat ? (R.corp_code ? st.matByCorp.get(R.corp_code) : null) ?? (R.biz ? mat.byBiz.get(String(R.biz).replace(/\D/g, '')) : null) : null;
    if (j != null) R.materiality = (mat.byCo.get(j) || []).map((m) => ({ end: String(m[1]).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'), kind: m[2] ? '연결' : '개별', auditor: mat.firms[m[3]], overall: m[4] == null ? null : m[4] / 1000, perf: m[5] == null ? null : m[5] / 1000, spec: m[6] == null ? null : m[6] / 1000 })).sort((a, b) => b.end.localeCompare(a.end));
    if (cr) {
      if (conn !== 'ok') R.credit = { inq, note: conn === 'noext' ? '연결 프로그램 설치 필요(신용정보 조회 화면 안내 참고)' : '은행연합회 로그인 필요' };
      else if (!R.biz) R.credit = { inq, note: '사업자번호를 몰라 조회하지 못함' };
      else {
        say('은행연합회');
        try {
          const x = await cr.lookupCompany({ name: c.name, biz: String(R.biz).replace(/\D/g, '') }, inq);
          if (x.login) R.credit = { inq, note: '은행연합회 로그인 필요' };
          else if (!x.원자료) R.credit = { inq, note: x.비고 || '조회 결과 없음', info: x };
          else { const secs = cr.sections(x.원자료); R.credit = { inq, summary: cr.summary(secs), sections: secs, loans: LOANS(secs), info: { 사업자번호: x.사업자번호, 법인번호: x.법인번호, 대표자: x.대표자, 산업명: x.산업명 } }; }
        } catch (e) { R.credit = { inq, note: `조회 실패: ${e.message}` }; }
      }
    }
    recon(R); summarize(R); render();
  }
  st.running = false; chips(); $('coXlsx').disabled = $('coPdf').disabled = !st.res.size;
  $('coState').textContent = `${list.length}개 회사 조회를 마쳤습니다.`;
}
function summarize(R) {
  const fs = R.fin.filter((f) => f.kind === '개별').sort((a, b) => b.fy - a.fy)[0] || R.fin.sort((a, b) => b.fy - a.fy)[0];
  const t = fs ? fs.tables : [];
  const rep = R.reports.find((r) => fs && r.rcept_no === fs.rcept_no);
  const rc = R.recon.find((x) => x.item === '차입금 ↔ 대출채권');
  R.summary = { fy: fs ? fs.fy : '', auditor: rep ? rep.auditor : (R.materiality[0] || {}).auditor || '',
    assets: pick(t, 'bs', /^자산(총계|합계|총액)$/), liab: pick(t, 'bs', /^부채(총계|합계|총액)$/), equity: pick(t, 'bs', /^자본(총계|합계|총액)$/),
    sales: pick(t, 'pl', /^(매출액|영업수익|매출|수익)$/), ni: pick(t, 'pl', /^당기순(이익|손익|손실)/), borrow: fs && fs.borrow ? fs.borrow.total : null,
    bank: R.credit && R.credit.loans != null ? R.credit.loans : null, diff: rc ? rc.diff : null, recon: rc ? rc.verdict : '',
    rot: R.audit && R.audit.hits.length ? LV[Math.min(...R.audit.hits.map((h) => h.lv))] : '' };
}
/* 감사보고서 ↔ 은행연합회 — 차입금 · 기본정보 · 지급보증·담보가 주석에 있는지 */
function recon(R) {
  const out = [], cr = R.credit, inq = cr ? cr.inq : '';
  const fy = Number(String(inq).slice(0, 4));
  const f = R.fin.find((x) => x.kind === '개별' && x.fy === fy) || R.fin.filter((x) => x.kind === '개별').sort((a, b) => b.fy - a.fy)[0];
  if (cr && cr.loans != null && f && f.borrow) {
    const a = f.borrow.total, b = cr.loans, d = Math.round((b - a) * 10) / 10, ok = Math.abs(d) <= Math.max(1, Math.abs(a) * 0.01);
    out.push({ item: '차입금 ↔ 대출채권', a, b, diff: d, verdict: ok ? '일치' : '차이', note: `${f.fy} 개별 재무상태표 차입금(${f.borrow.items.map((x) => x.label).join('·')}, 사채·리스 제외) ↔ 은행연합회 대출채권계(기준일 ${inq})${f.fy !== fy ? ' — 결산연도와 기준일이 달라 참고용' : ''}` });
  }
  if (cr && cr.info && R.overview) {
    const o = R.overview, i = cr.info, same = (x, y) => (String(x || '').replace(/\D/g, '') || '-') === (String(y || '').replace(/\D/g, '') || '-');
    const ceo = (x) => String(x || '').replace(/\s|외\s*\d+명/g, '').split(/[,·/]/).filter(Boolean);
    out.push({ item: '사업자번호', a: bizFmt(o.bizr_no), b: bizFmt(i.사업자번호), verdict: same(o.bizr_no, i.사업자번호) ? '일치' : '차이' });
    out.push({ item: '법인번호', a: o.jurir_no, b: i.법인번호, verdict: same(o.jurir_no, i.법인번호) ? '일치' : '차이' });
    out.push({ item: '대표자', a: o.ceo_nm, b: i.대표자, verdict: ceo(o.ceo_nm).some((x) => ceo(i.대표자).includes(x)) ? '일치' : '차이' });
  }
  if (cr && cr.summary) {
    const notes = (f ? f.notes : []).map((n) => `${n.note} ${n.title}`).join(' ');
    for (const [k, re, name] of [['담보', /담보/, '담보'], ['법인채무보증', /지급보증|보증/, '지급보증']]) {
      if (cr.summary[k] > 0) out.push({ item: `${name}(은행연합회) ↔ 주석`, a: re.test(notes) ? '주석에 있음' : '주석에서 못 찾음', b: cr.summary[k], verdict: re.test(notes) ? '확인' : '차이', note: '주석 표 제목 기준 — 원문 확인' });
    }
  }
  R.recon = out;
}

/* ── 결과 ── */
const SUBS = [['ov', '개요'], ['rot', '수임·연속감사'], ['rep', '감사보고서'], ['fin', '재무제표'], ['mat', '중요성'], ['cr', '신용정보'], ['rc', '대사']];
const vchip = (v) => (v === '일치' || v === '확인' ? `<span class="gr gr-하">${v}</span>` : v ? `<span class="gr gr-상">${v}</span>` : '');
function render() {
  const o = $('coOut'); o.hidden = !st.res.size; if (!st.res.size) { o.innerHTML = ''; return; }
  const rows = [...st.res.values()].map((R) => { const s = R.summary || {};
    return `<tr class="rs-row${st.cur === R.key ? ' cur' : ''}" data-co="${esc(R.key)}"><td><b>${esc(R.name)}</b>${R.errors.length ? ` <span class="gr gr-중" title="${esc(R.errors.join('\n'))}">확인 ${R.errors.length}</span>` : ''}</td><td>${esc(bizFmt(R.biz))}</td><td title="${esc(s.auditor)}">${esc(s.auditor)}</td><td>${s.fy || ''}</td>
      <td class="num">${R.reports.length}</td><td class="num">${n0(s.assets)}</td><td class="num">${n0(s.borrow)}</td><td class="num">${n0(s.bank)}</td><td>${R.audit && R.audit.hits.length ? lvChip(Math.min(...R.audit.hits.map((h) => h.lv))) : ''}</td><td>${vchip(s.recon)}${R.credit && R.credit.note ? ` <span class="qs-muted" title="${esc(R.credit.note)}">신용 ✕</span>` : ''}</td></tr>`; }).join('');
  o.innerHTML = `<section class="qs-card rs-card"><div class="qs-card-head"><h2>조회 결과 <span class="qs-muted">— ${st.res.size}개 회사 · 금액 백만원 · 줄을 누르면 아래에 자세히</span></h2></div>
    <div class="co-wrap"><table class="rs-table co-t"><thead><tr><th>회사</th><th>사업자번호</th><th>최근 감사인</th><th>최근 결산</th><th class="num">감사보고서</th><th class="num">자산총계</th><th class="num">차입금</th><th class="num">은행 대출채권</th><th>연속감사</th><th>대사</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <section id="coDet"></section>`;
  if (st.cur && st.res.has(st.cur)) detail();
}
function detail() {
  const R = st.res.get(st.cur); if (!R) return;
  const tabs = `<div class="seg co-seg" role="group">${SUBS.map(([k, t]) => `<button type="button" data-sub="${k}" aria-pressed="${st.sub === k}">${t}</button>`).join('')}</div>`;
  let body = '';
  if (st.sub === 'ov') {
    const o = R.overview || {};
    const kv = [['회사명', o.corp_name || R.name], ['대표자', o.ceo_nm], ['사업자번호', bizFmt(o.bizr_no || R.biz)], ['법인번호', o.jurir_no], ['업종코드', o.induty_code], ['설립일', o.est_dt], ['주소', o.adres], ['홈페이지', o.hm_url], ['상장', o.stock_code ? `${o.stock_code} (${o.corp_cls})` : '비상장'], ['고유번호', R.corp_code]];
    body = `<table class="rs-table co-kv">${kv.map(([k, v]) => `<tr><th>${k}</th><td>${esc(v || '')}</td></tr>`).join('')}</table>${R.errors.length ? `<p class="qs-warn">${R.errors.map(esc).join('<br>')}</p>` : ''}`;
  }
  if (st.sub === 'rot') {
    const a = R.audit;
    body = !a ? '<p class="qs-muted">수임신고 DB(비등록회계법인 수임분)에 이 회사가 없습니다 — 등록회계법인만 감사했거나 사업자번호를 몰라 찾지 못한 경우입니다.</p>'
      : (a.hits.length ? `<ul class="co-hl">${a.hits.map((h) => `<li class="co-lv${h.lv}"><b>${h.level}</b> ${esc(h.partner)}(${esc(h.reg)}) · ${esc(h.cls)} · 연속 ${h.run}년 · ${esc(h.years)} — ${esc(h.remark || h.rule)}</li>`).join('')}</ul>` : '<p class="qs-muted">동일 이사 연속감사 위반·임박 없음</p>')
        + `<div class="co-wrap co-scroll"><table class="rs-table co-t"><thead><tr><th>사업연도</th><th>감사구분</th><th>감사인(수임 당시)</th><th>이사(등록번호)</th><th>구분</th><th class="num">자산</th><th class="num">보수</th><th class="num">시간</th></tr></thead><tbody>${a.rows.map((r) => `<tr><td>${r.fy}</td><td>${r.kind}</td><td>${esc(r.firm)}${fk(r.firm) !== r.now ? ` <span class="qs-muted">→ 지금 ${esc(r.now)}</span>` : ''}</td><td>${esc(r.partner)} <span class="qs-muted">${esc(r.reg)}</span></td><td>${r.cls}</td><td class="num">${n0(r.assets)}</td><td class="num">${n0(r.fee)}</td><td class="num">${n0(r.hours)}</td></tr>`).join('')}</tbody></table></div><p class="qs-muted">비등록회계법인 수임신고(한공회) · 금액 백만원 · 노랑 = 명백 위반, 연노랑 = 위반 가능(법인 상호변경·합병·분할·이사의 법인 이동)</p>`;
  }
  if (st.sub === 'rep') {
    body = R.reports.length ? `<table class="rs-table co-t"><thead><tr><th>결산연도</th><th>구분</th><th>보고서</th><th>접수일</th><th>감사인(제출인)</th><th></th></tr></thead><tbody>${R.reports.map((r) => `<tr><td>${r.fy}</td><td>${r.kind}</td><td><a href="https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${r.rcept_no}" target="_blank" rel="noopener">${esc(r.name)}</a></td><td>${r.date}</td><td>${esc(r.auditor)}</td><td><button type="button" class="qs-btn co-mini" data-pdf="${r.rcept_no}" data-fy="${r.fy}" data-kind="${r.kind}">PDF</button></td></tr>`).join('')}</tbody></table>` : '<p class="qs-muted">이 기간의 감사보고서가 없습니다.</p>';
  }
  if (st.sub === 'fin') {
    const byKind = ['개별', '연결'].map((kd) => [kd, R.fin.filter((f) => f.kind === kd).sort((a, b) => a.fy - b.fy)]).filter(([, l]) => l.length);
    body = byKind.map(([kd, l]) => {
      const years = l.map((f) => f.fy);
      return ['bs', 'pl', 'cf'].map((s) => {
        const acc = new Map();
        l.forEach((f) => (f.tables || []).filter((t) => t.stmt === s).slice(0, 1).forEach((t) => t.rows.forEach((r) => { const k = r.label.trim(); if (!acc.has(k)) acc.set(k, {}); if (r.vals[0] != null) acc.get(k)[f.fy] = r.vals[0]; })));
        if (!acc.size) return '';
        return `<h3 class="qs-sub">${kd} ${{ bs: '재무상태표', pl: '손익계산서', cf: '현금흐름표' }[s]}</h3><div class="co-wrap co-scroll"><table class="rs-table co-t"><thead><tr><th>계정</th>${years.map((y) => `<th class="num">${y}</th>`).join('')}</tr></thead><tbody>${[...acc.entries()].map(([k, v]) => `<tr><td title="${esc(k)}">${esc(k)}</td>${years.map((y) => `<td class="num">${n0(v[y])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      }).join('') + `<p class="qs-muted">주석 표 ${l.reduce((a, f) => a + (f.notes || []).length, 0)}개는 엑셀 「주석」 시트에 있습니다.</p>`;
    }).join('') || '<p class="qs-muted">읽은 재무제표가 없습니다.</p>';
  }
  if (st.sub === 'mat') {
    body = R.materiality.length ? `<table class="rs-table co-t"><thead><tr><th>결산일</th><th>구분</th><th>감사인</th><th class="num">전체</th><th class="num">수행</th><th class="num">특정</th></tr></thead><tbody>${R.materiality.map((m) => `<tr><td>${m.end}</td><td>${m.kind}</td><td>${esc(m.auditor)}</td><td class="num">${n0(m.overall)}</td><td class="num">${n0(m.perf)}</td><td class="num">${n0(m.spec)}</td></tr>`).join('')}</tbody></table>` : '<p class="qs-muted">중요성 원장에 자료가 없습니다.</p>';
  }
  if (st.sub === 'cr') {
    const c = R.credit;
    if (!c) body = '<p class="qs-muted">은행연합회를 조회하지 않았습니다(「은행연합회」 체크).</p>';
    else if (!c.summary) body = `<p class="qs-warn">${esc(c.note || '자료 없음')} — <a href="./creport/" target="_blank" rel="noopener">신용정보 조회 화면</a></p>`;
    else {
      const s = c.summary;
      body = `<div class="co-kpis">${[['은행계', s.은행계], ['비은행계', s.비은행계], ['대출채권계', c.loans], ['한도', s.한도], ['담보', s.담보], ['법인채무보증', s.법인채무보증]].map(([k, v]) => `<div class="co-kpi"><b>${n0(v)}</b><span>${k}</span></div>`).join('')}</div><p class="qs-muted">기준일 ${esc(c.inq)} · 백만원</p>`
        + (c.sections || []).map((x) => `<h3 class="qs-sub">${esc(x.name)}</h3><div class="co-wrap"><table class="rs-table co-t"><thead><tr><th>구분</th>${x.cols.map((h) => `<th class="num" title="${esc(h)}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${x.rows.map(([g, v]) => `<tr><td>${esc(g)}</td>${v.map((n) => `<td class="num">${n0(n)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('');
    }
  }
  if (st.sub === 'rc') {
    body = R.recon.length ? `<table class="rs-table co-t"><thead><tr><th>항목</th><th>감사보고서(전자공시)</th><th>은행연합회</th><th class="num">차이</th><th>판정</th><th>설명</th></tr></thead><tbody>${R.recon.map((x) => `<tr><td>${esc(x.item)}</td><td class="${typeof x.a === 'number' ? 'num' : ''}">${typeof x.a === 'number' ? n0(x.a) : esc(x.a || '')}</td><td class="${typeof x.b === 'number' ? 'num' : ''}">${typeof x.b === 'number' ? n0(x.b) : esc(x.b || '')}</td><td class="num">${x.diff != null ? n0(x.diff) : ''}</td><td>${vchip(x.verdict)}</td><td class="co-note">${esc(x.note || '')}</td></tr>`).join('')}</tbody></table>`
      : '<p class="qs-muted">대사할 자료가 없습니다 — 은행연합회 조회와 감사보고서(개별)가 둘 다 있어야 합니다.</p>';
  }
  $('coDet').innerHTML = `<section class="qs-card"><div class="qs-card-head"><h2>${esc(R.name)}</h2>${tabs}</div>${body}</section>`;
}
async function onOut(e) {
  const s = e.target.closest('[data-sub]'); if (s) { st.sub = s.dataset.sub; detail(); return; }
  const p = e.target.closest('[data-pdf]'); if (p) { const R = st.res.get(st.cur); await busyPdf(p, async () => { const o = await py('dart_pdf', [p.dataset.pdf]); download(new Blob([b2u(o.b64)], { type: 'application/pdf' }), pdfName(R.name, p.dataset.fy, p.dataset.kind)); }); return; }
  const r = e.target.closest('tr[data-co]'); if (r) { st.cur = r.dataset.co; render(); $('coDet').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
const pdfName = (nm, fy, kind) => `${String(nm).replace(/[\\/:*?"<>|]/g, '_')}_${fy}_${kind === '연결' ? '연결감사보고서' : '감사보고서'}.pdf`;
const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
async function busyPdf(btn, fn) { const t = btn.textContent; btn.disabled = true; btn.textContent = '받는 중…'; try { await fn(); } catch (e) { showAlert(e.message, { title: 'PDF' }); } btn.disabled = false; btn.textContent = t; }

/* PDF 일괄 저장 — 폴더를 한 번 고르면 차례로 저장(용량이 커서 묶지 않음) */
async function savePdfs() {
  const all = [...st.res.values()].flatMap((R) => R.reports.map((r) => ({ R, r })));
  if (!all.length) { toast('받을 감사보고서가 없습니다.'); return; }
  let dir = null;
  if (window.showDirectoryPicker) { try { dir = await window.showDirectoryPicker({ id: 'qc-pdf', mode: 'readwrite' }); } catch (e) { if (e && e.name === 'AbortError') return; } }
  $('coPdf').disabled = true; const bad = [];
  for (let i = 0; i < all.length; i++) {
    const { R, r } = all[i]; $('coState').textContent = `PDF ${i + 1}/${all.length} — ${R.name} ${r.fy} ${r.kind}`;
    try {
      const o = await py('dart_pdf', [r.rcept_no]); const blob = new Blob([b2u(o.b64)], { type: 'application/pdf' }), name = pdfName(R.name, r.fy, r.kind);
      if (dir) { const h = await dir.getFileHandle(name, { create: true }); const w = await h.createWritable(); await w.write(blob); await w.close(); } else download(blob, name);
    } catch (e) { bad.push(`${R.name} ${r.fy} ${r.kind}: ${e.message}`); }
  }
  $('coPdf').disabled = false; $('coState').textContent = `PDF ${all.length - bad.length}건 저장${dir ? '(고른 폴더)' : ''}`;
  if (bad.length) showAlert(bad.join('\n'), { title: 'PDF 저장 — 받지 못한 것' });
}

/* 엑셀 한 파일 — 요약·감사보고서·재무제표·주석·중요성·신용정보·대사(백만원) */
async function downloadXlsx() {
  const day = today();
  const payload = { made: day, settings: { from: $('coFrom').value, to: $('coTo').value, inq: $('coInq').value },
    companies: [...st.res.values()].map((R) => ({ name: R.name, biz: bizFmt(R.biz), corp_code: R.corp_code, summary: R.summary, reports: R.reports, fin: R.fin.map((f) => ({ fy: f.fy, kind: f.kind, tables: f.tables, notes: f.notes })),
      materiality: R.materiality, audit: R.audit, credit: R.credit ? { inq: R.credit.inq, summary: R.credit.summary, sections: (R.credit.sections || []).map((x) => ({ title: x.name, cols: x.cols, rows: x.rows })), note: R.credit.note } : null, recon: R.recon })) };
  try {
    await saveFile(`회사조회_${st.res.size}개사_${day}.xlsx`, '.xlsx', '엑셀', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', async () => {
      const o = await py('co_xlsx', [payload]); return new Blob([b2u(o.b64)], { type: o.type });
    });
  } catch (e) { showAlert(e.message, { title: '엑셀 다운로드' }); }
}
function reset() {
  st.basket.clear(); st.res.clear(); st.cur = null; $('coHits').hidden = true; $('coHits').innerHTML = ''; $('coQ').value = ''; $('coState').textContent = '';
  chips(); render(); $('coXlsx').disabled = $('coPdf').disabled = true;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
document.addEventListener('qc:tab', (e) => { if (e.detail === 'co') build(); });
