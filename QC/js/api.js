/* GitHub(정적) 사이트용 api.js — 서버가 없는 곳에서 js/api.js 자리에 들어간다(qc_static_build.py 가 바꿔 끼운다, 2026-10-08).
 *
 * 되는 것: 회계법인 이름 찾기(qc/firms.json) · 기본 서식 · 심의안 초안 작성·hwpx·강평·평가표(엑셀, Pyodide)
 * 전자공시(2026-10-08 추가): window.QC_RELAY(구글 Apps Script 중계, relay/Code.gs)가 있으면
 *   보고서 목록(list.json)·사업보고서 원문(document.xml)·기업개황(company.json)을 중계로 받고,
 *   원문 해석은 서버와 같은 파이썬(py/qc_firm.py = dart_firm.py 의 순수 함수)을 브라우저(Pyodide)에서 돌린다.
 *   외감회사대사·외부감사보고서 수: 공시통합검색(dsab007)을 중계가 받고, 대사·엑셀은 py/qc_audited.py(= services/qc_audited.py)를 Pyodide 로.
 *   심의안 미리보기: qc/static/hwp_preview.js(rhwp WebAssembly).
 * 안 되는 것: 사업보고서 PDF 내려받기(→ 전자공시 화면을 새 창으로 연다).
 */
export class ApiError extends Error {
  constructor(status, message, data) { super(message); this.name = 'ApiError'; this.status = status; this.data = data; }
}
const only = (what) => new ApiError(503, `「${what}」 기능은 이 사이트(서버 없음)에서는 할 수 없습니다. 개발서버 화면에서 [정보 내보내기(JSON)]로 받은 파일을 왼쪽 [회계법인 정보 불러오기(JSON)]로 불러오세요.`);
const norm = (s) => String(s || '').replace(/\s+/g, '').replace(/[()（）㈜]|주식회사|유한회사/g, '').toLowerCase();
let FIRMS = null;
async function firms(q) {
  if (!FIRMS) { const r = await fetch('qc/firms.json', { cache: 'no-store' }); if (!r.ok) throw new ApiError(r.status, '회계법인 목록(qc/firms.json)을 받지 못했습니다.'); FIRMS = await r.json(); }
  const want = norm(q).replace('회계법인', ''); if (!want) return { items: [] };
  const items = FIRMS.filter(f => norm(f.corp_name).replace('회계법인', '').includes(want)).sort((a, b) => a.corp_name.length - b.corp_name.length || a.corp_name.localeCompare(b.corp_name)).slice(0, 50);
  return { items };
}
/* ── 전자공시 중계 ── */
const relayUrl = () => { let v = ''; try { v = localStorage.getItem('qc.relay') || ''; } catch { /* */ } return v || window.QC_RELAY || ''; };
export const hasRelay = () => !!relayUrl();
/* 심사·조서 검토(2026-11-27) — 중계의 새 기능(wiki · kasb · ai)과 전자공시 원문. 열람 암호가 있으면 함께 보낸다 */
export const relayCall = (payload) => relayPost({ ...payload, ...(payload.op === 'ai' || payload.op === 'fetch' ? creds() : {}) });
/* 저장 위치를 매번 같게(제출자료 대사(New)) — 브라우저의 「다른 이름으로 저장」 창에 고정 id 를 줘서 지난번 폴더에서 열린다. 창을 지원하지 않으면 보통 내려받기.
 * 창은 클릭 직후에만 열 수 있으므로 파일을 만들기 전에 먼저 연다. makeBlob() 이 파일 내용을 돌려준다. 취소하면 false. */
export async function saveFile(name, ext, desc, mime, makeBlob) {
  let h = null;
  if (window.QC_NEW && window.showSaveFilePicker) {
    try { h = await window.showSaveFilePicker({ id: 'qc-save', suggestedName: name, types: [{ description: desc, accept: { [mime]: [ext] } }] }); }
    catch (e) { if (e && e.name === 'AbortError') return false; h = null; }
  }
  const blob = await makeBlob();
  if (h) { const w = await h.createWritable(); await w.write(blob); await w.close(); return true; }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); return true;
}
export const dartDocZip = async (rcept) => (await relay({ op: 'doc', rcept_no: rcept })).b64;
export const dartList = async (corp, bgn, end, page = 1) => { const d = (await relay({ op: 'list', corp_code: corp, bgn_de: bgn, end_de: end, page_no: String(page) })).data || {}; dartCheck(d); return d; };   // 회사 조회 탭 — 외부감사 관련 공시(감사보고서) 목록
export const dartCompany = async (corp) => (await relay({ op: 'company', corp_code: corp })).data || {};   // 전자공시 기업개황(신용정보 조회로 보낼 때 사업자번호 찾기 — qc_creport_send.js)
async function relay(params) {
  const url = relayUrl(); if (!url) throw only('전자공시 조회(중계 주소 없음)');
  let r; try { r = await fetch(`${url}?${new URLSearchParams(params)}`, { redirect: 'follow' }); } catch (e) { throw new ApiError(502, `전자공시 중계(구글 Apps Script)에 연결하지 못했습니다: ${e.message || e}`); }
  if (!r.ok) throw new ApiError(r.status, `전자공시 중계가 응답하지 않았습니다(${r.status}).`);
  let d; try { d = await r.json(); } catch { throw new ApiError(502, '전자공시 중계의 응답을 읽지 못했습니다(웹 앱 액세스 권한이 「모든 사용자」인지 확인하세요).'); }
  if (!d.ok) throw new ApiError(502, d.error || '전자공시 중계 오류');
  return d;
}
const DART_HELP = { '010': '등록되지 않은 OpenDART 인증키입니다(중계의 DART_KEY 확인).', '011': '사용할 수 없는 OpenDART 인증키입니다.', '012': '접근할 수 없는 IP 입니다.', '020': 'OpenDART 하루 요청 한도를 넘었습니다. 내일 다시 해 주세요.', '100': 'OpenDART 요청 값이 올바르지 않습니다.', '800': 'OpenDART 시스템 점검 중입니다.', '900': 'OpenDART 정의되지 않은 오류입니다.' };
function dartCheck(p) { const s = String((p || {}).status || ''); if (s === '000' || s === '' || s === '013') return; throw new ApiError(502, DART_HELP[s] || `OpenDART 오류(${s}): ${(p || {}).message || '내용 없음'}`); }
const REPORT_RE = /회계법인사업보고서\s*\((\d{4})\.(\d{2})\)/;
const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
/* 서버 dart_firm.list_reports 와 같은 규칙: 최근 years 개 사업연도의 회계법인사업보고서(정정 포함), 최신순 */
const LISTS = new Map();   /* 같은 법인·기간은 한 번만 받는다(OpenDART 하루 한도 아끼기) */
function listReports(corp, years) {
  const k = `${corp}|${years}`; if (!LISTS.has(k)) { const p = fetchReports(corp, years); LISTS.set(k, p); p.catch(() => LISTS.delete(k)); }
  return LISTS.get(k);
}
async function fetchReports(corp, years) {
  const today = new Date(); const items = []; let corpName = '';
  for (let page = 1; page <= 20; page++) {
    const p = (await relay({ op: 'list', corp_code: corp, bgn_de: `${today.getFullYear() - years - 1}0101`, end_de: ymd(today), page_no: page })).data || {};
    if (String(p.status) === '013') break;
    dartCheck(p);
    for (const it of p.list || []) {
      const name = String(it.report_nm || ''); const m = REPORT_RE.exec(name); if (!m) continue;
      corpName = corpName || String(it.corp_name || ''); const year = +m[1], month = +m[2];
      if (year < today.getFullYear() - years) continue;
      items.push({ rcept_no: it.rcept_no, rcept_dt: it.rcept_dt, report_nm: name, period: `${year}.${m[2]}`, year, month, corrected: name.includes('정정'), viewer_url: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${it.rcept_no}` });
    }
    if (page >= +(p.total_page || 1)) break;
  }
  items.sort((a, b) => (b.period + b.rcept_dt).localeCompare(a.period + a.rcept_dt));
  return { corp_code: corp, corp_name: corpName, items };
}
const PARSED = new Map();
function parsed(no) {
  if (!PARSED.has(no)) {
    const p = (async () => { const d = await relay({ op: 'doc', rcept_no: no }); return JSON.parse(await window.QcStatic.parseFirm(d.b64, no)); })();
    PARSED.set(no, p); p.catch(() => PARSED.delete(no));
  }
  return PARSED.get(no).then(x => JSON.parse(JSON.stringify(x)));
}
const fmtBiz = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : (v || null); };
const fmtCorp = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length === 13 ? `${d.slice(0, 6)}-${d.slice(6)}` : (v || null); };
const why = (e) => String((e && e.message) || e);
/* 서버 dart_firm.firm_profile 과 같은 순서: 당기 보고서 + 전년도(같은 달) 보고서의 인원현황 + 기업개황 등록번호 */
async function firmProfile(no, corp) {
  const reports = await listReports(corp, 7);
  const cur = reports.items.find(r => r.rcept_no === no); if (!cur) throw new ApiError(422, '그 접수번호는 이 회계법인의 사업보고서 목록에 없습니다.');
  const result = await parsed(no);
  const prevYear = cur.year - 1, month = cur.month, mm = String(month).padStart(2, '0');
  const prevs = reports.items.filter(r => r.year === prevYear && r.month === month); let prevInfo = null;
  if (prevs.length) {
    const prev = prevs.reduce((a, b) => (b.rcept_dt > a.rcept_dt ? b : a));
    try { const pr = await parsed(prev.rcept_no); for (const k of Object.keys(result.staff)) result.staff[k][1] = pr.staff[k][0]; prevInfo = { rcept_no: prev.rcept_no, report_nm: prev.report_nm, period: prev.period }; }
    catch (e) { result.warnings.push(`전년도 사업보고서(${prev.report_nm})를 읽지 못해 인원현황 전기가 비었습니다: ${why(e)}`); }
  } else result.warnings.push(`전년도(${prevYear}.${mm}) 사업보고서가 없어 인원현황 전기가 비었습니다.`);
  Object.assign(result, { corp_code: corp, corp_name: reports.corp_name, report_nm: cur.report_nm, period: cur.period, year: cur.year, month: cur.month, prev_period: `${prevYear}.${mm}`, prev: prevInfo });
  try { const c = (await relay({ op: 'company', corp_code: corp })).data || {}; dartCheck(c); result.general.biz_no = fmtBiz(c.bizr_no); result.general.corp_no = fmtCorp(c.jurir_no); }
  catch (e) { result.general.biz_no = result.general.corp_no = null; result.warnings.push(`사업자·법인등록번호를 기업개황에서 읽지 못했습니다: ${why(e)}`); }
  return result;
}

/* ── 외감회사대사(서버 /qc/audited · /qc/audited.xlsx · /qc/reconcile 와 같은 결과) ── */
const PAGES = new Map();   /* 같은 제출인·기간의 검색은 한 번만 */
const PAGE_SEED = ['9aa88164b2041ec3', 'c45d2eec2065e4bf', '4c5154a464d44c4d', '015ddd6f24d7be2f'];
function dsabPages(filer, s, e) {
  const k = `${filer}|${s}|${e}`;
  /* 구글 Apps Script 가 가끔 「사용할 수 없는 주소」로 전자공시 호출을 놓친다 — 두 번까지 다시 부른다(2026-11-13) */
  const ask = async (left) => { try { return (await relay({ op: 'dsab', filer, start: s.replace(/-/g, ''), end: e.replace(/-/g, '') })).pages || []; } catch (x) { if (left <= 0) throw x; await new Promise((r) => setTimeout(r, 1500)); return ask(left - 1); } };
  if (!PAGES.has(k)) { const p = ask(2); PAGES.set(k, p); p.catch(() => PAGES.delete(k)); }
  return PAGES.get(k);
}
async function auditCtx(get) {
  if (!hasRelay()) throw only('전자공시 감사보고서 검색(외감회사대사)');
  const filer = String(get('filer') || '').replace(/\s+/g, ''); if (filer.length < 2) throw new ApiError(422, '제출인명(회계법인명)이 비었습니다.');
  let s, e; try { [s, e] = JSON.parse(await window.QcStatic.audited('web_period', [get('start') || '', get('end') || ''])); } catch (x) { throw new ApiError(422, why(x)); }
  const pages = JSON.stringify(await dsabPages(filer, s, e));
  return { filer, s, e, pages, mx: get('max_period') || '', mn: get('min_period') || '' };
}
const pyCall = async (fn, args) => { try { return await window.QcStatic.audited(fn, args); } catch (x) { throw new ApiError(422, why(x)); } };
async function b64of(file) { const u = new Uint8Array(await file.arrayBuffer()); let out = ''; for (let i = 0; i < u.length; i += 0x8000) out += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(out); }
async function reconcileCall(fd, asXlsx) {
  const c = await auditCtx((k) => fd.get(k)); const f = fd.get('file');
  return { c, out: await pyCall('web_reconcile', [c.pages, await b64of(f), f.name || '', c.filer, +(fd.get('year') || 0), c.s, c.e, c.mx, c.mn, asXlsx, fd.get('aliases') || '']) };
}
/** qc.js reconDownload 의 정적 사이트판: 서버 주소 대신 브라우저에서 엑셀을 만든다 → { blob, name } */
export async function staticDownload(url, body) {
  if (url.includes('/qc/audited.xlsx')) {
    const q = new URLSearchParams(url.split('?')[1] || ''); const c = await auditCtx((k) => q.get(k));
    return { blob: await pyCall('web_audited_xlsx', [c.pages, c.filer, c.s, c.e, c.mx, c.mn]), name: `외감대상회사_${c.filer}_${c.e.slice(2).replace(/-/g, '')}.xlsx` };
  }
  if (url.includes('/qc/reconcile')) {
    const { c, out } = await reconcileCall(body, true); const y = +(body.get('year') || 0);
    return { blob: out, name: `외감회사대사_${c.filer}_${y === -1 ? '전체' : (y || '')}.xlsx` };
  }
  throw only(url);
}

const qcApi = {
  async get(path) {
    if (path.startsWith('/qc/templates')) return { templates: [], active_id: null, builtin: 'qc/templates/심의안.hwpx' };
    if (path.startsWith('/qc/firms?')) return firms(new URLSearchParams(path.split('?')[1]).get('q'));
    if (path.startsWith('/qc/firms/')) {
      if (!hasRelay()) throw only('전자공시 사업보고서 목록 조회');
      const [, code] = /^\/qc\/firms\/(\d{8})\/reports/.exec(path) || []; if (!code) throw only(path);
      const years = +(new URLSearchParams(path.split('?')[1] || '').get('years') || 5);
      const out = await listReports(code, years);
      if (!out.items.length) throw new ApiError(404, `최근 ${years}개 사업연도의 회계법인사업보고서가 전자공시에 없습니다.`);
      return out;
    }
    if (path.startsWith('/qc/reports/')) {
      if (!hasRelay()) throw only('사업보고서 원문 읽기');
      const m = /^\/qc\/reports\/(\d{14})\/profile\?corp_code=(\d{8})/.exec(path); if (!m) throw only(path);
      return firmProfile(m[1], m[2]);
    }
    if (path.startsWith('/qc/audited?')) {
      const q = new URLSearchParams(path.split('?')[1]); const c = await auditCtx((k) => q.get(k));
      return JSON.parse(await pyCall('web_audited', [c.pages, c.filer, c.s, c.e, c.mx, c.mn]));
    }
    throw only(path);
  },
  async post(path) { throw only(path); },
  async put(path) { throw only(path); },
  async patch(path) { throw only(path); },
  async del() { throw only('서식 지우기'); },
  async upload(path, fd) {
    if (path === '/qc/reconcile') return JSON.parse((await reconcileCall(fd, false)).out);
    throw only('서식 올리기');
  },
  async postBlob(path, body) {
    if (path === '/agenda/hwp/pdf') {   /* 서버 변환기(rhwp)의 브라우저판으로 그린 HTML 미리보기 */
      const { previewHtml } = await import('../qc/static/hwp_preview.js');
      try { return await previewHtml(body); } catch (e) { throw new ApiError(500, `미리보기를 만들지 못했습니다: ${e.message || e}`); }
    }
    throw only(path);
  },
  async downloadPost(path) { throw only(path); },
};


/* ══ [품감] 개별선정 — GitHub(정적) 사이트판(2026-10-15) ══════════════════════════════════════════
 * 개발서버의 /qc-sample/* · /finstmt/* 를 대신한다.
 *   계산·해석: 서버와 같은 파이썬(py/gumiho.zip)을 브라우저(Pyodide)에서 — window.QcStatic.sample(이름, 인자)
 *   공유 자료(감리일정·명부·인뎁스 서식·관리자 조정): 구글 Apps Script 중계의 store(내 드라이브 폴더 하나, 이름마다 파일 하나를 덮어씀)
 *     — 품감 일정·명부 보기는 열람 암호, 서식은 누구나, 올리기·지우기는 관리자 확인(관리자 구글 이메일 + 관리자 암호, 2중) — 이 브라우저에 기억 (2026-10-16 사용자 지정)
 *   사전제출자료·대사 자료: 이 브라우저 안에서만 읽는다(중계·GitHub 어디에도 보내지 않음)
 *   감사보고서 PDF: 공시뷰어가 주는 파일 이름 머리글을 중계가 읽지 못해 → 전자공시 화면을 새 창으로 연다 */
const store = (k) => [() => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  (v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* */ } }];
const [getPass, setPass] = store('qc.pass');     /* 관리자 암호 — 관리자 확인 때만 */
const [getEmail, setEmail] = store('qc.email');  /* 관리자 이메일 — 관리자 확인 때만 */
const [getView, setView] = store('qc.view');     /* 열람 암호 */
if (getPass() && !getEmail() && !getView()) { setView(getPass()); setPass(''); }   /* 예전 판은 열람 암호를 qc.pass 에 두었다 */
const adminCreds = () => ({ pass: getPass(), email: getEmail() });
const creds = () => (getEmail() && getPass() ? adminCreds() : { pass: getView(), email: '' });
/* 중계가 응답하지 않으면 화면이 통째로 멈춘다 — 20초면 끊고 오류로 돌려준다(2026-11-24) */
const RELAY_WAIT = 20000;
/* 전자공시 원문(doc)·검색(dsab)·AI 는 중계가 오래 걸릴 수 있다(원문 15~90초) — 이런 호출만 더 기다린다(2026-11-27). 나머지(암호 확인 등)는 20초 */
const RELAY_WAIT_OP = { doc: 120000, api: 120000, web: 120000, dsab: 150000, store_get: 60000, store_list: 60000, wiki: 60000, kasb: 40000, ai: 150000 };
async function relayPost(payload) {
  const url = relayUrl(); if (!url) throw new ApiError(503, '전자공시 중계(구글 Apps Script) 주소가 없습니다(qc/static/relay_config.js).');
  const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), RELAY_WAIT_OP[payload.op] || RELAY_WAIT);
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow', signal: ac.signal }); }
  catch (e) { throw new ApiError(502, ac.signal.aborted ? '중계(구글 Apps Script)가 제때 응답하지 않았습니다.' : `중계(구글 Apps Script)에 연결하지 못했습니다: ${e.message || e}`); }
  finally { clearTimeout(timer); }
  let d; try { d = await r.json(); } catch { throw new ApiError(502, '중계의 응답을 읽지 못했습니다(웹 앱 액세스 권한이 「모든 사용자」인지 확인하세요).'); }
  if (!d.ok) throw new ApiError(/암호/.test(d.error || '') ? 401 : 502, d.error || '중계 오류');
  return d;
}
/* GitHub 에 실은 공유 자료(QC/data/ — backend/scripts/qc_data_pack.py, 2026-10-16 사용자 지정)
 *   품감 일정·설정·명부는 열람 암호로 잠겨 있다(공개 저장소라) — 열람 확인을 통과한 이 브라우저에서만 푼다(AES-GCM, 키 = PBKDF2(열람 암호)).
 *   인뎁스 서식은 그대로. 관리자가 사이트에서 새로 올린 자료(드라이브)가 이 파일보다 새것이면 그것을 쓴다. */
let LOCAL = null;
const localManifest = () => (LOCAL ||= fetch('data/manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const unseal = async (key, bytes) => new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12)));
const KEYS = new Map();
async function localKey(pass) {
  const m = await localManifest(); if (!m || !pass || !(crypto && crypto.subtle)) return null;
  if (!KEYS.has(pass)) KEYS.set(pass, (async () => {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(m.salt), iterations: m.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    try { return (await unseal(key, unb64(m.check))) === 'qc-view-ok' ? key : null; } catch { return null; }
  })());
  return KEYS.get(pass);
}
async function localGet(name) {
  const m = await localManifest(); const it = m && m.items && m.items[name]; if (!it) return null;
  const r = await fetch(`data/${it.file}`, { cache: 'no-store' }); if (!r.ok) return null;
  if (!it.enc) return r.text();
  let key = await localKey(getView());
  if (!key) { await needView(); key = await localKey(getView()); }
  if (!key) throw new ApiError(401, '품감 일정·명부는 열람 암호가 필요합니다.');
  return unseal(key, new Uint8Array(await r.arrayBuffer()));
}
/* 열람 암호 확인 — GitHub 자료로 먼저(중계 없이도), 안 되면 중계(스크립트 속성 VIEW_PASS) */
async function viewOk(pass) {
  if (!pass) return false; if (await localKey(pass)) return true;
  try { return !!(await relayPost({ op: 'auth', pass })).view; } catch { return false; }
}
let ROLE = null;   /* { view, admin } */
/* 관리자 이메일은 글자로 두지 않고 지문(SHA-256)만 견준다(2026-10-16 사용자 지정 — 페이지 코드에서 주소가 보이지 않게) */
async function seedOk(email) {
  const t = String(email || '').trim().toLowerCase(); if (!t || !(crypto && crypto.subtle)) return false;
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return h === [...PAGE_SEED].reverse().join('');
}
async function role(force = false) {
  if (ROLE && !force) return ROLE;
  let admin = false;
  if (getEmail() && getPass() && await seedOk(getEmail())) { try { admin = !!(await relayPost({ op: 'auth', ...adminCreds() })).admin; } catch { /* */ } }
  return (ROLE = { view: admin || await viewOk(getView()), admin });
}
/** 관리자 확인 — 관리자 구글 이메일 + 관리자 암호 둘 다(2중 확인, 이 브라우저에 기억). 서식·일정·명부를 올리거나 지울 때만 필요(2026-10-16 사용자 지정).
 *  이메일은 이 페이지에서 지문으로, 암호는 중계(Apps Script)의 스크립트 속성 ADMIN_PASS 와 견준다(암호는 사이트 코드에 없음). 맞으면 { view, admin } */
export async function askPass(message = '') {
  const { showForm, showAlert } = await import('./ui/dialog.js');
  setTimeout(() => {
    const e = document.querySelector('#kd-f0'); if (e) { e.type = 'email'; e.autocomplete = 'email'; }
    const w = document.querySelector('#kd-f1'); if (w) { w.type = 'password'; w.autocomplete = 'current-password'; }
  }, 0);
  const v = await showForm({ title: '관리자 확인', okText: '확인',
    description: `${message ? message + '\n\n' : ''}관리자 구글 이메일 주소와 관리자 암호를 입력하세요.\n서식·일정·명부를 올릴 때만 필요하며, 이 브라우저가 기억합니다.`,
    fields: [{ name: 'email', label: '관리자 이메일', placeholder: 'ooo@gmail.com', required: true },
             { name: 'pass', label: '관리자 암호', placeholder: '관리자 암호', required: true }] });
  if (v == null) return ROLE || { view: false, admin: false };
  if (!(await seedOk(v.email))) { await showAlert('관리자 이메일 주소가 아닙니다.', { title: '관리자 확인' }); return ROLE || { view: false, admin: false }; }
  const old = creds(); setEmail(String(v.email).trim().toLowerCase()); setPass(String(v.pass).trim()); const r = await role(true);
  if (!r.admin) { setPass(old.pass); setEmail(old.email); ROLE = null; await showAlert('관리자 암호가 맞지 않습니다.', { title: '관리자 확인' }); }
  return r;
}
/** 열람 확인 — 품감 일정·명부를 볼 때만(2026-10-16 사용자 지정). 열람 암호, 이 브라우저에 기억 */
async function askView() {
  const { showPrompt, showAlert } = await import('./ui/dialog.js');
  setTimeout(() => { const i = document.querySelector('#kd-f0'); if (i) i.type = 'password'; }, 0);
  const v = await showPrompt('품감 일정·명부를 보려면 열람 암호를 넣어 주세요.\n한 번만 넣으면 이 브라우저가 기억합니다.', { title: '열람 확인', placeholder: '열람 암호', okText: '확인' });
  if (v == null) return ROLE || { view: false, admin: false };
  const t = String(v).trim();
  if (!(await viewOk(t))) { await showAlert('열람 암호가 맞지 않습니다.', { title: '열람 확인' }); return ROLE || { view: false, admin: false }; }
  setView(t); return role(true);
}
let viewAsk = null;   /* 여러 자료를 한꺼번에 읽어도 열람 확인 창은 한 번만 */
const needView = () => (viewAsk ||= askView().finally(() => { viewAsk = null; }));
const STORE = new Map();
const OPEN_TO_ALL = (name) => /^tpl_/.test(name);   /* 인뎁스 서식은 암호 없이 — 품감 일정·설정·명부만 열람 확인 */
async function storeGet(name) {
  if (STORE.has(name)) return STORE.get(name);
  if (!OPEN_TO_ALL(name) && !(await role()).view) {
    const r = await needView(); if (!r.view) throw new ApiError(401, '품감 일정·명부는 열람 암호가 필요합니다.');
  }
  const p = (async () => {
    let d = null, err = null;
    try { d = await relayPost({ op: 'store_get', ...creds(), name }); } catch (e) { err = e; }   /* 중계가 없거나 예전 판이어도 GitHub 자료로 */
    const m = await localManifest();
    if (d && d.exists && !(m && m.items && m.items[name] && String(d.updated || '') < String(m.made || ''))) return d.data;   /* 드라이브 쪽이 더 새것 */
    const loc = await localGet(name); if (loc != null) return loc;
    if (d) return d.exists ? d.data : '';
    throw err;
  })();
  STORE.set(name, p); p.catch(() => STORE.delete(name)); return p;
}
async function storePut(name, data) {
  if (!(await role()).admin) { const r = await askPass(); if (!r.admin) throw new ApiError(403, '관리자 확인(구글 이메일 + 관리자 암호)이 필요합니다.'); }
  const d = await relayPost({ op: 'store_put', ...adminCreds(), name, data }); STORE.set(name, Promise.resolve(data)); return d;
}
const jsonOf = async (name, empty) => { const t = await storeGet(name); try { return t ? JSON.parse(t) : empty; } catch { return empty; } };
/* 파이썬 한 번 부르기 — 오류는 서버와 같은 꼴(status·detail) */
async function py(fn, args) {
  if (!window.QcStatic || !window.QcStatic.sample) throw new ApiError(503, '브라우저 파이썬(qc/static/qc_static.js)이 없습니다.');
  let out; try { out = await window.QcStatic.sample(fn, args); } catch (e) { throw new ApiError(500, `처리 중 오류: ${e.message || e}`); }
  if (out && out.error) { const d = out.error.detail; const e = new ApiError(out.error.status, typeof d === 'string' ? d : (d && d.message) || '처리하지 못했습니다.', d); e.detail = d; throw e; }
  return out;
}
const fileB64 = async (f) => ({ name: f.name || '파일', b64: await b64of(f) });
const KINDS = { full: '상근용', part: '비상근용' };
const nowIso = () => new Date().toISOString().slice(0, 19) + '+00:00';
const binResponse = (o) => { const bin = atob(o.b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Response(new Blob([u], { type: o.type || 'application/octet-stream' }), { status: 200, headers: { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(o.name)}` } }); };
const jsonResponse = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
async function scheduleParts() { return { xlsx: await storeGet('schedule_xlsx'), settings: await jsonOf('settings_json', {}) }; }

async function sampleGet(path) {
  const [p, qs] = path.split('?'); const q = new URLSearchParams(qs || '');
  if (p === '/qc-sample/templates') {
    const out = [];
    for (const [kind, label] of Object.entries(KINDS)) { const m = await jsonOf(`tpl_${kind}_meta`, null); out.push({ kind, label, ready: !!m, name: m && m.name, size: m && m.size, date: m && m.date, by: m && m.by }); }
    return out;
  }
  if (p === '/qc-sample/schedule') { const { xlsx, settings } = await scheduleParts(); return py('schedule_view', [xlsx, settings]); }
  if (p === '/qc-sample/holidays') return py('holidays', [q.get('start'), q.get('end')]);
  if (p === '/qc-sample/registers') {
    const regs = {}; for (const k of ['prev', 'next', 'review', 'screened']) regs[k] = await jsonOf(`register_${k}`, null);
    return py('registers_view', [regs, q.get('firm') || '']);
  }
  if (p === '/finstmt/companies') return py('companies', [q.get('q') || '']);
  return null;
}
async function sampleUpload(path, fd) {
  const [p, qs] = path.split('?'); const q = new URLSearchParams(qs || ''); const fy = fd.get('fy') ? Number(fd.get('fy')) : null;
  if (p === '/qc-sample/parse') return py('parse', [fd.get('file').name, await b64of(fd.get('file')), fy]);
  if (p === '/qc-sample/reconcile') return py('reconcile', [await Promise.all(fd.getAll('files').map(fileB64)), fy]);
  if (p === '/qc-sample/review') return py('review', [await Promise.all(fd.getAll('files').map(fileB64)), await Promise.all(fd.getAll('firm_files').map(fileB64)), fy, await Promise.all(fd.getAll('auto_files').map(fileB64))]);   // [품감] 통합 — 제출자료 대사 한 번에
  if (p === '/qc-sample/other') return py('other', [await fileB64(fd.get('presubmit')), await Promise.all(fd.getAll('files').map(fileB64)), fy]);
  let m = /^\/qc-sample\/templates\/(full|part)$/.exec(p);
  if (m) {
    const f = fd.get('file'); const b64 = await b64of(f); await py('template_check', [f.name, b64]);
    const meta = { name: f.name, size: f.size, date: nowIso(), by: '관리자' };
    await storePut(`tpl_${m[1]}`, b64); await storePut(`tpl_${m[1]}_meta`, JSON.stringify(meta)); return { ok: true, ...meta };
  }
  if (p === '/qc-sample/schedule') {
    const f = fd.get('file'); const b64 = await b64of(f); const res = await py('schedule_check', [b64]);
    const settings = await jsonOf('settings_json', {}); settings.schedule = { name: f.name, date: nowIso(), by: '관리자' };
    await storePut('schedule_xlsx', b64); await storePut('settings_json', JSON.stringify(settings)); return res;
  }
  m = /^\/qc-sample\/registers\/(prev|next|review|screened)$/.exec(p);
  if (m) {
    const f = fd.get('file'); const mode = q.get('mode') || 'replace';
    const old = mode === 'append' ? await jsonOf(`register_${m[1]}`, null) : null;
    const r = await py('register_upload', [m[1], f.name, await b64of(f), mode, old]);
    await storePut(`register_${m[1]}`, JSON.stringify(r.register)); return r.result;
  }
  return null;
}
async function scheduleEdit(fn, args) {
  const { xlsx, settings } = await scheduleParts(); const r = await py(fn, fn === 'schedule_meetings' ? [settings, ...args] : [xlsx, settings, ...args]);
  if (JSON.stringify(r.settings) !== JSON.stringify(settings)) await storePut('settings_json', JSON.stringify(r.settings));
  return r.result;
}
/** qc_sample.js 의 call() 자리(서버 주소 /api/v1/… 를 그대로 받아 Response 꼴로 돌려준다) */
async function fetchRaw(url, options = {}) {
  const u = new URL(url, location.href); const p = u.pathname.replace(/^.*\/api\/v1/, ''); const q = u.searchParams;
  try {
    let m = /^\/qc-sample\/templates\/(full|part)$/.exec(p);
    if (m) { const b64 = await storeGet(`tpl_${m[1]}`); if (!b64) throw new ApiError(404, `${KINDS[m[1]]} 서식이 아직 없습니다. 관리자가 올려 주세요.`);
      const meta = await jsonOf(`tpl_${m[1]}_meta`, {}); return binResponse({ b64, name: meta.name || `in-depth_AR_Format_${KINDS[m[1]]}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); }
    if (p === '/qc-sample/indepth') {
      const body = JSON.parse(options.body || '{}'); const tpl = await storeGet(`tpl_${body.kind}`);
      return binResponse(await py('indepth', [body, tpl]));
    }
    if (p === '/finstmt/dart/report-versions') return jsonResponse(await py('versions', [q.get('company'), +q.get('year'), q.get('basis') || 'indi', +(q.get('fiscal_month') || 12), q.get('corp_code') || '', q.get('auditor') || '']));
    if (p === '/qc-sample/opinion-basis') return jsonResponse(await py('opinion_basis', [q.get('company'), +q.get('year'), +(q.get('fiscal_month') || 12), q.get('corp_code') || '', q.get('auditor') || '']));
    m = /^\/qc-sample\/dart\/pdf\/(\d{14})$/.exec(p);
    if (m) { window.open(`https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${m[1]}`, '_blank', 'noopener');
      throw new ApiError(409, '이 사이트에서는 PDF 를 바로 받지 못해 전자공시 화면을 새 창으로 열었습니다 — 그 화면의 [다운로드]로 받으세요.'); }
    throw only(p);
  } catch (e) { const err = new Error(e.message || String(e)); err.status = e.status || 500; err.detail = e.detail !== undefined ? e.detail : e.message; throw err; }
}
/** [품감] 심의안의 조직·개별 조서(엑셀) — 서버 /qc/workpaper 대신 */
export async function staticWorkpaper(kind, payload, templateBlob) {
  let tpl = '';
  if (kind === 'org') tpl = await b64of(templateBlob);
  else tpl = (await storeGet('tpl_full')) || (await storeGet('tpl_part'));
  const o = await py('workpaper', [kind, payload, tpl]);
  const r = binResponse(o); return { blob: await r.blob(), name: o.name };
}

export const api = {
  fetchRaw, askPass, askView,
  /* 열람 확인 창을 띄우지 않고, 이 브라우저가 품감 일정·명부를 볼 수 있는지만 본다(2026-11-24) */
  async canView() { try { return !!(await role()).view; } catch { return false; } },
  async get(path) {
    if (path.startsWith('/qc-sample/') || path.startsWith('/finstmt/')) { const r = await sampleGet(path); if (r !== null) return r; throw only(path); }
    return qcApi.get(path);
  },
  async upload(path, fd) {
    if (path.startsWith('/qc-sample/')) { const r = await sampleUpload(path, fd); if (r !== null) return r; throw only(path); }
    return qcApi.upload(path, fd);
  },
  async put(path, body) {
    if (path === '/qc-sample/schedule/firm') return scheduleEdit('schedule_firm', [body, false]);
    if (path === '/qc-sample/schedule/meetings') return scheduleEdit('schedule_meetings', [body.rules || {}]);
    return qcApi.put(path, body);
  },
  async del(path) {
    if (path.startsWith('/qc-sample/schedule/firm')) return scheduleEdit('schedule_firm', [{ firm: new URLSearchParams(path.split('?')[1] || '').get('firm') || '' }, true]);
    return qcApi.del(path);
  },
  post: (...a) => qcApi.post(...a), patch: (...a) => qcApi.patch(...a), postBlob: (...a) => qcApi.postBlob(...a),
  async downloadPost(path, body, fallbackName) {
    if (path !== '/qc-sample/review.xlsx') return qcApi.downloadPost(path, body, fallbackName);
    let o = null;   // 대사 결과 엑셀 — 브라우저 파이썬이 만든다
    if (window.QC_NEW) {   // New 화면 — 저장 위치는 매번 같은 곳(고정 id)
      const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const ok = await saveFile(`제출자료대사_${day}.xlsx`, '.xlsx', '엑셀', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', async () => { o = await py('review_xlsx', [body]); return binResponse(o).blob(); });
      return ok ? (o && o.name) || '' : '';
    }
    o = await py('review_xlsx', [body]); const res = binResponse(o); const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = o.name || fallbackName || '제출자료대사.xlsx'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); return o.name;
  },
};
/* 관리자 여부 = 관리자 암호를 넣었는가(중계가 확인). 이름은 없음(강조할 이름은 각자 [강조할 이름]으로) */
export const auth = { async me() { const r = await role(); return { id: 'github', name: 'GitHub', display_name: '', roles: r.admin ? ['admin'] : [] }; }, async logout() { setPass(''); setEmail(''); setView(''); ROLE = null; } };
