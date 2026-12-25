
/* ================== CẤU HÌNH & TRẠNG THÁI ================== */
window.CHECK_DON_BUILD='2026-12-21-packing-count';
const TABLE = 'don_hang'; // bảng ghi và Realtime
const READ_VIEW = 'sql_kiem_tra_don_hang';
const FAST_READ_VIEW = 'sql_kiem_tra_don_hang_loc_nhanh';
let fastViewUnavailable = false;
// Chỉ lấy các cột cần cho bảng và cập nhật dòng; không tải ảnh/thông tin không dùng.
const VIEW_COLS = 'id,ngay,ma_kh,ten_kh,dia_chi,tong_tien,ma_hd,nv_giao_hang,ngay_chuan_bi_don,ngay_giao_thanh_cong,ngay_dong_hang,nv_dong_hang,id_nv,id_trang_thai,ma_vd,ten_nv,ngay_trang_thai,id_nhan_vien,nv_quet,thong_tin_checkin,don_dong_hang';
// Đọc tên nhân viên quét trực tiếp từ View mới.
function getScannerName(row){
  return String(row?.nv_quet ?? '').trim();
}
// ID nội bộ (text); không trùng các ID vận đơn KiotViet.
const INTERNAL_STATUS = Object.freeze({CHECKED:'16', SHIPPING:'17', DELIVERED:'18', RETURNED:'19', CANCELLED:'20', PACKED:'21', PRINTED:'22'});
// Chỉ chuyển các mã cũ có số 0 đứng trước; không đổi ID KiotViet 1–12, 15.
const LEGACY_STATUS = Object.freeze({'01':'16','02':'17','03':'18','04':'19','05':'20','06':'21'});
let STATUS_CATALOG = [];
const statusRowOptionsCache=new Map();
async function loadStatusCatalog(){
  const {data,error}=await supa.from('giao_hang_trang_thai').select('id_trang_thai,trang_thai').order('id_trang_thai');
  if(error) throw error;
  STATUS_CATALOG = (data||[]).map(x=>[String(x.id_trang_thai),String(x.trang_thai)]).sort((a,b)=>Number(a[0])-Number(b[0]));
  statusRowOptionsCache.clear();
}
function statusId(value){
  const code = String(value ?? '').trim();
  if(!code) return null;
  if(!STATUS_CATALOG.some(([id])=>id===code)) throw new Error('Không tìm thấy mã trạng thái: '+code);
  return code;
}
function statusOptionLabel(id,name){
  // Phân biệt hai nhóm khi tên giống nhau; giá trị option vẫn là ID chính xác.
  const duplicate = STATUS_CATALOG.filter(([,label])=>vnFold(label)===vnFold(name)).length > 1;
  return duplicate ? `${name} (${Number(id)>=16?'Nội bộ':'KiotViet'} - ${id})` : name;
}
function statusLabel(row){
  const id = String(row?.id_trang_thai ?? '').trim();
  return STATUS_CATALOG.find(([code]) => code === id)?.[1] || '';
}
// Tên + ID chính xác từ danh mục, kể cả trường hợp NULL/rỗng.
function describeOrderStatus(value){
  if(value===null) return 'Chưa có trạng thái (NULL)';
  if(value===undefined) return 'Không rõ trạng thái';
  const code=String(value).trim();
  if(!code) return 'Trạng thái rỗng';
  const label=STATUS_CATALOG.find(([id])=>id===code)?.[1];
  return label ? `${label} (ID ${code})` : `ID ${code}`;
}
function notifyStatusResult(message, ok=true){
  showSlideBanner((ok?'✅ ':'⚠️ ')+message, ok?'ok':'err');
  window.alert(message);
}
// Áp dụng đúng quy tắc của nút Xác nhận khi chọn ID 16 ở bảng chính.
function checkOrderEligibility(order, history){
  if(String(order.ma_vd??'').trim()!==''){
    if(!history?.length) return 'Đơn có mã vận đơn nhưng chưa có lịch sử giao hàng. Không được phép xác nhận kiểm đơn!';
    const invalid=[...new Set(history.map(h=>h.id_trang_thai).filter(id=>!['1','7','8'].includes(String(id??'').trim())))];
    if(invalid.length) return 'Không được phép xác nhận kiểm đơn!\nLịch sử có trạng thái ngoài 1, 7, 8:\n'+invalid.map(describeOrderStatus).join('\n');
  }else if(order.id_trang_thai!==null){
    return 'Không được phép xác nhận kiểm đơn!\nĐơn không có mã vận đơn đã có trạng thái: '+describeOrderStatus(order.id_trang_thai)+'.\nChỉ cho phép khi id_trang_thai là NULL.';
  }
  return '';
}
async function readOrderFromView(ma){
  const {data,error}=await restrictStaff(supa.from(READ_VIEW).select(VIEW_COLS).eq('ma_hd',ma)).maybeSingle();
  if(error) throw error;
  return data;
}

let supa = null;

// Cấu hình runtime lấy từ /api/getConfig
let APP_CONFIG = {};

// URL dự phòng đã xác nhận trên Vercel.
// Nếu /api/getConfig có trả webhook/WEBHOOK_URL thì giá trị đó sẽ được ưu tiên.
const FALLBACK_WEBHOOK_URL = 'https://n8n.clawbot.io.vn/webhook/hoadon';

/* ================== PHÂN TRANG (OFFSET-BASED) ================== */
let PAGE_SIZE = 100;     // mặc định, có thể đổi ở #pgSize
let CURRENT_PAGE = 1;    // 1-based
let TOTAL_COUNT = 0;     // tổng theo bộ lọc hiện tại
let PAGER_BUSY = false;
function setPagerBusy(busy){
  PAGER_BUSY=busy;
  document.getElementById('pager')?.setAttribute('aria-busy',String(busy));
  updatePagerUI();
}

function totalPages(){ return Math.max(1, Math.ceil(TOTAL_COUNT / PAGE_SIZE)); }
function getPageRange(){
  const from = (CURRENT_PAGE - 1) * PAGE_SIZE;
  const to   = from + PAGE_SIZE - 1;
  return { from, to };
}
function setTotalCount(n){
  TOTAL_COUNT = Number(n) || 0;
  if (CURRENT_PAGE > totalPages()) CURRENT_PAGE = totalPages();
  updatePagerUI();
}
function resetToPage1(){
  CURRENT_PAGE = 1;
  updatePagerUI();
}
function updatePagerUI(){
  const info = document.getElementById('pgInfo');
  const prev = document.getElementById('pgPrev');
  const next = document.getElementById('pgNext');
  if(info) info.textContent = PAGER_BUSY ? `Đang tải trang ${CURRENT_PAGE}…` : `Trang ${CURRENT_PAGE}/${totalPages()} — ${TOTAL_COUNT} bản ghi`;
  if(prev) prev.disabled = PAGER_BUSY || CURRENT_PAGE<=1;
  if(next) next.disabled = PAGER_BUSY || CURRENT_PAGE>=totalPages();
  const sizeSel = document.getElementById('pgSize');
  if(sizeSel && sizeSel.value !== String(PAGE_SIZE)) sizeSel.value = String(PAGE_SIZE);
}
function bindPager(){
  function goPage(target){
    if(PAGER_BUSY || !Number.isInteger(target) || target<1 || target>totalPages() || target===CURRENT_PAGE)return;
    CURRENT_PAGE=target;
    document.querySelector('.grid')?.scrollTo({top:0,behavior:'auto'});
    void reload({reuseHistory:true});
  }
  document.getElementById('pgPrev')?.addEventListener('click', ()=>goPage(CURRENT_PAGE-1));
  document.getElementById('pgNext')?.addEventListener('click', ()=>goPage(CURRENT_PAGE+1));
  document.getElementById('pgSize')?.addEventListener('change', ()=>{
    const v = parseInt(document.getElementById('pgSize').value,10) || 100;
    PAGE_SIZE = v;
    resetToPage1();
    reload({reuseHistory:true});
  });
  updatePagerUI();
}

/* ================== BẢO VỆ TRANG (KHÔNG DÙNG NV) ================== */
if (typeof window.checkAccess === 'function') { try { window.checkAccess(); } catch(_) {} }
const __ACCESS_OK__ = true;


/* filter trạng thái theo don_hang.id_trang_thai */
const STATUS_FILTER_KEY = 'dh_filter_status';
let FILTER_STATUS = 'delivery_pending'; // mặc định Chưa giao thành công
let FILTER_PRINTED = true; // mỗi lần mở/F5 luôn mặc định lọc đã có lịch sử 22
// Không lưu bộ lọc qua F5; chỉ xóa key bộ lọc cũ, không xóa phiên đăng nhập.
function normStatus(s){ return (s==null ? '' : String(s).trim().toLowerCase()); }

/* ================== TIỆN ÍCH UI ================== */
function setState(ok, msg){
  const msgEl = document.getElementById('sbMsg');
  const host  = document.getElementById('sbState');
  if (msgEl) { msgEl.textContent = msg || ''; msgEl.className = ok ? 'ok' : 'err'; }
  else if (host) { host.innerHTML = `Supabase: <b class="${ok?'ok':'err'}">${esc(msg||'')}</b>`; }
}
function esc(s){ return String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

/* ===== Banner trượt từ trên (HTML: cần <div id="slideBanner" class="slide-banner"></div>) ===== */
function showSlideBanner(msg, cls='ok'){
  const el = document.getElementById('slideBanner');
  if(!el) return;
  el.textContent = msg;
  el.className = 'slide-banner ' + cls;
  el.classList.add('show');
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(()=> el.classList.remove('show'), 4000);
}

/* ===== Định dạng ngày/giờ AN TOÀN (local time) ===== */
function parseToLocalDate(v){
  if (!v) return null;
  if (v instanceof Date && !isNaN(v)) return v;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);              // yyyy-mm-dd
  if (m) return new Date(+m[1], +m[2]-1, +m[3], 0, 0, 0);
  m = s.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})$/);          // dd-mm-yyyy hoặc dd/mm/yyyy
  if (m) return new Date(+m[3], +m[2]-1, +m[1], 0, 0, 0);
  const d = new Date(s);                                     // ISO có time/offset
  return isNaN(d) ? null : d;
}
function fmtDateHTML(v){
  const d = parseToLocalDate(v); if (!d) return '';
  const p = n => String(n).padStart(2,'0');
  const date = `${p(d.getDate())}-${p(d.getMonth()+1)}-${d.getFullYear()}`;
  const time = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return `<span class="date-time">${date} <span class="t">${time}</span></span>`;
}
function toISOStart(str){
  if(!str) return null; let y,m,d;
  if(/^\d{2}-\d{2}-\d{4}$/.test(str)){[d,m,y]=str.split('-').map(Number);}
  else if(/^\d{4}-\d{2}-\d{2}$/.test(str)){[y,m,d]=str.split('-').map(Number);}
  else return null;
  return new Date(y,m-1,d,0,0,0).toISOString();
}
function toISONextStart(str){
  if(!str) return null; let y,m,d;
  if(/^\d{2}-\d{2}-\d{4}$/.test(str)){[d,m,y]=str.split('-').map(Number);}
  else if(/^\d{4}-\d{2}-\d{2}$/.test(str)){[y,m,d]=str.split('-').map(Number);}
  else return null;
  return new Date(y,m-1,d+1,0,0,0).toISOString();
}
function toYMD(str){
  if (!str) return null;
  const m = String(str).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const dd = +d, mm = +mo;
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const p = n => String(n).padStart(2,'0');
  return `${y}-${p(mm)}-${p(dd)}`;
}
function isoToVN(ymd){
  if(!ymd) return '';
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m) return ymd;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/* ====== helper ngày ====== */
function todayYMD() {
  const d = new Date();
  const p = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}
function getCapDateISO(){
  const el = document.getElementById('capDate');
  if (!el) return todayYMD();

  let v = (el.value || '').trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;

  const m = v.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})$/);
  if (m) {
    const [, d, mo, y] = m;
    const ymd = `${y}-${mo}-${d}`;
    el.value = ymd; // đồng bộ lại input
    return ymd;
  }

  const ymd = todayYMD();
  el.value = ymd;
  return ymd;
}

function debounce(fn,ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; }
function setScanMsg(cls,text){
  const el=document.getElementById('scanMsg');
  if(!text){ el && (el.textContent=''); el && (el.className='state muted'); return; }
  if(el){
    const isError=cls==='err';
    const b=document.createElement('b');
    b.className=cls;
    if(isError){
      const icon=document.createElement('span');
      icon.className='scan-warning-icon';
      icon.setAttribute('aria-hidden','true');
      icon.textContent='⚠︎';
      b.append(icon,' ',String(text));
    }else b.textContent=String(text);
    el.replaceChildren(b);
    el.className=isError?'state scan-error':'state';
  }
}

function renderLocationCell(r){
  let c=r?.thong_tin_checkin;
  if(typeof c==='string'){try{c=JSON.parse(c);}catch{return '';}}
  if(Array.isArray(c))c=c[0];
  if(!c||typeof c!=='object')return '';
  const num=(...vs)=>{for(const v of vs){if(v!=null&&String(v).trim()!==''&&Number.isFinite(Number(v)))return Number(v);}return null;};
  const lat=num(c.lat,c.latitude,c.vi_do), lng=num(c.lng,c.lon,c.long,c.longitude,c.kinh_do);
  if(lat===null||lng===null||Math.abs(lat)>90||Math.abs(lng)>180)return '';
  const maKh=String(r?.ma_kh??'').trim();
  if(!maKh)return '';
  const href='./map_tuyen.html?'+new URLSearchParams({ids:maKh,no_logo:'1'}).toString();
  return `<a class="location-link" href="${esc(href)}" data-ma-kh="${esc(maKh)}" data-ten-kh="${esc(r.ten_kh||'')}">Vị trí</a>`;
}
function renderHistoryCell(ma_hd){
  const qs = new URLSearchParams({ma_hd: ma_hd || ''});
  return `<a class="history-link" href="lich_su_giao_hang.html?${esc(qs.toString())}">Xem lịch sử GH</a>`;
}

/* Polyfill CSS.escape */
if (!window.CSS || !CSS.escape) {
  window.CSS = window.CSS || {};
  CSS.escape = CSS.escape || function (s) { return String(s).replace(/[^a-zA-Z0-9_\-]/g, '\\$&'); };
}

/* ================== USER BAR ================== */
function showUserBar(){
  const bar = document.getElementById('userBar');
  const nameEl = document.getElementById('userName');
  const toggle = document.getElementById('userToggle');
  const menu = document.getElementById('userMenu');
  const actLogout = document.getElementById('actLogout');
  if(!bar || !nameEl || !toggle || !menu || !actLogout) return;

  // Luôn bật thanh
  bar.style.display = 'block';

  // Lấy tên NV: sessionStorage -> localStorage
  let ctx = {};
  try { ctx = JSON.parse(sessionStorage.getItem('nv_ctx') || '{}'); } catch {}
  if(!ctx.ten_nv && !ctx.ma_nv){
    try{
      const nv = JSON.parse(localStorage.getItem('nv') || '{}');
      ctx.ten_nv = nv.ten_nv; ctx.ma_nv = nv.ma_nv;
    }catch{}
  }

  // Chỉ set TÊN vào #userName (để không bị 2 icon)
  nameEl.textContent = (ctx.ten_nv || ctx.ma_nv || 'Chưa xác định');

  // Toggle dropdown khi bấm vào tên
  const hideMenu = ()=> menu.hidden = true;
  const toggleMenu = ()=> menu.hidden = !menu.hidden;

  toggle.addEventListener('click', (e)=>{ e.stopPropagation(); toggleMenu(); });

  // Ẩn khi bấm ra ngoài hoặc nhấn ESC
  document.addEventListener('click', (e)=>{ if(!bar.contains(e.target)) hideMenu(); });
  document.addEventListener('keydown', (e)=>{ if(e.key === 'Escape') hideMenu(); });

  // Đăng xuất
  actLogout.addEventListener('click', ()=>{ void window.logoutSession(); });

  // Ẩn #logout cũ nếu có
  const oldBtn = document.getElementById('logout');
  if (oldBtn) oldBtn.style.display = 'none';
}

/* ================== NHÂN VIÊN (chọn NV giao) ================== */
let LAST_ACTIVE_TR=null;
/* Bỏ dấu tiếng Việt để so khớp tên linh hoạt */
function vnFold(s){
  return String(s||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
}

/* ================== OVERLAY CHI TIẾT ================== */
function bindOverlayControls(){
  const ov=document.getElementById('detailOverlay'); const fr=document.getElementById('detailFrame');
  document.getElementById('detailClose')?.addEventListener('click', closeOverlay);
  document.getElementById('detailOpenNew')?.addEventListener('click', ()=>{ if(fr?.src) window.open(fr.src,'_blank'); });
  ov?.addEventListener('click',e=>{ if(e.target.id==='detailOverlay') closeOverlay(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'){ const open=ov && getComputedStyle(ov).display!=='none'; if(open) closeOverlay(); }});
}
function openOverlay(url){
  const heading = document.querySelector("#detailHead .title");
  if(heading) heading.textContent = url.startsWith("lich_su_giao_hang.html?") ? "Lịch sử giao hàng" : "Chi tiết đơn giao hàng";
  const ov=document.getElementById('detailOverlay'); const fr=document.getElementById('detailFrame');
  if(!ov||!fr) return;
  const pendingNotice=document.getElementById('detailCustomerPendingNotice');
  if(pendingNotice){pendingNotice.hidden=true;pendingNotice.textContent='';}
  ov.style.display='flex'; fr.src=url;
}
function closeOverlay(){
  const ov=document.getElementById('detailOverlay'); const fr=document.getElementById('detailFrame');
  if(!ov||!fr) return; ov.style.display='none'; fr.removeAttribute('src');
  const scan=document.getElementById('scan'); scan?.focus(); scan?.select?.();
}
window.closeOverlay=closeOverlay;
document.getElementById('tbody')?.addEventListener('click', e => {
  const link = e.target.closest('.history-link');
  if (!link) return;
  e.preventDefault();
  e.stopPropagation();
  openOverlay(link.getAttribute('href'));
});

// Copy mã hóa đơn, không chọn dòng, không quét và không ghi dữ liệu.
async function copyInvoiceCode(code){
  if(navigator.clipboard && typeof navigator.clipboard.writeText==='function'){
    try{ await navigator.clipboard.writeText(code); return; }catch(_){}
  }
  const active=document.activeElement;
  const field=document.createElement('textarea');
  field.value=code; field.readOnly=true;
  field.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none;font-size:16px';
  document.body.appendChild(field);
  try{
    field.focus(); field.select(); field.setSelectionRange(0,field.value.length);
    if(!document.execCommand('copy')) throw new Error('Không thể copy tự động.');
  }finally{
    field.remove();
    if(active?.isConnected) active.focus({preventScroll:true});
  }
}
document.getElementById('tbody')?.addEventListener('click',async e=>{
  const btn=e.target.closest?.('.copy-invoice');
  if(!btn) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const code=btn.dataset.copyMa;
  if(!code) return;
  try{
    await copyInvoiceCode(code);
    btn.dataset.copied='true'; btn.title='Đã copy '+code;
    showSlideBanner('✅ Đã copy: '+code,'ok');
    setTimeout(()=>{delete btn.dataset.copied;btn.title='Copy mã hóa đơn';},1200);
  }catch(err){showSlideBanner('❌ Không copy được mã: '+code,'err');}
},true);

/* ================== SCAN / NÚT ================== */
function bindScanAndButtons(){
  const scan=document.getElementById('scan');
  const btnCheck=document.getElementById('btnCheck');

  if (scan) scan.placeholder = 'Quét mã hóa đơn/mã vận đơn – Quét đã in';

  scan?.focus();
  btnCheck?.addEventListener('click', ()=>{ if(scan?.value.trim()) processScan(); else {setScanMsg('ok','Sẵn sàng quét mã hóa đơn/mã vận đơn – Quét đã in');scan?.focus();} });

  const processScan = ()=>{
    const code=(scan?.value||'').trim();
    if(!code){ setScanMsg('err','Vui lòng nhập/quét mã'); scan?.focus(); return; }
    // Không xóa mã mới nếu yêu cầu trước vẫn đang xử lý.
    if(printScanBusy){
      setScanMsg('err','Đang xử lý mã trước. Vui lòng đợi rồi bấm Check hoặc Enter.');
      scan?.focus();
      return;
    }
    if(scan){ scan.value=''; scan.focus(); }
    void checkAndOpenByScan(code);
  };
  // Máy quét USB/Bluetooth có thể gửi Enter hoặc Tab ở cuối mã.
  scan?.addEventListener('keydown', e=>{
    if(e.isComposing || e.keyCode===229) return;
    const enter=e.key==='Enter'||e.key==='NumpadEnter'||e.keyCode===13;
    const tab=(e.key==='Tab'||e.keyCode===9)&&!e.shiftKey;
    if(!enter && !tab) return;
    // Tab khi ô trống vẫn dùng để di chuyển bằng bàn phím bình thường.
    if(tab && !scan.value.trim()) return;
    e.preventDefault();
    e.stopPropagation();
    if(!e.repeat) processScan();
  });
  scan?.addEventListener('input',()=>{
    const v=scan.value;
    if(v && /[\r\n]/.test(v)){
      scan.value=v.replace(/[\r\n]+$/,'');
      processScan();
    }
  });

  const $q=document.getElementById('q');
  if($q) $q.oninput=queueOrderSearch;


  const selTT = document.getElementById('filterTrangThai');
  selTT?.addEventListener('change', ()=>{
    FILTER_STATUS = selTT.value;  // mã trạng thái dạng text
    resetToPage1(); reload({reuseHistory:true});
  });

  document.getElementById('filterNhanVien')?.addEventListener('change', e=>{
    if(!STAFF_PERMISSION_READY || !STAFF_CAN_MANAGE_ORDERS){e.target.value=STAFF_OWN_ID; e.target.disabled=true; return;}
    if (FILTER_NV === e.target.value) return;
    FILTER_NV=e.target.value; resetToPage1(); reload({reuseHistory:true});
  });
  document.getElementById('filterNVQuet')?.addEventListener('change', e=>{
    if(!STAFF_PERMISSION_READY || FILTER_NV_QUET===e.target.value) return;
    FILTER_NV_QUET=e.target.value; resetToPage1(); reload({reuseHistory:true});
  });
  document.getElementById('filterLoaiDon')?.addEventListener('change', e=>{
    if (FILTER_LOAI_DON === e.target.value) return;
    FILTER_LOAI_DON = e.target.value;
    resetToPage1(); reload({reuseHistory:true});
  });
  document.getElementById('btnCapNhatDon')?.addEventListener('click', onCapNhatDon);
  // Làm mới danh sách từ Supabase, không gọi webhook KiotViet và không đổi bộ lọc/trang.
  const refresh=document.getElementById('btnRefreshOrderList');
  if(refresh){
    refresh.disabled=false;
    refresh.addEventListener('click',async()=>{
      if(refresh.disabled||!STAFF_PERMISSION_READY||!supa)return;
      if(manualStatusSaving>0||selectionBusy||invoiceUpdateBusy){
        window.requestOrderListRefresh?.();return;
      }
      refresh.disabled=true;refresh.setAttribute('aria-busy','true');
      try{await reload({silent:true});if(document.getElementById('sbMsg')?.classList.contains('ok'))showRefreshSuccess(reloadVersion);}
      finally{refresh.disabled=false;refresh.setAttribute('aria-busy','false');}
    });
  }
}

/* ================== CHECK ================== */

/* === Helper: lấy tên NV hiện tại (ưu tiên sessionStorage, fallback localStorage) === */
function getCurrentNVName(){
  try {
    const s = JSON.parse(sessionStorage.getItem('nv_ctx') || '{}');
    if (s && s.ten_nv) return String(s.ten_nv).trim();
  } catch {}
  try {
    const nv = JSON.parse(localStorage.getItem('nv') || '{}');
    if (nv && nv.ten_nv) return String(nv.ten_nv).trim();
  } catch {}
  return '';
}

/* === Helper: lấy mã NV hiện tại (ma_nv) === */
function getCurrentNVID(){
  try {
    const s = JSON.parse(sessionStorage.getItem('nv_ctx') || '{}');
    if (s && s.ma_nv) return String(s.ma_nv).trim();
  } catch {}
  try {
    const nv = JSON.parse(localStorage.getItem('nv') || '{}');
    if (nv && nv.ma_nv) return String(nv.ma_nv).trim();
  } catch {}
  return '';
}

// Luồng quét in đơn: độc lập với quyền sửa combo trạng thái thủ công.
let printScanBusy=false;
let scanPendingSeq=0,scanPendingAbort=null,scanPendingBannerTimer=null;
function resetScanPendingNotice(){
  scanPendingSeq++;
  scanPendingAbort?.abort();scanPendingAbort=null;
  clearTimeout(scanPendingBannerTimer);scanPendingBannerTimer=null;
  for(const id of ['scanCustomerPendingNotice','detailCustomerPendingNotice']){
    const el=document.getElementById(id);
    if(el){el.textContent='';el.hidden=true;}
  }
  return scanPendingSeq;
}
async function showScanPendingNotice(row,seq,detailUrl=null){
  if(!isPendingNonCodOrder(row)||!String(row.ma_kh??'').trim()||seq!==scanPendingSeq)return;
  const controller=new AbortController();scanPendingAbort=controller;
  const kh=String(row.ma_kh).trim();
  try{
    const counts=await loadCustomerPendingCounts([{ma_kh:kh}],controller.signal);
    if(controller.signal.aborted||seq!==scanPendingSeq)return;
    const count=counts.get(kh);
    if(!Number.isInteger(count)||count<=1)return;
    const msg='⚠ Lưu ý: Khách hàng này còn '+count+' đơn chưa giao hàng';
    const notice=document.getElementById('scanCustomerPendingNotice');
    if(notice){notice.textContent=msg;notice.hidden=false;}
    const frame=document.getElementById('detailFrame');
    if(detailUrl&&frame?.getAttribute('src')===detailUrl){
      const detailNotice=document.getElementById('detailCustomerPendingNotice');
      if(detailNotice){detailNotice.textContent=msg;detailNotice.hidden=false;}
    }else if(!detailUrl){
      // Giữ thông báo thành công trước, rồi hiện cảnh báo đỏ, không khóa lần quét mới.
      scanPendingBannerTimer=setTimeout(()=>{
        if(seq===scanPendingSeq&&!printScanBusy)showSlideBanner(msg,'err');
      },1800);
    }
  }catch(error){
    if(!controller.signal.aborted&&seq===scanPendingSeq){
      console.warn('Không tải được số đơn phải giao khi quét:',error);
      const msg='⚠ Không kiểm tra được số đơn chưa giao của khách hàng';
      const notice=document.getElementById('scanCustomerPendingNotice');
      if(notice){notice.textContent=msg;notice.hidden=false;}
      if(detailUrl&&document.getElementById('detailFrame')?.getAttribute('src')===detailUrl){
        const detailNotice=document.getElementById('detailCustomerPendingNotice');
        if(detailNotice){detailNotice.textContent=msg;detailNotice.hidden=false;}
      }
    }
  }finally{if(scanPendingAbort===controller)scanPendingAbort=null;}
}
function printScanEligibility(order,kind){
  const cur=order.id_trang_thai;
  if(cur===INTERNAL_STATUS.PRINTED) return 'Đơn đang có trạng thái Đã in (22) nhưng chưa có lịch sử Đã in. Không được mở form xác nhận.';
  const allowed=kind==='ma_hd' ? cur===null : ['1','7'].includes(String(cur??'').trim());
  if(allowed) return '';
  const required=kind==='ma_hd'?'Chỉ cho phép khi trạng thái là NULL.':'Chỉ cho phép trạng thái Chờ xử lý (1) hoặc Đang lấy hàng (7).';
  return 'Không được cập nhật Đã in. Trạng thái hiện tại: '+describeOrderStatus(cur)+'. '+required;
}
async function savePrintedByScan(found,kind,scannedCode){
  // found vừa được đọc trực tiếp từ bảng ghi chính, không phải view hay cache.
  // UPDATE phía dưới vẫn kiểm tra ID, mã quét và trạng thái cũ trước khi ghi.
  const order=found;
  if(!order||String(order[kind]??'')!==scannedCode) throw new Error('Không tìm thấy đơn hoặc mã đã thay đổi.');
  const printed=statusId(INTERNAL_STATUS.PRINTED);
  async function hasPrintedHistory(){
    const {data,error}=await supa.from('giao_hang').select('ma_hd,id_trang_thai')
      .eq('ma_hd',order.ma_hd).eq('id_trang_thai',printed).limit(1);
    if(error) throw error;
    return !!data?.length;
  }
  // Đơn hủy vẫn không được mở form xác nhận, kể cả đã in trước đó.
  if(['6',INTERNAL_STATUS.CANCELLED].includes(String(order.id_trang_thai??'').trim()))
    throw new Error('Đơn đã hủy. Không được mở form xác nhận.');
  // Lịch sử 22 là điều kiện mở form; không phụ thuộc trạng thái hiện tại là 22.
  if(await hasPrintedHistory()) return {ma_hd:order.ma_hd,duplicate:true,updated:false};
  const reason=printScanEligibility(order,kind);
  if(reason) throw new Error(reason);
  const idNv=String(STAFF_OWN_ID??'').trim();
  if(!idNv||!getCurrentNVID()) throw new Error('Không xác định được mã người quét. Vui lòng đăng nhập lại.');
  const timestamp=new Date(Date.now()+7*3600000).toISOString().slice(0,-1);
  // Điều kiện so sánh trạng thái cũ và mã quét ngăn ghi đè khi thiết bị khác vừa cập nhật.
  let q=restrictStaff(supa.from(TABLE).update({id_trang_thai:printed})
    .eq('id',order.id).eq(kind,scannedCode));
  q=order.id_trang_thai===null?q.is('id_trang_thai',null):q.eq('id_trang_thai',order.id_trang_thai);
  const {data:changed,error:updateError}=await q.select('ma_hd,id_trang_thai');
  if(updateError) throw updateError;
  if(changed?.length!==1||changed[0].id_trang_thai!==printed)
    throw new Error('Đơn đã thay đổi hoặc chưa xác nhận được cập nhật. Kiểm tra lại trước khi quét tiếp.');
  try{
    const {error}=await supa.from('giao_hang').insert({ma_hd:order.ma_hd,id_trang_thai:printed,id_nhan_vien:idNv,ngay_trang_thai:timestamp});
    if(error && !(error.code==='23505' && await hasPrintedHistory())) throw error;
    if(!await hasPrintedHistory()) throw new Error('Không đọc được lịch sử trạng thái 22.');
  }catch(e){
    throw new Error('Đã cập nhật đơn thành Đã in (22), nhưng chưa xác nhận được lịch sử giao hàng. Kiểm tra Supabase, không quét lại để ghi trùng. '+(e.message||e));
  }
  return {ma_hd:order.ma_hd,duplicate:false,updated:true};
}
async function checkAndOpenByScan(code){
  if(printScanBusy){showSlideBanner('Đang xử lý mã trước. Vui lòng đợi kết quả.','err');return;}
  printScanBusy=true;
  const pendingNoticeSeq=resetScanPendingNotice();
  manualStatusSaving++;
  let changed=false;
  try{
    setScanMsg('ok','Đang kiểm tra và lưu Đã in…');
    const urlMatch=String(code).match(/[?&]ma_hd=([^&#]+)/i);
    if(urlMatch) code=decodeURIComponent(urlMatch[1]);
    code=String(code).trim();
    if(!code) throw new Error('Thiếu mã cần quét.');
    // Ưu tiên mã hóa đơn. Chỉ fallback nếu không có bản ghi, không fallback khi truy vấn lỗi.
    let kind='ma_hd';
    let result=await restrictStaff(supa.from(TABLE).select('id,ma_hd,ma_vd,id_trang_thai,ma_kh').eq(kind,code)).limit(2);
    if(result.error) throw result.error;
    if(!result.data?.length&&!urlMatch){
      kind='ma_vd';
      result=await restrictStaff(supa.from(TABLE).select('id,ma_hd,ma_vd,id_trang_thai,ma_kh').eq(kind,code)).limit(2);
      if(result.error) throw result.error;
    }
    if(!result.data?.length) throw new Error('Không tìm thấy mã hoặc đơn không thuộc phạm vi được xem: '+code);
    if(result.data.length!==1) throw new Error('Mã bị trùng nhiều đơn. Không cập nhật.');
    const found=result.data[0];
    const saved=await savePrintedByScan(found,kind,code);
    changed=saved.updated;
    // Lần quét ghi Đã in chỉ lưu trạng thái và kết thúc, không mở form.
    if(saved.updated){
      const message='Đã in: '+saved.ma_hd+' — lưu thành công.';
      setScanMsg('ok',message);
      showSlideBanner('✅ '+message,'ok');
      void showScanPendingNotice(found,pendingNoticeSeq);
      return;
    }
    // Chỉ mở form ở lần quét mà lịch sử Đã in đã tồn tại từ trước.
    if(!saved.duplicate) throw new Error('Chưa xác nhận được lịch sử Đã in.');
    const qs=new URLSearchParams({ma_hd:saved.ma_hd});
    const tenNV=getCurrentNVName();if(tenNV)qs.set('nv_xn',tenNV);
    const message='Đã có lịch sử Đã in: '+saved.ma_hd+' — mở form xác nhận.';
    setScanMsg('ok',message);
    showSlideBanner('✅ '+message,'ok');
    const detailUrl=`check_don_giao_hang.html?${qs.toString()}`;
    openOverlay(detailUrl);
    void showScanPendingNotice(found,pendingNoticeSeq,detailUrl);
  }catch(err){
    const message=String(err?.message||err);
    showSlideBanner('❌ '+message,'err');
    setScanMsg('err',message);
  }finally{
    printScanBusy=false;
    manualStatusSaving=Math.max(0,manualStatusSaving-1);
    // Realtime cũng sẽ tải lại; cập nhật ngay để không giữ dữ liệu cũ trên bảng.
    if(changed) window.requestOrderListRefresh?.();
  }
}

/* ================== WEBHOOK HELPER ================== */
function getWebhookUrl(){
  try {
    // 1) Ưu tiên cấu hình server trả từ /api/getConfig
    const fromApi = String(
      APP_CONFIG?.webhook ||
      APP_CONFIG?.WEBHOOK_URL ||
      APP_CONFIG?.webhook_url ||
      window.APP_WEBHOOK_URL ||
      ''
    ).trim();
    if (fromApi) return fromApi.replace(/\/+$/, '');

    // 2) Dùng URL dự phòng đã xác nhận
    if (FALLBACK_WEBHOOK_URL) return FALLBACK_WEBHOOK_URL.replace(/\/+$/, '');

    // 3) Fallback cuối cho cấu hình cũ
    const legacy = String((window.getConfig && window.getConfig('webhook')) || '').trim();
    return legacy.replace(/\/+$/, '');
  } catch (e) {
    console.error('[WEBHOOK] getWebhookUrl error:', e);
    return FALLBACK_WEBHOOK_URL;
  }
}
/* ================== TRẠNG THÁI + NÚT "ĐÃ GIAO" ================== */
// [màu nền, màu chữ, màu viền] — phân biệt cả ID KiotViet và nội bộ.
const STATUS_COLORS = Object.freeze({
  '':   ['#101b34','#c9d5ef','#334a78'],
  '1':  ['#422006','#fbbf24','#b45309'], // Chờ xử lý
  '2':  ['#172554','#93c5fd','#3b82f6'], // Đang giao hàng KiotViet
  '3':  ['#052e16','#86efac','#16a34a'], // Giao thành công KiotViet
  '4':  ['#431407','#fdba74','#ea580c'], // Đang chuyển hoàn
  '5':  ['#500724','#f9a8d4','#db2777'], // Đã chuyển hoàn KiotViet
  '6':  ['#450a0a','#fca5a5','#dc2626'], // Đã hủy KiotViet
  '7':  ['#083344','#67e8f9','#0891b2'], // Đang lấy hàng
  '8':  ['#2e1065','#c4b5fd','#7c3aed'], // Chờ lấy lại
  '9':  ['#042f2e','#5eead4','#0d9488'], // Đã lấy hàng
  '10': ['#4a044e','#f0abfc','#c026d3'], // Chờ giao lại
  '11': ['#1e1b4b','#a5b4fc','#6366f1'], // Chờ chuyển hàng
  '12': ['#4c0519','#fda4af','#e11d48'], // Chờ chuyển hoàn lại
  '15': ['#1a2e05','#bef264','#65a30d'], // Đã kiểm tra
  '16': ['#332b10','#fde047','#ca8a04'], // Đã kiểm đơn
  '17': ['#0c4a6e','#7dd3fc','#0284c7'], // Đang giao hàng nội bộ
  '18': ['#103126','#9fe870','#23865e'], // Giao thành công nội bộ
  '19': ['#35152f','#e9a8ce','#a34a81'], // Đã chuyển hoàn nội bộ
  '20': ['#3b1017','#ff808b','#a82b42'], // Đã hủy nội bộ
  '21': ['#123a34','#99f6e4','#2dd4bf'], // Đã đóng hàng
  '22': ['#26365c','#dbeafe','#818cf8'], // Đã in
  'delivery_pending':['#37251b','#fdba74','#a16207'],
  'delivery_success':['#0e3822','#bbf7d0','#22c55e']
});
function statusColors(val){
  const code=String(val??'').trim();
  if(Object.prototype.hasOwnProperty.call(STATUS_COLORS,code))return STATUS_COLORS[code];
  if(LEGACY_STATUS[code])return STATUS_COLORS[LEGACY_STATUS[code]];
  // Mã mới trong danh mục vẫn có màu ổn định mà không phải sửa HTML.
  let h=0;for(const ch of code)h=(h*31+ch.charCodeAt(0))%360;
  return [`hsl(${h},45%,17%)`,`hsl(${h},85%,80%)`,`hsl(${h},55%,45%)`];
}
function statusColorStyle(val,option=false){
  const [bg,fg,border]=statusColors(val);
  return `--st-bg:${bg};--st-fg:${fg};--st-border:${border};${option?`background-color:${bg};color:${fg};`:''}`;
}
function applyStatusColor(el,val){
  const [bg,fg,border]=statusColors(val);
  el.style.setProperty('--st-bg',bg);
  el.style.setProperty('--st-fg',fg);
  el.style.setProperty('--st-border',border);
}

function canEditOrderStatus(){
  return STAFF_PERMISSION_READY === true && STAFF_IS_ADMIN === true;
}
let manualStatusSaving = 0;

function renderStatusCell(ma, val){
  const editable = canEditOrderStatus();
  const raw = (val || '').toString().trim();
  const colorStyle = statusColorStyle(raw);

  // Trong từng đơn KHÔNG có "Tất cả" vì "Tất cả" chỉ dùng cho bộ lọc phía trên.
  // Dòng chưa có trạng thái sẽ hiện "—", bấm vào để chọn trạng thái.
  // Một mẫu option cho mỗi trạng thái, dùng lại cho tất cả dòng trên trang.
  let options=statusRowOptionsCache.get(raw);
  if(options===undefined){
    const statuses = [['', '—'], ...STATUS_CATALOG.map(([id,name])=>[id,statusOptionLabel(id,name)])];
    options = statuses.map(([value, label]) => {
      const selected = value === raw ? ' selected' : '';
      return `<option value="${esc(value)}" style="${statusColorStyle(value,true)}"${selected}>${esc(label)}</option>`;
    }).join('');
    if(statusRowOptionsCache.size<128)statusRowOptionsCache.set(raw,options);
  }

  return `
    <select
      class="status-row-select" style="${colorStyle}"
      data-ma="${esc(ma)}"
      data-old-status="${esc(raw)}"
      title="${editable?'Bấm để đổi trạng thái':'Chỉ Admin được cập nhật trạng thái'}"
      ${editable?'':'disabled data-admin-locked="true"'}
    >${options}</select>
  `;
}

// UPDATE và INSERT trực tiếp vào table; không gọi RPC.
async function saveStatusWithHistory(ma_hd, newStatus){
  // Chặn thay đổi trạng thái thủ công, kể cả khi gọi trực tiếp hàm.
  if(!canEditOrderStatus()) throw new Error('Chỉ Admin được cập nhật trạng thái thủ công.');
  invalidateOrderHistory();
  const ma_nv = getCurrentNVID();
  if (!ma_nv) throw new Error('Thiếu mã nhân viên đăng nhập. Vui lòng đăng nhập lại.');
  const code = statusId(newStatus);
  const [employeeResult,orderResult]=await Promise.all([
    supa.from('kv_nhan_vien').select('id_nv').eq('ma_nv',ma_nv).eq('hoat_dong',true).limit(2),
    restrictStaff(supa.from('don_hang').select('id,id_trang_thai,ma_vd').eq('ma_hd',ma_hd)).single()
  ]);
  const {data:employees,error:empError}=employeeResult;
  if(empError) throw empError;
  if(employees?.length!==1 || employees[0].id_nv==null || !String(employees[0].id_nv).trim())
    throw new Error('Không xác định được id_nv của nhân viên đăng nhập.');
  const id_nv=String(employees[0].id_nv);
  const {data:order,error:orderError}=orderResult;
  if(orderError) throw orderError;
  if(!order) throw new Error('Không tìm thấy hóa đơn.');
  if(code===INTERNAL_STATUS.CHECKED){
    let allHistory=[];
    if(String(order.ma_vd??'').trim()!==''){
      const {data,error}=await supa.from('giao_hang').select('id_trang_thai').eq('ma_hd',ma_hd);
      if(error) throw new Error('Không kiểm tra được lịch sử giao hàng: '+error.message);
      allHistory=data||[];
    }
    const reason=checkOrderEligibility(order,allHistory);
    if(reason) throw new Error(reason);
  }
  async function existsHistory(){
    const {data,error}=await supa.from('giao_hang').select('ma_hd,id_trang_thai')
      .eq('ma_hd',ma_hd).eq('id_trang_thai',code).limit(1);
    if(error) throw error;
    return !!data?.length;
  }
  const duplicate=code!==null && await existsHistory();
  const nowVN=new Date(Date.now()+7*3600000).toISOString().slice(0,-1);
  const patch={id_trang_thai:code};
  if(code===INTERNAL_STATUS.DELIVERED){
    patch.ngay_giao_thanh_cong=nowVN.slice(0,10);
    patch.nv_giao_hang=ma_nv;
  }
  let q=restrictStaff(supa.from('don_hang').update(patch).eq('id',order.id));
  q=order.id_trang_thai===null?q.is('id_trang_thai',null):q.eq('id_trang_thai',order.id_trang_thai);
  if(code===INTERNAL_STATUS.CHECKED){
    q=order.ma_vd===null?q.is('ma_vd',null):q.eq('ma_vd',order.ma_vd);
  }
  const {data: updated,error: updateError}=await q.select('ma_hd,id_trang_thai');
  if(updateError) throw updateError;
  if(updated?.length!==1 || updated[0].id_trang_thai!==code) throw new Error('Đơn đã thay đổi hoặc chưa xác nhận được trạng thái mới. Kiểm tra quyền cập nhật.');
  if(code===null || duplicate) return {updated:true,inserted:false,duplicate};
  const {error: insertError}=await supa.from('giao_hang').insert({
    ma_hd,id_trang_thai:code,id_nhan_vien:id_nv,ngay_trang_thai:nowVN
  });
  if(insertError){
    if(insertError.code==='23505' && await existsHistory()) return {updated:true,inserted:false,duplicate:true};
    throw new Error('Đã UPDATE don_hang nhưng chưa INSERT giao_hang: '+insertError.message);
  }
  if(!await existsHistory()) throw new Error('Đã UPDATE don_hang nhưng chưa đọc được bản ghi giao_hang. Kiểm tra RLS SELECT.');
  return {updated:true,inserted:true,duplicate:false};
}

async function updateOrderStatusFromDropdown(selectEl){
  if (!selectEl || !supa) return;

  const ma_hd = String(selectEl.dataset.ma || '').trim();
  const oldStatus = String(selectEl.dataset.oldStatus || '').trim();
  const newStatus = String(selectEl.value || '').trim();

  if(!canEditOrderStatus()){
    selectEl.value = oldStatus;
    selectEl.disabled = true;
    selectEl.dataset.adminLocked = 'true';
    applyStatusColor(selectEl,oldStatus);
    showSlideBanner('Chỉ Admin được cập nhật trạng thái thủ công.', 'err');
    return;
  }

  if (!ma_hd){
    notifyStatusResult('Thiếu mã hóa đơn.',false);
    selectEl.value = oldStatus;
    applyStatusColor(selectEl,oldStatus);
    return;
  }

  // Đổi màu ngay khi người dùng chọn
  applyStatusColor(selectEl,newStatus);

  selectEl.disabled = true;
  manualStatusSaving++;

  try{
    const result = await saveStatusWithHistory(ma_hd, newStatus);

    selectEl.dataset.oldStatus = newStatus;

    // Một lần đọc vừa dùng để xác nhận, vừa cập nhật dòng; không đọc hai lần.
    const confirmed = await readOrderFromView(ma_hd);
    if(confirmed) window.updateRowFromRecord?.(confirmed);
    if (!confirmed || String(confirmed.id_trang_thai ?? '').trim() !== newStatus) {
      notifyStatusResult(`Đơn ${ma_hd}: chưa xác nhận được trạng thái mới từ dữ liệu.`, false);
    } else {
      const detail=result.duplicate?'Lịch sử đã tồn tại, không thêm trùng.':result.inserted?'Đã lưu lịch sử giao hàng.':'Không thêm lịch sử khi bỏ trạng thái.';
      notifyStatusResult(`Cập nhật thành công!\nMã hóa đơn: ${ma_hd}\nTrạng thái mới: ${describeOrderStatus(confirmed.id_trang_thai)}\n${detail}`);
    }
  }catch(e){
    // Đọc lại dữ liệu nền, không bắt giao diện chờ cả bảng trước khi báo lỗi.
    selectEl.value = selectEl.dataset.oldStatus || oldStatus;
    applyStatusColor(selectEl,selectEl.value);

    notifyStatusResult(`Đơn ${ma_hd}: không hoàn tất cập nhật ${describeOrderStatus(newStatus||null)}.\n${e.message||e}`,false);
  }finally{
    manualStatusSaving = Math.max(0, manualStatusSaving - 1);
    selectEl.disabled = !canEditOrderStatus();
    window.requestOrderListRefresh?.();
  }
}

/**
 * Đánh dấu đơn "Giao thành công"
 * - cập nhật DB
 * - cập nhật ngay UI (không reload) qua updateRowFromRecord
 * - ẩn nút "Đã giao"
 */
async function markDaGiao(ma_hd, btnEl){
  if(!canEditOrderStatus()){ showSlideBanner('Chỉ Admin được cập nhật trạng thái thủ công.', 'err'); return; }
  if (!supa){ showSlideBanner('❌ Supabase chưa khởi tạo', 'err'); return; }
  const nv_id = getCurrentNVID();
  if (!nv_id){ showSlideBanner('⚠️ Thiếu mã NV đăng nhập (ma_nv)', 'err'); return; }
  if (!ma_hd){ showSlideBanner('❌ Thiếu mã hóa đơn', 'err'); return; }

  const oldTxt = btnEl?.textContent;
  if (btnEl){ btnEl.disabled = true; btnEl.textContent = 'Đang cập nhật…'; }
  manualStatusSaving++;
  try{
    const result = await saveStatusWithHistory(ma_hd, INTERNAL_STATUS.DELIVERED);

    const confirmed = await readOrderFromView(ma_hd);
    if(confirmed) window.updateRowFromRecord?.(confirmed);
    if (btnEl){ btnEl.style.display = 'none'; }
    if (String(confirmed?.id_trang_thai ?? '') !== INTERNAL_STATUS.DELIVERED) {
      notifyStatusResult(`Đơn ${ma_hd}: chưa xác nhận được trạng thái giao thành công từ don_hang.`,false);
      return;
    }
    notifyStatusResult(`Cập nhật thành công!\nMã hóa đơn: ${ma_hd}\nTrạng thái mới: ${describeOrderStatus(confirmed.id_trang_thai)}\n${result.duplicate?'Lịch sử đã tồn tại, không thêm trùng.':'Đã lưu lịch sử giao hàng.'}`);
    try{
      if (typeof pushNotify === 'function'){
        pushNotify(`✅ Đơn ${ma_hd} → Giao thành công • NV: ${nv_id}`);
      }
    }catch{}
  }catch(e){
    notifyStatusResult(`Đơn ${ma_hd}: không hoàn tất cập nhật Giao thành công.\n${e.message||e}`,false);
    if (btnEl){ btnEl.disabled = false; btnEl.textContent = oldTxt || 'Đã giao'; }
  }finally{
    manualStatusSaving=Math.max(0,manualStatusSaving-1);
    window.requestOrderListRefresh?.();
  }
}

/* ================== BẢNG & HÀNH ĐỘNG ================== */
function bindTableActions(){
  const tb = document.getElementById('tbody');

  tb?.addEventListener('change', async (e)=>{
    // ===== Đổi trạng thái ngay trong từng dòng =====
    const statusSel = e.target.closest?.('.status-row-select');
    if (statusSel){
      await updateOrderStatusFromDropdown(statusSel);
      return;
    }

  });

  tb?.addEventListener('click', (e)=>{
    const tr=e.target.closest?.('tr[data-ma]'); if(!tr) return;
    if(LAST_ACTIVE_TR) LAST_ACTIVE_TR.classList.remove('active-row');
    tr.classList.add('active-row'); LAST_ACTIVE_TR=tr;
  });

  // ====== Click nút "Đã giao" ======
  tb?.addEventListener('click', async (e)=>{
    const doneBtn = e.target.closest?.('.btn-da-giao');
    if (doneBtn){
      const tr = doneBtn.closest('tr[data-ma]');
      if(!tr){ showSlideBanner('❌ Không xác định được dòng', 'err'); return; }
      const ma = (tr.getAttribute('data-ma') || '').trim();
      if (!ma){ showSlideBanner('❌ Thiếu mã hóa đơn', 'err'); return; }
      await markDaGiao(ma, doneBtn);
      return;
    }

  });
}

/* ================== CHỌN ĐƠN / ĐÓNG HÀNG / BẢN ĐỒ ================== */
const selectedOrders = new Set();
const selectedPacking = new Map();
function packingMode(ids, states){
  if(!ids.length) return 'none';
  if(ids.some(id=>!states.has(id))) return 'unknown';
  const packed=ids.filter(id=>states.get(id)===true).length;
  return packed===ids.length?'cancel':packed===0?'transfer':'mixed';
}
let selectedOnly = false, packingOnly = false, selectionBusy = false;
const selectionEl = id => document.getElementById(id);
const orderKey = value => String(value ?? '');
function visibleChecks(){return [...document.querySelectorAll('#tbody .order-check')].filter(c=>c.value);}
function refreshSelectionUI(){
  const checks=visibleChecks();
  for(const c of checks){
    c.checked=selectedOrders.has(c.value); c.disabled=selectionBusy||!c.value;
    c.closest('tr')?.classList.toggle('order-selected',c.checked);
  }
  const count=checks.filter(c=>c.checked).length;
  for(const id of ['selectPage','selectPageMobile']){
    const c=selectionEl(id);c.checked=checks.length>0&&count===checks.length;
    c.indeterminate=count>0&&count<checks.length;c.disabled=selectionBusy||!checks.length;
  }
  selectionEl('btnSelectedOnly').textContent=selectedOnly?`Tất cả đơn (${selectedOrders.size} đã chọn)`:`Lọc đã chọn (${selectedOrders.size})`;
  selectionEl('btnSelectedOnly').setAttribute('aria-pressed',String(selectedOnly));
  selectionEl('btnSelectedOnly').disabled=selectionBusy;
  const filterPacking=selectionEl('btnPackingOnly');
  filterPacking.textContent=packingOnly?'Bỏ lọc đóng hàng':'Lọc đơn đóng hàng';
  filterPacking.setAttribute('aria-pressed',String(packingOnly));
  filterPacking.disabled=selectionBusy;
  const printFilter=selectionEl('btnPrintedFilter');
  printFilter.value=FILTER_PRINTED===null?'all':FILTER_PRINTED?'printed':'unprinted';
  printFilter.disabled=selectionBusy;
  selectionEl('btnViewRoute').disabled=selectionBusy||!selectedOrders.size;
  const packingBtn=selectionEl('btnPacking');
  for(const c of checks){if(c.checked)selectedPacking.set(c.value,c.dataset.packed==='true');}
  for(const ma of selectedPacking.keys()){if(!selectedOrders.has(ma))selectedPacking.delete(ma);}
  const mode=packingMode([...selectedOrders],selectedPacking);
  packingBtn.dataset.mode=mode;
  packingBtn.disabled=selectionBusy||mode==='none'||mode==='mixed'||mode==='unknown';
  if(!selectionBusy)packingBtn.textContent=mode==='cancel'?'Hủy đóng hàng':mode==='mixed'?'Chọn cùng loại đơn':mode==='unknown'?'Chưa rõ trạng thái':'Chuyển đóng hàng';
  packingBtn.title=mode==='mixed'?'Vui lòng chỉ chọn đơn đã đóng hàng hoặc đơn chưa đóng hàng.':'';
  selectionEl('selectionCount').textContent=`Đã chọn ${selectedOrders.size} đơn`;
}
function changeSelection(){refreshSelectionUI();if(selectedOnly){resetToPage1();reload({reuseHistory:true});}}
function renderPacking(r){return r?.don_dong_hang===true?'<span class="packing-label">Đơn đóng hàng</span>':'';}
function batchesOf(arr,size=100){const out=[];for(let i=0;i<arr.length;i+=size)out.push(arr.slice(i,i+size));return out;}
async function openSelectedRoute(){
  if(selectionBusy||!supa||!selectedOrders.size)return;
  selectionBusy=true;refreshSelectionUI();
  try{
    const orders=[];
    for(const batch of batchesOf([...selectedOrders])){
      const {data,error}=await restrictStaff(supa.from(READ_VIEW).select('ma_hd,ma_kh,ten_kh,thong_tin_checkin').in('ma_hd',batch));
      if(error)throw error;orders.push(...(data||[]));
    }
    const byInvoice=new Map(orders.map(r=>[orderKey(r.ma_hd),r]));
    const invalid=[];const codes=new Set();
    for(const ma of selectedOrders){
      const r=byInvoice.get(ma);
      if(!r||!renderLocationCell(r)){invalid.push(ma+(r?.ten_kh?' — '+r.ten_kh:''));continue;}
      codes.add(String(r.ma_kh).trim());
    }
    // Kiểm tra cả nguồn dữ liệu mà map_tuyen.html sử dụng (khách hoạt động).
    if(!invalid.length){
      const valid=new Set();
      for(const batch of batchesOf([...codes])){
        const {data,error}=await supa.from('sql_nv_checkin_khach_hang').select('ma_kh,lat,lng').eq('con_hoat_dong',true).not('lat','is',null).not('lng','is',null).in('ma_kh',batch);
        if(error)throw error;
        for(const r of data||[]){const lat=Number(r.lat),lng=Number(r.lng);if(Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=7&&lat<=25&&lng>=100&&lng<=112)valid.add(String(r.ma_kh).trim());}
      }
      for(const ma of selectedOrders){const r=byInvoice.get(ma);if(!valid.has(String(r.ma_kh).trim()))invalid.push(ma+' — '+(r.ten_kh||''));}
    }
    if(invalid.length){alert('Hóa đơn chưa có vị trí hợp lệ trên bản đồ:\n'+invalid.join('\n')+'\n\nVui lòng bổ sung vị trí hoặc bỏ chọn các hóa đơn này.');return;}
    const url=new URL('./map_tuyen.html',location.href);
    url.searchParams.set('ids',[...codes].join(','));url.searchParams.set('no_logo','1');
    const dialog=selectionEl('customerMapDialog');
    selectionEl('customerMapTitle').textContent=`Bản đồ tuyến: ${selectedOrders.size} đơn / ${codes.size} khách`;
    selectionEl('customerMapFrame').src=url.href;
    if(!dialog.open)dialog.showModal();
  }catch(e){alert('Không mở được bản đồ tuyến: '+(e.message||e));}
  finally{selectionBusy=false;refreshSelectionUI();}
}
async function transferPacking(){
  if(selectionBusy||!supa||!selectedOrders.size)return;
  const ids=[...selectedOrders];
  const mode=packingMode(ids,selectedPacking);
  if(mode!=='cancel'&&mode!=='transfer')return;
  const target=mode==='transfer';
  const action=target?'Chuyển đóng hàng':'Hủy đóng hàng';
  selectionBusy=true;refreshSelectionUI();
  const btn=selectionEl('btnPacking');btn.textContent='Đang kiểm tra…';
  const confirmed=new Set();let failure='';
  try{
    // Đọc lại trạng thái hiện tại trước khi cập nhật để tránh thao tác nhầm.
    const fresh=new Map();
    for(const batch of batchesOf(ids)){
      const {data,error}=await restrictStaff(supa.from(TABLE).select('ma_hd,don_dong_hang').in('ma_hd',batch));
      if(error)throw error;
      for(const r of data||[])fresh.set(orderKey(r.ma_hd),r.don_dong_hang===true);
    }
    for(const [ma,packed] of fresh){
      selectedPacking.set(ma,packed);
      for(const c of visibleChecks())if(c.value===ma)c.dataset.packed=String(packed);
    }
    if(packingMode(ids,fresh)!==mode){alert('Trạng thái đơn đã thay đổi hoặc không đọc được. Vui lòng kiểm tra lại các đơn đã chọn.');return;}
    if(!confirm(`${action} cho ${ids.length} hóa đơn đã chọn?`))return;
    btn.textContent=target?'Đang chuyển…':'Đang hủy…';
    for(const batch of batchesOf(ids)){
      let query=restrictStaff(supa.from(TABLE).update({don_dong_hang:target}).in('ma_hd',batch));
      query=target?query.or('don_dong_hang.eq.false,don_dong_hang.is.null'):query.eq('don_dong_hang',true);
      const {data,error}=await query.select('ma_hd,don_dong_hang');
      if(error)throw error;
      for(const r of data||[])if(r.don_dong_hang===target)confirmed.add(orderKey(r.ma_hd));
    }
  }catch(e){failure=String(e.message||e);}
  finally{
    for(const ma of confirmed){selectedOrders.delete(ma);selectedPacking.delete(ma);}
    if(!selectedOrders.size)selectedOnly=false;
    selectionBusy=false;refreshSelectionUI();resetToPage1();await reload();
  }
  const missing=ids.filter(ma=>!confirmed.has(ma));
  if(missing.length){alert(`Đã xác nhận ${confirmed.size}/${ids.length} đơn. Chưa xác nhận: ${missing.join(', ')}.\n${failure||'Kiểm tra quyền cập nhật (RLS) hoặc trạng thái đơn đã thay đổi.'}\nCác đơn chưa xác nhận vẫn được tích chọn.`);}
  else showSlideBanner(`✅ ${target?'Đã chuyển':'Đã hủy đóng hàng cho'} ${confirmed.size} đơn`,'ok');
}
function bindViewRouteButton(){
  const tb=selectionEl('tbody');
  tb.addEventListener('change',e=>{
    const c=e.target.closest('.order-check');if(!c||selectionBusy)return;
    if(c.checked)selectedOrders.add(c.value);else selectedOrders.delete(c.value);changeSelection();
  });
  for(const id of ['selectPage','selectPageMobile'])selectionEl(id).addEventListener('change',e=>{
    if(selectionBusy)return;for(const c of visibleChecks()){if(e.target.checked)selectedOrders.add(c.value);else selectedOrders.delete(c.value);}changeSelection();
  });
  selectionEl('btnSelectedOnly').addEventListener('click',()=>{selectedOnly=!selectedOnly;resetToPage1();refreshSelectionUI();reload({reuseHistory:true});});
  selectionEl('btnPrintedFilter').addEventListener('change',e=>{
    const value=e.target.value;
    if(!['printed','unprinted','all'].includes(value))return;
    const printed=value==='all'?null:value==='printed';
    if(FILTER_PRINTED===printed)return;
    FILTER_PRINTED=printed;resetToPage1();refreshSelectionUI();reload({reuseHistory:true});
  });
  selectionEl('btnPackingOnly').addEventListener('click',()=>{packingOnly=!packingOnly;resetToPage1();refreshSelectionUI();reload({reuseHistory:true});});
  selectionEl('btnViewRoute').addEventListener('click',openSelectedRoute);
  selectionEl('btnPacking').addEventListener('click',transferPacking);
  selectionEl('btnToggleHeader').addEventListener('click',()=>{
    const header=selectionEl('orderHeader'),button=selectionEl('btnToggleHeader');
    header.hidden=!header.hidden;
    button.title=header.hidden?'Mở rộng phần quét và tìm kiếm':'Thu gọn phần quét và tìm kiếm';
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-expanded',String(!header.hidden));
  });
  refreshSelectionUI();
}

/* ================== CẬP NHẬT ĐƠN HÀNG (WEBHOOK) ================== */
let invoiceUpdateBusy = false;
// Mọi nhân viên đã đăng nhập và được xác định quyền trang đều được cập nhật hóa đơn.
// Không phụ thuộc quyền Admin/Thu ngân; chỉ khóa khi chưa sẵn sàng hoặc đang gửi.
function syncInvoiceUpdateControls(){
  const ready = STAFF_PERMISSION_READY === true && !!supa;
  const date = document.getElementById('capDate');
  const btn = document.getElementById('btnCapNhatDon');
  if(date){
    date.readOnly = false;
    date.disabled = !ready || invoiceUpdateBusy;
    date.setAttribute('aria-disabled', String(date.disabled));
  }
  if(btn){
    btn.disabled = !ready || invoiceUpdateBusy;
    btn.setAttribute('aria-disabled', String(btn.disabled));
    btn.setAttribute('aria-busy', String(invoiceUpdateBusy));
  }
}
async function onCapNhatDon(){
  if(invoiceUpdateBusy) return;
  if(!supa || !STAFF_PERMISSION_READY){showSlideBanner('Chưa xác định quyền nhân viên','err');return;}
  const ymd = getCapDateISO();
  const label = document.getElementById('updateButtonLabel');
  invoiceUpdateBusy = true;
  syncInvoiceUpdateControls();
  if(label) label.textContent='Đang cập nhật…';
  setState(true,'đang cập nhật…');
  let webhookCompleted = false;
  try{
    const webhookUrl = getWebhookUrl();
    if(!webhookUrl) throw new Error('Thiếu webhook');
    // Giống form tính doanh số: chờ phản hồi HTTP và đọc nội dung Text.
    // n8n phải phản hồi tại cuối nhánh Done, không phản hồi ngay khi nhận request.
    const res = await fetch(webhookUrl, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'capnhathoadon',ngay_cap_nhat:ymd})
    });
    const responseText = (await res.text()).trim();
    if(!res.ok) throw new Error(`HTTP ${res.status}: ${responseText || 'Webhook trả lỗi'}`);
    let result;
    try { result = JSON.parse(responseText); } catch {}
    if(Array.isArray(result) && result.length===1) result=result[0];
    const status = String(result?.status || '').toLowerCase();
    const message = typeof result?.message==='string' ? result.message.trim() : responseText;
    // Không nhầm phản hồi tiếp nhận yêu cầu với kết quả hoàn tất.
    if(res.status===202 || result?.success===false ||
       ['error','failed','running','pending','accepted','started','processing','queued'].includes(status) ||
       /workflow (?:was |has been )?started|workflow is running|đang xử lý|đang cập nhật|đã tiếp nhận/i.test(message)){
      throw new Error(message || 'Webhook chưa xác nhận hoàn tất');
    }
    webhookCompleted = true;
    const completionMessage = message || 'Đã cập nhật xong ' + ymd;
    const notification = /^✅/.test(completionMessage) ? completionMessage : '✅ ' + completionMessage;
    window.pushNotify?.(notification);
    // Chờ tải lại bảng, giữ nguyên bộ lọc và phân trang.
    await reload();
    const deadline = Date.now()+30000;
    while(document.getElementById('tbody')?.getAttribute('aria-busy')==='true' && Date.now()<deadline){
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(document.getElementById('tbody')?.getAttribute('aria-busy')==='true' ||
       document.getElementById('sbMsg')?.classList.contains('err')){
      throw new Error('Chưa tải lại được bảng dữ liệu');
    }
    setState(true,'sẵn sàng');
    showRefreshSuccess(reloadVersion);
    showSlideBanner(notification,'ok');
  }catch(e){
    const msg = e.message || String(e);
    const warning = webhookCompleted ? 'n8n đã phản hồi hoàn tất, nhưng tải bảng lỗi: '+msg :
      'Lỗi hoặc chưa xác nhận cập nhật: '+msg+'. Kiểm tra Executions trước khi gửi lại.';
    setState(false,warning);
    window.pushNotify?.('⚠️ '+warning);
    showSlideBanner(warning,'err');
  }finally{
    // Luôn trả nút về trạng thái bình thường khi request kết thúc.
    // Không tự gửi lại webhook nếu lỗi.
    invoiceUpdateBusy=false;
    syncInvoiceUpdateControls();
    if(label) label.textContent='⚡ Cập nhật đơn hàng';
  }
}

/* ============ DROPDOWN TRẠNG THÁI: render và áp dụng ============ */
function renderStatusFilterOptions(statusList){
  const sel = document.getElementById('filterTrangThai');
  if (!sel) return;

  // Luôn giữ đầy đủ đúng các trạng thái này, không phụ thuộc dữ liệu đang có trong DB
  const fixedStatuses = [['', 'Tất cả'], ['delivery_pending', 'Chưa giao thành công'], ['delivery_success', 'Đã giao thành công'], ...STATUS_CATALOG.filter(([id])=>/^\d+$/.test(id)&&Number(id)>0).map(([id,name])=>[id,statusOptionLabel(id,name)])];

  // Giữ lựa chọn trong phiên trang hiện tại, không phục hồi từ localStorage.
  if (!fixedStatuses.some(([id]) => id === FILTER_STATUS)) FILTER_STATUS = ''; 

  sel.innerHTML = fixedStatuses
    .map(([value, label]) =>
      `<option value="${esc(value)}" ${value === FILTER_STATUS ? ' selected' : ''}>${esc(label)}</option>`
    )
    .join('');
}

async function fetchDistinctStatuses(qtxt, from, to){
  let q = restrictStaff(supa.from(READ_VIEW).select('id_trang_thai'));
  if(qtxt){
    const safe=qtxt.replace(/["\\(),%_*]/g,' ').trim();
    if(safe){const pattern='"%'+safe+'%"';q=q.or(`ma_hd.ilike.${pattern},ma_vd.ilike.${pattern},ten_kh.ilike.${pattern}`);}
  }
  const { data } = await q;
  const set = new Set((data||[]).map(r => statusLabel(r).trim()).filter(Boolean));
  return [...set];
}

/* ================== TẢI DỮ LIỆU & RENDER ================== */
let FILTER_NV = '';
let FILTER_NV_QUET = '';
let FILTER_LOAI_DON = 'noncod';
let STAFF_PERMISSION_READY = false;
let STAFF_CAN_MANAGE_ORDERS = false; // quyền xem toàn bộ: Admin/Thu ngân
let STAFF_IS_ADMIN = false; // chỉ Admin được sửa trạng thái thủ công
let STAFF_OWN_ID = '';
let STAFF_OWN_NAME = '';

// Tách quyền xem toàn bộ (Admin/Thu ngân) khỏi quyền sửa trạng thái (chỉ Admin).
async function initStaffPermission(loginUser){
  const sel=document.getElementById('filterNhanVien');
  sel.disabled=true;
  STAFF_PERMISSION_READY=false;
  STAFF_CAN_MANAGE_ORDERS=false;
  STAFF_IS_ADMIN=false;
  STAFF_OWN_ID=''; FILTER_NV='';
  const maNv=String(loginUser?.ma_nv ?? getCurrentNVID()).trim();
  if(!maNv) throw new Error('Không xác định được mã nhân viên đăng nhập.');
  const [staffResult,permissionResult]=await Promise.all([
    supa.from('kv_nhan_vien').select('ma_nv,id_nv,ten_nv').eq('ma_nv',maNv).eq('hoat_dong',true).limit(2),
    Promise.resolve(supa.from('sql_phan_quyen_nhan_vien')
      .select('ma_nv,id_chucnang,duong_dan,duoc_xem,duoc_sua,ten_vai_tro')
      .eq('ma_nv',maNv).in('id_chucnang',['admin','checkdon'])).catch(error=>({error}))
  ]);
  const {data:staff,error:staffError}=staffResult;
  if(staffError) throw staffError;
  if(staff?.length!==1) throw new Error('Không xác định được duy nhất một nhân viên đang hoạt động.');
  STAFF_OWN_ID=String(staff[0].id_nv ?? '').trim();
  STAFF_OWN_NAME=String(staff[0].ten_nv || loginUser?.ten_nv || maNv).trim();
  try{
    const {data:permissions,error}=permissionResult;
    if(error) throw error;
    const rows=permissions||[];
    const adminRows=rows.filter(p=>p.id_chucnang==='admin' && p.duong_dan==='main.html');
    const cashierRows=rows.filter(p=>p.id_chucnang==='checkdon' && p.duong_dan==='kiemtradonhang.html');
    const isAdmin=adminRows.length===1 && adminRows[0].duoc_xem===true;
    const isCashier=cashierRows.length===1 && vnFold(cashierRows[0].ten_vai_tro)==='thu ngan' && cashierRows[0].duoc_xem===true;
    STAFF_IS_ADMIN=isAdmin;
    STAFF_CAN_MANAGE_ORDERS=isAdmin || isCashier;
  }catch(error){console.warn('Không đọc được quyền Admin/Thu ngân; chỉ xem dữ liệu cá nhân.',error);}
  if(!STAFF_CAN_MANAGE_ORDERS && !/^\d+$/.test(STAFF_OWN_ID)) throw new Error('Nhân viên chưa có id_nv KiotViet hợp lệ.');
  FILTER_NV=STAFF_CAN_MANAGE_ORDERS?'':STAFF_OWN_ID;
  STAFF_PERMISSION_READY=true;
  syncInvoiceUpdateControls();
}
// Luôn áp dụng quyền nhân viên, kể cả khi chọn tất cả, đơn đã chọn,
// lọc đóng hàng, phân trang, tải lại và thao tác trên đơn.
function restrictStaff(query){
  if(!STAFF_PERMISSION_READY) throw new Error('Chưa xác định quyền nhân viên.');
  return STAFF_CAN_MANAGE_ORDERS?query:query.eq('id_nv',STAFF_OWN_ID);
}
function effectiveSellerId(){return STAFF_CAN_MANAGE_ORDERS?FILTER_NV:STAFF_OWN_ID;}
// Đồng nhất app_giao_hang: không COD = mã vận đơn NULL hoặc đúng chuỗi rỗng.
// Chỉ tính trạng thái hiện tại NULL hoặc khác Giao thành công (3,18), không đếm trùng ma_hd.
// Tổng theo mã khách hàng, không phụ thuộc bộ lọc ngày, nhân viên hoặc trạng thái đang xem.
// Quyền xem danh sách/đơn vẫn qua restrictStaff; chỉ số tổng theo khách là độc lập.
const NON_COD_FILTER='ma_vd.is.null,ma_vd.eq.""';
const isNonCodOrder=row=>row?.ma_vd===null||row?.ma_vd==='';
const isDeliveredOrder=row=>['3','18'].includes(String(row?.id_trang_thai??'').trim());
const isPendingNonCodOrder=row=>isNonCodOrder(row)&&!isDeliveredOrder(row);
const showPendingCount=(row,count)=>isPendingNonCodOrder(row)&&Number.isInteger(count)&&count>1;
let customerPendingCounts=new Map();
async function loadCustomerPendingCounts(rows,signal){
  if(!STAFF_PERMISSION_READY)throw new Error('Chưa xác định quyền nhân viên.');
  const codes=[...new Set(rows.map(r=>String(r.ma_kh??'').trim()).filter(Boolean))];
  const counts=new Map();
  async function readBatch(batch){
    const grouped=new Map(batch.map(k=>[k,new Set()]));
    for(let offset=0;;offset+=500){
      if(signal?.aborted)throw new DOMException('Aborted','AbortError');
      let q=supa.from(TABLE).select('id,ma_kh,ma_hd,ma_vd,id_trang_thai')
        .in('ma_kh',batch).or(`and(or(${NON_COD_FILTER}),or(id_trang_thai.is.null,id_trang_thai.not.in.(3,18)))`)
        .order('ma_kh').order('ma_hd').order('id').range(offset,offset+499);
      if(signal)q=q.abortSignal(signal);
      const {data,error}=await q;
      if(error)throw error;
      for(const r of data||[]){
        const ma=String(r.ma_hd??'').trim();
        if(ma&&isPendingNonCodOrder(r))
          grouped.get(String(r.ma_kh??'').trim())?.add(ma);
      }
      if((data||[]).length<500)break;
    }
    for(const [key,orders] of grouped)counts.set(key,orders.size);
  }
  // Tối đa hai truy vấn lô đồng thời, tránh tuần tự toàn bộ trang hoặc quá tải Supabase.
  const batches=batchesOf(codes,50);
  for(let i=0;i<batches.length;i+=2)await Promise.all(batches.slice(i,i+2).map(readBatch));
  return counts;
}
function renderCustomerName(r){
  const kh=String(r.ma_kh??'').trim();
  const count=customerPendingCounts.get(kh);
  return (showPendingCount(r,count)?`<button type="button" class="customer-pending-count" data-ma-kh="${esc(kh)}" data-pending-count="${count}" aria-haspopup="dialog" aria-controls="customerPendingDialog" title="Xem các đơn chưa giao của khách hàng">(${count} đơn)</button> `:'')+esc(r.ten_kh||'');
}
// Chỉ cập nhật badge, không dựng lại cả bảng hoặc làm mất focus/đơn đã chọn.
const customerCountRefreshSeq=new Map();
function paintCustomerPendingCounts(keys){
  document.querySelectorAll('#tbody tr[data-kh]').forEach(tr=>{
    const kh=tr.dataset.kh;
    if(keys&&!keys.has(kh))return;
    const cell=tr.querySelector('[data-cell="ten_kh"]');if(!cell)return;
    const count=customerPendingCounts.get(kh);
    let badge=cell.querySelector('.customer-pending-count');
    if(tr.dataset.pendingEligible!=='1'||!Number.isInteger(count)||count<=1){
      if(badge){const gap=badge.nextSibling;if(gap?.nodeType===3&&gap.textContent===' ')gap.remove();badge.remove();}
      return;
    }
    if(!badge){
      badge=document.createElement('button');
      badge.type='button';
      badge.className='customer-pending-count';
      badge.title='Xem các đơn chưa giao của khách hàng';
      badge.setAttribute('aria-haspopup','dialog');
      badge.setAttribute('aria-controls','customerPendingDialog');
      cell.prepend(badge,document.createTextNode(' '));
    }
    badge.dataset.maKh=kh;
    badge.dataset.pendingCount=String(count);
    badge.textContent='('+count+' đơn)';
  });
}
async function hydrateCustomerPendingCounts(rows,version,signal){
  const keys=new Set(rows.map(r=>String(r.ma_kh??'').trim()).filter(Boolean));
  const snapshot=new Map([...keys].map(k=>[k,customerCountRefreshSeq.get(k)||0]));
  let counts;
  try{counts=await loadCustomerPendingCounts(rows,signal);}
  catch(error){if(signal.aborted||version!==reloadVersion)return;console.warn('Không tải được số đơn phải giao:',error);counts=new Map();}
  if(signal.aborted||version!==reloadVersion)return;
  const updated=new Set();
  for(const kh of keys){
    if((customerCountRefreshSeq.get(kh)||0)!==snapshot.get(kh))continue;
    if(counts.has(kh))customerPendingCounts.set(kh,counts.get(kh));else customerPendingCounts.delete(kh);
    updated.add(kh);
  }
  paintCustomerPendingCounts(updated);
}
async function refreshCustomerPendingCount(r){
  const kh=String(r?.ma_kh??'').trim();
  if(!kh)return;
  // Không gọi thêm truy vấn nếu không có dòng không COD/chưa giao nào của KH đang hiển thị.
  const eligible=[...document.querySelectorAll('#tbody tr[data-pending-eligible="1"]')].some(tr=>tr.dataset.kh===kh);
  if(!eligible){customerPendingCounts.delete(kh);return;}
  const version=reloadVersion;
  const seq=(customerCountRefreshSeq.get(kh)||0)+1;
  customerCountRefreshSeq.set(kh,seq);
  try{
    const counts=await loadCustomerPendingCounts([{ma_kh:kh}]);
    if(version!==reloadVersion||customerCountRefreshSeq.get(kh)!==seq)return;
    const count=counts.get(kh);
    if(!Number.isInteger(count))return;
    customerPendingCounts.set(kh,count);
    paintCustomerPendingCounts(new Set([kh]));
  }catch(error){console.warn('Không cập nhật được số đơn phải giao:',error);}
}

function applyListFilters(query, searchText){
  query=restrictStaff(query);
  if(packingOnly) query=query.eq('don_dong_hang',true);
  if(selectedOnly) query=query.in('ma_hd',[...selectedOrders]);
  if(searchText){
    const safe=searchText.replace(/["\\(),%_*]/g,' ').trim();
    if(safe){const pattern='"%'+safe+'%"';query=query.or(`ma_hd.ilike.${pattern},ma_vd.ilike.${pattern},ten_kh.ilike.${pattern}`);}
  }
  // Lọc in theo lịch sử: không loại đơn NULL (đơn chưa quét in có thể chưa có trạng thái).
  // Giữ nguyên phạm vi mã dương của bộ lọc nhóm giao hàng cũ.
  if(isDeliveryFilter(FILTER_STATUS)) query=query.in('id_trang_thai',positiveStatusIds());
  if(FILTER_STATUS && !isDeliveryFilter(FILTER_STATUS)) query=query.eq('id_trang_thai',FILTER_STATUS);
  if(STAFF_CAN_MANAGE_ORDERS && effectiveSellerId()!=='') query=query.eq('id_nv',effectiveSellerId());
  if(FILTER_NV_QUET!=='') query=query.eq('id_nhan_vien',FILTER_NV_QUET);
  return applyOrderTypeFilter(query,FILTER_LOAI_DON);
}
// Nhóm trạng thái giao hàng: kiểm tra trạng thái hiện tại VÀ toàn bộ lịch sử.
const DELIVERY_SUCCESS_IDS = ['3','18'];
function isDeliveryFilter(value){return value==='delivery_pending'||value==='delivery_success';}
function positiveStatusIds(){
  // id_trang_thai là TEXT: không dùng gt('0') vì sẽ so sánh theo chuỗi.
  // Danh mục thật + các mã cũ còn tồn tại trong dữ liệu (01–06).
  return [...new Set([...STATUS_CATALOG.map(([id])=>id), ...Object.keys(LEGACY_STATUS)])]
    .filter(id=>/^\d+$/.test(id)&&Number(id)>0);
}
function matchesDeliveryGroup(row, history, mode){
  const code=String(row.id_trang_thai??'').trim();
  if(!/^\d+$/.test(code)||Number(code)<=0) return false;
  const success=DELIVERY_SUCCESS_IDS.includes(code)||history.has(String(row.ma_hd??''));
  return mode==='delivery_success'?success:!success;
}
async function readDeliveredHistory(signal){
  const delivered=new Set(), size=500;
  for(let offset=0;;offset+=size){
    let q=restrictStaff(supa.from('sql_don_hang_lich_sugiao_hang').select('ma_hd'));
    if(STAFF_CAN_MANAGE_ORDERS && effectiveSellerId()!=='') q=q.eq('id_nv',effectiveSellerId());
    const {data,error}=await q.in('id_trang_thai',DELIVERY_SUCCESS_IDS)
      .order('ma_hd',{ascending:true}).range(offset,offset+size-1).abortSignal(signal);
    if(error) throw error;
    for(const row of data||[]) if(row.ma_hd) delivered.add(String(row.ma_hd));
    if((data||[]).length<size) break;
  }
  return delivered;
}
function applyDeliveryHistoryFilter(query,mode,history){
  // Chỉ đưa mã hóa đơn thật từ DB vào cú pháp PostgREST; escape dấu đặc biệt.
  const ids=[...history].map(id=>JSON.stringify(id)).join(',');
  const success='('+DELIVERY_SUCCESS_IDS.join(',')+')';
  if(mode==='delivery_pending'){
    query=query.not('id_trang_thai','in',success);
    return ids?query.or(`ma_hd.is.null,ma_hd.not.in.(${ids})`):query;
  }
  return ids?query.or(`id_trang_thai.in.${success},ma_hd.in.(${ids})`):query.in('id_trang_thai',DELIVERY_SUCCESS_IDS);
}
// Lịch sử in giống điều kiện quét: chỉ có bản ghi giao_hang ID 22 mới là đã in.
// Dùng view lịch sử đã có sẵn để giữ đúng phạm vi nhân viên bán.
async function readPrintedHistory(signal){
  const printed=new Set(),size=500;
  for(let offset=0;;offset+=size){
    let q=restrictStaff(supa.from('sql_don_hang_lich_sugiao_hang').select('ma_hd'));
    if(STAFF_CAN_MANAGE_ORDERS && effectiveSellerId()!=='') q=q.eq('id_nv',effectiveSellerId());
    const {data,error}=await q.eq('id_trang_thai',INTERNAL_STATUS.PRINTED)
      .order('ma_hd',{ascending:true}).range(offset,offset+size-1).abortSignal(signal);
    if(error) throw error;
    for(const row of data||[]) if(row.ma_hd) printed.add(String(row.ma_hd));
    if((data||[]).length<size) break;
  }
  return printed;
}
function historyUrlLength(history){
  return [...history].reduce((n,id)=>n+encodeURIComponent(JSON.stringify(id)).length+3,0);
}
function matchesPrintFilter(row,history,printedOnly){
  return printedOnly===null||history.has(String(row.ma_hd??''))===printedOnly;
}
function applyPrintedHistoryFilter(query,history,printedOnly){
  if(printedOnly===null)return query;
  const ids=[...history].map(id=>JSON.stringify(id)).join(',');
  if(!ids) return query; // trường hợp đã in + rỗng được xử lý trước khi gọi.
  // Dùng or riêng để giữ các bộ lọc khác; các nhóm or được AND với nhau.
  return printedOnly?query.or(`ma_hd.in.(${ids})`):query.or(`ma_hd.is.null,ma_hd.not.in.(${ids})`);
}
// Truy vấn theo bộ lọc và đếm chính xác; không coi count=null là 0.
async function fetchCountedPage(makeQuery,range,signal){
  const res=await makeQuery(false).order('ngay',{ascending:false}).order('id',{ascending:false})
    .range(range.from,range.to).abortSignal(signal);
  const outOfRange=res.status===416 || res.error?.code==='PGRST103';
  if(res.error && !outOfRange)throw res.error;
  if(!res.error && Number.isInteger(res.count) && res.count>=0)return res;
  const total=await makeQuery(true).abortSignal(signal);
  if(total.error)throw total.error;
  if(!Number.isInteger(total.count) || total.count<0)throw new Error('Supabase không trả về tổng số đơn hàng. Vui lòng tải lại.');
  if(outOfRange && range.from<total.count)throw res.error || new Error('Không đọc được trang đơn hàng.');
  return {data:res.data||[],count:total.count};
}
async function fetchFilteredOrderPage(searchText,mode,delivered,printed,printedOnly,range,signal){
  if(printedOnly && !printed.size) return {data:[],count:0};
  const deliveryMode=isDeliveryFilter(mode);
  const matches=row=>matchesPrintFilter(row,printed,printedOnly)&&(!deliveryMode||matchesDeliveryGroup(row,delivered,mode));
  // Khi danh sách lịch sử ngắn, lọc trên server trước phân trang.
  // Khi dài, tránh URL quá dài bằng cách lấy khóa nhẹ, đếm chính xác rồi lấy chi tiết trang.
  const length=historyUrlLength(printed)+(deliveryMode?historyUrlLength(delivered):0);
  if(length<=4000){
    return await fetchCountedPage(head=>{
      let q=applyListFilters(supa.from(READ_VIEW).select(head?'id':VIEW_COLS,{count:'exact',head}),searchText);
      q=applyPrintedHistoryFilter(q,printed,printedOnly);
      if(deliveryMode) q=applyDeliveryHistoryFilter(q,mode,delivered);
      return q;
    },range,signal);
  }
  let count=0;const pageIds=[],size=500;
  for(let offset=0;;offset+=size){
    const q=applyListFilters(supa.from(READ_VIEW).select('id,ma_hd,id_trang_thai'),searchText);
    const {data,error}=await q.order('ngay',{ascending:false}).order('id',{ascending:false})
      .range(offset,offset+size-1).abortSignal(signal);
    if(error) throw error;
    for(const row of data||[]){
      if(!matches(row))continue;
      if(count>=range.from&&count<=range.to)pageIds.push(row.id);
      count++;
    }
    if((data||[]).length<size)break;
  }
  if(!pageIds.length)return {data:[],count};
  const q=applyListFilters(supa.from(READ_VIEW).select(VIEW_COLS),searchText);
  const {data,error}=await q.in('id',pageIds).order('ngay',{ascending:false}).order('id',{ascending:false}).abortSignal(signal);
  if(error)throw error;
  return {data:(data||[]).filter(matches),count};
}
// Phân loại COD theo mã vận đơn (ma_vd), không theo cờ don_hang.
function applyOrderTypeFilter(query, type){
  if(type==='cod') return query.not('ma_vd','is',null).neq('ma_vd','');
  if(type==='noncod') return query.or(NON_COD_FILTER);
  return query;
}
const SELLER_NAMES = new Map();
function sellerName(r){
  const id = String(r.id_nv ?? '').trim();
  return id ? (SELLER_NAMES.get(id) || String(r.ten_nv??'').trim() || id) : '—';
}
async function loadSellerOptions(){
  const sel = document.getElementById('filterNhanVien');
  sel.disabled=true;
  SELLER_NAMES.clear();
  if(!STAFF_PERMISSION_READY) throw new Error('Chưa xác định quyền nhân viên.');
  if(!STAFF_CAN_MANAGE_ORDERS){
    SELLER_NAMES.set(STAFF_OWN_ID,STAFF_OWN_NAME);
    sel.replaceChildren(new Option(STAFF_OWN_NAME,STAFF_OWN_ID));
    FILTER_NV=STAFF_OWN_ID; sel.value=STAFF_OWN_ID;
    sel.title='Chỉ được xem đơn hàng của nhân viên đăng nhập';
    return;
  }
  sel.replaceChildren(new Option('Tất cả nhân viên',''));
  try {
    const size = 500;
    for(let offset=0;;offset+=size){
      const {data,error}=await supa.from('kv_nhan_vien').select('id_nv,ten_nv,ma_nv').not('ma_nv','is',null).not('id_nv','is',null).order('id_nv').order('ten_nv').range(offset,offset+size-1);
      if(error) throw error;
      for(const r of data||[]){
        if (!String(r.ma_nv ?? '').trim()) continue;
        const id=String(r.id_nv??'').trim();
        if(id && !SELLER_NAMES.has(id)) SELLER_NAMES.set(id,String(r.ten_nv??'').trim()||id);
      }
      if((data||[]).length<size) break;
    }
    const entries=[...SELLER_NAMES].sort((a,b)=>a[1].localeCompare(b[1],'vi')||a[0].localeCompare(b[0]));
    const counts=new Map();
    for(const [,name] of entries) counts.set(name,(counts.get(name)||0)+1);
    for(const [id,name] of entries) sel.add(new Option(counts.get(name)>1 ? `${name} (${id})` : name,id));
    sel.disabled=false;
  }catch(e){
    sel.options[0].textContent='Không tải được nhân viên';
    console.error('Lỗi tải nhân viên:',e);
  }
}
// NV quét là bộ lọc độc lập; không thay đổi quyền xem theo NV bán.
async function loadScannerOptions(){
  const sel=document.getElementById('filterNVQuet');
  sel.disabled=true;
  sel.replaceChildren(new Option('Tất cả NV quét',''));
  if(!STAFF_PERMISSION_READY) return;
  try{
    const names=new Map(STAFF_CAN_MANAGE_ORDERS?SELLER_NAMES:[]);
    if(!STAFF_CAN_MANAGE_ORDERS || !names.size){
      const size=500;
      for(let offset=0;;offset+=size){
        const {data,error}=await supa.from('kv_nhan_vien').select('id_nv,ten_nv,ma_nv').not('ma_nv','is',null)
          .not('id_nv','is',null).order('id_nv').order('ten_nv').range(offset,offset+size-1);
        if(error) throw error;
        for(const r of data||[]){
          if (!String(r.ma_nv ?? '').trim()) continue;
        const id=String(r.id_nv??'').trim();
          if(id&&!names.has(id)) names.set(id,String(r.ten_nv??'').trim()||id);
        }
        if((data||[]).length<size) break;
      }
    }
    const entries=[...names].sort((a,b)=>a[1].localeCompare(b[1],'vi')||a[0].localeCompare(b[0]));
    const counts=new Map();
    for(const [,name] of entries) counts.set(name,(counts.get(name)||0)+1);
    for(const [id,name] of entries) sel.add(new Option(counts.get(name)>1?`${name} (${id})`:name,id));
    sel.value=FILTER_NV_QUET;
    sel.disabled=false;
  }catch(e){
    sel.options[0].textContent='Không tải được NV quét';
    console.error('Lỗi tải NV quét:',e);
  }
}
// Cache ngắn trong RAM của tab, chỉ dùng khi đổi bộ lọc; không lưu localStorage.
const historyCache = new Map();
const HISTORY_TTL_MS = 8000;
let historyGeneration = 0;
function invalidateOrderHistory(){ historyGeneration++; historyCache.clear(); }
async function getOrderHistory(kind,signal,reuse){
  const key=JSON.stringify([kind,STAFF_CAN_MANAGE_ORDERS,effectiveSellerId()]);
  const cached=historyCache.get(key);
  if(reuse && cached && Date.now()-cached.at < HISTORY_TTL_MS) return cached.data;
  const generation=historyGeneration;
  const data=await (kind==='printed'?readPrintedHistory(signal):readDeliveredHistory(signal));
  if(!signal.aborted && generation===historyGeneration){
    if(historyCache.size>=16)historyCache.clear();
    historyCache.set(key,{data,at:Date.now()});
  }
  return data;
}
async function fetchOrderPageFast(searchText,mode,printedOnly,range,signal){
  const scoped=!STAFF_CAN_MANAGE_ORDERS || effectiveSellerId()!=='';
  const printCol=scoped?'dh_printed_seller':'dh_printed_any';
  const deliveredCol=scoped?'dh_delivered_seller':'dh_delivered_any';
  return await fetchCountedPage(head=>{
    let q=applyListFilters(supa.from(FAST_READ_VIEW).select(head?'id':VIEW_COLS,{count:'exact',head}),searchText);
    if(printedOnly!==null)q=q.eq(printCol,printedOnly);
    if(mode==='delivery_pending')q=q.not('id_trang_thai','in','(3,18)').eq(deliveredCol,false);
    if(mode==='delivery_success')q=q.or(`id_trang_thai.in.(3,18),${deliveredCol}.eq.true`);
    return q;
  },range,signal);
}
// Chưa in thường có hàng nghìn dòng. Đếm/phân trang trên bảng gốc nhẹ trước,
// chỉ join view đầy đủ cho các ID của trang; bỏ qua đường nhanh này nếu lọc NV quét
// hoặc nhóm giao thành công (các trường này phụ thuộc lịch sử/view).
async function fetchUnprintedPageLight(searchText,mode,printedOnly,range,signal,reuseHistory){
  if(printedOnly!==false||FILTER_NV_QUET!==''||isDeliveryFilter(mode))return null;
  const printed=await getOrderHistory('printed',signal,reuseHistory);
  if(signal.aborted||historyUrlLength(printed)>4000)return null;
  const page=await fetchCountedPage(head=>{
    let q=applyListFilters(supa.from(TABLE).select('id',{count:'exact',head}),searchText);
    return applyPrintedHistoryFilter(q,printed,false);
  },range,signal);
  const ids=(page.data||[]).map(row=>row.id);
  if(!ids.length)return {data:[],count:page.count};
  if(!ids.every(id=>/^\d+$/.test(String(id))))return null;
  const q=applyListFilters(supa.from(READ_VIEW).select(VIEW_COLS),searchText).in('id',ids);
  const {data,error}=await q.order('ngay',{ascending:false}).order('id',{ascending:false}).abortSignal(signal);
  if(error)throw error;
  // Có thêm/xóa/chuyển trạng thái đồng thời: dùng lại truy vấn view hoàn chỉnh.
  if(data?.length!==ids.length)return null;
  return {data,count:page.count};
}
function missingFastView(error){
  return ['PGRST205','PGRST204','42P01','42703','42501'].includes(String(error?.code||''));
}
let reloadVersion = 0;
let reloadController = null;
// Số đơn chờ đóng dùng chung với don_dong_hang, lọc theo người bán.
const UNPACKED_ORDER_VIEW = 'sql_don_chua_dong';
let countingUnpacked=false, recountUnpacked=false;
async function refreshUnpackedOrderNotice(){
  const el=document.getElementById('unpackedOrderNotice');
  if(!el||!supa||!STAFF_PERMISSION_READY)return;
  const sellerId=effectiveSellerId();
  el.href='./don_dong_hang.html'+(sellerId!==''?'?'+new URLSearchParams({id_nv:sellerId}).toString():'');
  if(countingUnpacked){recountUnpacked=true;el.hidden=true;return;}
  countingUnpacked=true;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
    let query=supa.from(UNPACKED_ORDER_VIEW).select('id',{count:'exact',head:true});
    if(sellerId!=='') query=query.eq('id_nv',sellerId);
    const {count,error}=await query.abortSignal(controller.signal);
    if(sellerId!==effectiveSellerId())return;
    if(error||!Number.isInteger(count)||count<0)throw error||new Error('Không có số đếm hợp lệ');
    el.textContent=count>0?`Còn ${count.toLocaleString('vi-VN')} đơn chưa đóng`:'';
    el.hidden=count===0;
  }catch(error){
    if(sellerId!==effectiveSellerId())return;
    el.textContent='Xem đơn chưa đóng';
    el.hidden=false;
    console.warn('Không đếm được đơn chưa đóng:',error);
  }finally{
    clearTimeout(timeout);
    countingUnpacked=false;
    if(recountUnpacked){recountUnpacked=false;void refreshUnpackedOrderNotice();}
  }
}
let searchReloadTimer = null;
let refreshSuccessTimer = null;
function queueOrderSearch(e){
  if(e?.isComposing)return;
  clearTimeout(searchReloadTimer);
  resetToPage1();
  ++reloadVersion;reloadController?.abort();
  setPagerBusy(true);
  const tb=document.getElementById('tbody');
  if(tb){tb.setAttribute('aria-busy','true');tb.dataset.backgroundLoading='false';tb.inert=true;}
  searchReloadTimer=setTimeout(()=>{searchReloadTimer=null;void reload({reuseHistory:true});},250);
}
function clearRefreshSuccess(){
  clearTimeout(refreshSuccessTimer);
  refreshSuccessTimer=null;
  document.querySelector('.grid')?.classList.remove('refresh-success');
  document.getElementById('sbMsg')?.classList.remove('refresh-success');
}
function showRefreshSuccess(version){
  if(version!==reloadVersion) return;
  clearRefreshSuccess();
  document.querySelector('.grid')?.classList.add('refresh-success');
  document.getElementById('sbMsg')?.classList.add('refresh-success');
  refreshSuccessTimer=setTimeout(clearRefreshSuccess,1000);
}
async function hydrateDeliveryPhotos(tb,data,signal,isCurrent){
  try{
    const ids=[...new Set(data.map(r=>r.ma_hd).filter(Boolean))];
    for(let i=0;i<ids.length;i+=50){
      const {data:rows,error}=await restrictStaff(supa.from(READ_VIEW).select('ma_hd,telegram_file_id')).in('ma_hd',ids.slice(i,i+50)).abortSignal(signal);
      if(error)throw error;
      if(!isCurrent())return;
      for(const r of rows||[]){
        if(!String(r.telegram_file_id??'').trim())continue;
        const cell=tb.querySelector('tr[data-ma="'+CSS.escape(r.ma_hd)+'"] [data-cell="ngay_xn"]');
        if(!cell||cell.querySelector('.delivery-photo-icon'))continue;
        const b=document.createElement('button');b.type='button';b.className='delivery-photo-icon';b.title='Xem ảnh giao hàng';b.setAttribute('aria-label',b.title);
        b.style.cssText='display:inline-flex!important;align-items:center;justify-content:center;flex:0 0 18px;width:18px!important;min-width:0!important;height:18px!important;min-height:0!important;padding:0!important;margin:0!important;border:0;background:none;color:#38bdf8;cursor:pointer;font-size:13px;line-height:1;vertical-align:middle';
        b.textContent='📷';
        b.onclick=async e=>{
          e.stopPropagation();
          const d=document.createElement('dialog');d.style.cssText='max-width:95vw;max-height:92vh;border:0;border-radius:12px;padding:12px';
          const close=document.createElement('button');close.textContent='✕ Đóng';close.style.cssText='display:block;margin:0 0 8px auto';
          const msg=document.createElement('div');msg.textContent='Đang tải ảnh...';
          const img=document.createElement('img');img.hidden=true;img.style.cssText='max-width:85vw;max-height:78vh;object-fit:contain';
          const controller=new AbortController();let url;
          d.append(close,msg,img);document.body.append(d);
          close.onclick=()=>d.close();d.addEventListener('close',()=>{controller.abort();if(url)URL.revokeObjectURL(url);d.remove();},{once:true});d.showModal();
          try{
            const response=await fetch('/api/nhan-vien-session',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delivery_image',ma_hd:r.ma_hd,telegram_file_id:r.telegram_file_id}),signal:controller.signal});
            if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.error||'Không tải được ảnh');}
            const blob=await response.blob();if(!d.open)return;
            url=URL.createObjectURL(blob);img.onload=()=>{msg.hidden=true;img.hidden=false;};img.onerror=()=>{msg.textContent='Không hiển thị được ảnh';};img.src=url;
          }catch(e){if(d.open)msg.textContent=e.message;}
        };
        const line=document.createElement('span');
        line.style.cssText='display:inline-flex!important;align-items:center;gap:5px;white-space:nowrap;vertical-align:middle';
        const date=cell.querySelector('.date-time');
        if(date){date.style.cssText='display:inline!important;white-space:nowrap;flex:none';line.append(date);}
        line.append(b);cell.append(line);
      }
    }
  }catch(e){if(!signal.aborted)console.warn('Delivery photo metadata:',e);}
}

function renderOrderTable(tb,data,rFrom,printedOnly){
  if(!data.length){
    if(tb)tb.innerHTML=`<tr><td colspan="14" class="empty">${printedOnly===null?'Không có đơn phù hợp.':printedOnly?'Không có đơn đã in phù hợp.':'Không có đơn chưa quét in phù hợp.'}</td></tr>`;
    refreshSelectionUI();return;
  }
  if (tb) tb.innerHTML = data.map((r,index)=>{
    const maRaw = r.ma_hd || '';
    const ma = esc(maRaw);

    return `
      <tr data-ma="${ma}" data-kh="${esc(r.ma_kh||'')}" data-seller="${esc(r.id_nv??'')}" data-pending-eligible="${isPendingNonCodOrder(r)?'1':'0'}"
          data-xacnhan="${esc(getScannerName(r))}"
          data-dong="${esc(r.nv_dong_hang||'')}"
          data-prepdate="${esc(r.ngay_chuan_bi_don||'')}"
          data-dongdate="${esc(r.ngay_dong_hang||'')}"
          data-giaothanhcong="${esc(r.ngay_giao_thanh_cong||'')}"
          data-nv_giaohang="${esc(r.nv_giao_hang||'')}"
          data-diachi="${esc(r.dia_chi || r.diachi || '')}">
        <td data-cell="chon" data-label="Chọn"><input class="order-check" type="checkbox" value="${ma}" data-packed="${r.don_dong_hang===true}" aria-label="Chọn ${ma}" ${selectedOrders.has(orderKey(maRaw))?'checked':''} ${!maRaw||selectionBusy?'disabled':''}></td>
        <td data-cell="stt" data-label="STT">${rFrom + index + 1}</td>
        <td data-cell="ma_hd" data-label="Mã hóa đơn"><span class="invoice-code">${maRaw?`<button type="button" class="show-invoice-qr" data-qr-ma="${ma}" title="Hiện QR hóa đơn" aria-label="Hiện QR hóa đơn ${ma}" aria-haspopup="dialog"><svg viewBox="0 0 21 21" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M0 0h9v9H0zM2 2v5h5V2zM12 0h9v9h-9zM14 2v5h5V2zM0 12h9v9H0zM2 14v5h5v-5z"/><path d="M3 3h3v3H3zM15 3h3v3h-3zM3 15h3v3H3zM12 12h3v3h-3zM18 12h3v6h-3zM15 15h3v6h-3zM12 18h2v3h-2zM19 19h2v2h-2z"/></svg></button><button type="button" class="copy-invoice" data-copy-ma="${ma}" title="Copy mã hóa đơn" aria-label="Copy mã hóa đơn ${ma}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>`:''}<span class="invoice-code-text">${ma}</span></span></td>
        <td data-cell="ma_vd" data-label="Mã VD">${esc(r.ma_vd ?? '')}</td>
        <td data-cell="vi_tri" data-label="Vị trí">${renderLocationCell(r)}</td>
        <td data-cell="ngay" data-label="Ngày">${fmtDateHTML(r.ngay)}</td>
        <td data-cell="ten_kh" data-label="Tên KH">${renderCustomerName(r)}</td>
        <td data-cell="nv_ban" data-label="NV bán">${esc(sellerName(r))}</td>
        <td data-cell="tong_tien" data-label="Tổng tiền" class="right">${r.tong_tien!=null ? Number(r.tong_tien).toLocaleString('vi-VN') : ''}</td>
        <td data-cell="trang_thai" data-label="Trạng thái">${renderStatusCell(maRaw, r.id_trang_thai)}</td>

        <td data-cell="ngay_xn" data-label="Ngày quét" class="col-ngay-xn" style="min-width:180px;white-space:nowrap">
          ${fmtDateHTML(r.ngay_trang_thai)}
        </td>

        <td data-cell="nv_quet" data-label="NV quét" class="col-nv-xn">${esc(getScannerName(r))}</td>

        <td class="col-nv-gl" data-cell="lich_su_giao_hang" data-label="Lịch sử GH" style="text-align:center">
          ${renderHistoryCell(maRaw)}
        </td>
        <td data-cell="don_hang" data-label="Đơn hàng">${renderPacking(r)}</td>
      </tr>`;
  }).join('');
  refreshSelectionUI();
}
async function reload({silent=false,reuseHistory=false}={}){
  clearTimeout(searchReloadTimer);searchReloadTimer=null;
  if(!reuseHistory)invalidateOrderHistory();
  const version=++reloadVersion;
  clearRefreshSuccess();
  reloadController?.abort();
  const controller=new AbortController();
  reloadController=controller;
  const tb=document.getElementById('tbody');
  if(!supa||!STAFF_PERMISSION_READY){
    if(tb){tb.innerHTML='<tr><td colspan="14" class="empty">Chưa xác định quyền nhân viên.</td></tr>';tb.removeAttribute('aria-busy');tb.inert=false;}
    setPagerBusy(false);return;
  }
  void refreshUnpackedOrderNotice();
  setPagerBusy(true);
  const qtxt=(document.getElementById('q')?.value||'').replace(/[%]/g,'').trim();
  if(!silent)setState(true,'đang lọc…');
  if(tb){
    tb.setAttribute('aria-busy','true');
    // Lọc chủ động khóa dòng cũ; đồng bộ nền vẫn cho xem/chọn trong lúc tải.
    tb.dataset.backgroundLoading=String(silent);
    tb.inert=!silent;
    if(!tb.querySelector('tr[data-ma]'))tb.innerHTML='<tr><td colspan="14" class="empty">Đang tải…</td></tr>';
  }
  const isCurrent=()=>version===reloadVersion&&!controller.signal.aborted;
  const {from:rFrom,to:rTo}=getPageRange();
  const mode=FILTER_STATUS,printedOnly=FILTER_PRINTED;
  try{
    if(selectedOnly&&!selectedOrders.size){
      if(tb)tb.innerHTML='<tr><td colspan="14" class="empty">Chưa chọn hóa đơn nào.</td></tr>';
      setTotalCount(0);setState(true,'sẵn sàng');refreshSelectionUI();return;
    }
    let res;
    try{
      res=await fetchUnprintedPageLight(qtxt,mode,printedOnly,{from:rFrom,to:rTo},controller.signal,reuseHistory);
    }catch(error){
      if(!isCurrent())return;
      console.warn('[FILTER] Lọc nhẹ không thực hiện được, dùng view đầy đủ:',error);
    }
    if(!isCurrent())return;
    if(!res&&!fastViewUnavailable){
      try{
        res=await fetchOrderPageFast(qtxt,mode,printedOnly,{from:rFrom,to:rTo},controller.signal);
      }catch(error){
        if(!isCurrent())return;
        if(!missingFastView(error))throw error;
        fastViewUnavailable=true;
        console.info('[FILTER] Chưa có view lọc nhanh hoặc chưa có quyền; dùng cách lọc cũ.');
      }
    }
    if(!res){
      const [printed,delivered]=await Promise.all([
        printedOnly===null?Promise.resolve(new Set()):getOrderHistory('printed',controller.signal,reuseHistory),
        isDeliveryFilter(mode)?getOrderHistory('delivered',controller.signal,reuseHistory):Promise.resolve(new Set())
      ]);
      if(!isCurrent())return;
      res=await fetchFilteredOrderPage(qtxt,mode,delivered,printed,printedOnly,{from:rFrom,to:rTo},controller.signal);
    }
    if(!isCurrent())return;
    const data=res.data||[],count=res.count;
    if(!Number.isInteger(count)||count<0)throw new Error('Không xác định được tổng số bản ghi.');
    if(silent&&(manualStatusSaving>0||selectionBusy||invoiceUpdateBusy)){
      window.requestOrderListRefresh?.();return;
    }
    setTotalCount(count);
    if(rFrom>=count&&count>0)return reload({silent,reuseHistory:true});
    // Hiển thị dữ liệu chính ngay; số đơn của khách hàng được gắn sau bằng truy vấn nền.
    const eligibleRows=data.filter(isPendingNonCodOrder);
    const visibleKeys=new Set(eligibleRows.map(r=>String(r.ma_kh??'').trim()).filter(Boolean));
    customerPendingCounts=silent?new Map([...customerPendingCounts].filter(([k])=>visibleKeys.has(k))):new Map();
    customerCountRefreshSeq.clear();
    renderOrderTable(tb,data,rFrom,printedOnly);
    void hydrateDeliveryPhotos(tb,data,controller.signal,isCurrent);
    setState(true,'sẵn sàng');
    if(!silent)showRefreshSuccess(version);
    if(eligibleRows.length)void hydrateCustomerPendingCounts(eligibleRows,version,controller.signal);
  }catch(err){
    if(!isCurrent())return;
    setState(false,'lỗi');
    if(!silent||!tb?.querySelector('tr[data-ma]')){
      if(tb)tb.innerHTML=`<tr><td colspan="14" class="empty">Lỗi: ${esc(err.message||err)}</td></tr>`;
    }else console.warn('Không tải lại được danh sách:',err);
    refreshSelectionUI();
  }finally{
    if(isCurrent()){
      if(tb){tb.removeAttribute('aria-busy');delete tb.dataset.backgroundLoading;tb.inert=false;}
      setPagerBusy(false);
    }
  }
}

/* ================== KHỞI TẠO ================== */
// Chỉ chạy một lần lúc khởi tạo trang (F5/mở lại), sau khi đã xác định quyền.
function resetFiltersOnPageLoad(){
  try{localStorage.removeItem(STATUS_FILTER_KEY);}catch{}
  FILTER_STATUS='delivery_pending';
  FILTER_PRINTED=true;
  FILTER_LOAI_DON='noncod';
  FILTER_NV_QUET='';
  FILTER_NV=STAFF_CAN_MANAGE_ORDERS?'':STAFF_OWN_ID;
  selectedOnly=false;
  packingOnly=false;
  selectedOrders.clear();
  selectedPacking.clear();
  PAGE_SIZE=100;
  CURRENT_PAGE=1;
  TOTAL_COUNT=0;
  for(const id of ['q','scan','filterNVQuet']){
    const el=document.getElementById(id);if(el)el.value='';
  }
  const status=document.getElementById('filterTrangThai');if(status)status.value=FILTER_STATUS;
  const orderType=document.getElementById('filterLoaiDon');if(orderType)orderType.value=FILTER_LOAI_DON;
  const seller=document.getElementById('filterNhanVien');
  if(seller){seller.value=FILTER_NV;if(!STAFF_CAN_MANAGE_ORDERS)seller.disabled=true;}
  const date=document.getElementById('capDate');if(date)date.value=todayYMD();
  syncInvoiceUpdateControls();
  refreshSelectionUI();
  updatePagerUI();
}

async function init(loginUser){
  if (!__ACCESS_OK__) return;
  try{

    if (!window.supabase || !window.supabase.createClient) {
      setState(false, 'Thiếu supabase-js (chưa load script @supabase/supabase-js@2 trước file app)');
      console.error('[INIT] supabase-js not found');
      return;
    }

    const INTERNAL_KEY = (typeof window.getInternalKey==='function') ? window.getInternalKey() : '';
    const base = (window.API_BASE || '').replace(/\/+$/,'');
    const cfgUrl = base ? `${base}/api/getConfig` : '/api/getConfig';
    const r = await fetch(cfgUrl, { headers: { 'x-internal-key': INTERNAL_KEY } });
    if(!r.ok){
      setState(false, `Không lấy được config (${r.status})`);
      console.error('[INIT] getConfig failed', r.status, await r.text().catch(()=>'')); 
      return;
    }
    const cfg = await r.json().catch(()=> ({}));

    // Lưu toàn bộ config runtime để các chức năng khác (đặc biệt webhook) dùng chung.
    APP_CONFIG = (cfg && typeof cfg === 'object') ? cfg : {};
    window.APP_CONFIG = APP_CONFIG;
    window.APP_WEBHOOK_URL = String(
      APP_CONFIG.webhook ||
      APP_CONFIG.WEBHOOK_URL ||
      APP_CONFIG.webhook_url ||
      ''
    ).trim();

    console.log('[INIT] webhook runtime =', getWebhookUrl());

    const { url, anon } = APP_CONFIG;
    if(!url || !anon){
      setState(false, 'Thiếu url/anon trong config');
      console.error('[INIT] Invalid config', cfg);
      return;
    }
    supa = window.supabase.createClient(url, anon);
    window.supa = supa;
    setState(true,'sẵn sàng');
  }catch(e){
    setState(false, esc(e.message||e));
    console.error('[INIT] exception', e);
    return;
  }

  // Tiêm CSS cho nút "Đã giao"
  (function injectDoneBtnCSS(){
    if (document.getElementById('btnDaGiaoStyle')) return;
    const style = document.createElement('style');
    style.id = 'btnDaGiaoStyle';
    style.textContent = `
      .btn-da-giao{
        background:#10b981; color:#fff; border:none;
        padding:6px 10px; border-radius:8px; font-weight:600; cursor:pointer;
      }
      .btn-da-giao:disabled{ opacity:.6; cursor:default; }
    `;
    document.head.appendChild(style);
  })();

  await Promise.all([initStaffPermission(loginUser),loadStatusCatalog()]);
  resetFiltersOnPageLoad();
  renderStatusFilterOptions();
  // Danh sách đơn không cần chờ danh mục NV bán/NV quét; khóa các combo đến khi sẵn sàng.
  const staffCatalogTask=(async()=>{
    await loadSellerOptions();
    document.querySelectorAll('#tbody tr[data-seller]').forEach(tr=>{
      const name=SELLER_NAMES.get(tr.dataset.seller);
      const cell=tr.querySelector('[data-cell="nv_ban"]');
      if(name&&cell)cell.textContent=name;
    });
    await loadScannerOptions();
  })();
  void staffCatalogTask.catch(e=>console.warn('Lỗi tải danh mục nhân viên:',e));

  showUserBar();
  bindPager();
    
  bindScanAndButtons(); bindOverlayControls();
  bindTableActions();
  bindViewRouteButton();

   
  window.startOrderRealtime?.();
  await reload();
}
// init() sẽ được gọi sau khi checkLogin() thành công trong HTML.

/* ========== SUPABASE REALTIME + THÔNG BÁO CHUÔNG ========== */
(function(){
  if (window.__DON_HANG_RT__) return;
  window.__DON_HANG_RT__ = true;

  (function injectNotifyStyles(){
    if (document.getElementById('notifyPatch')) return;
    const css = `
      #notifyPanel{
        background:#ffffff !important; color:#111827 !important;
        border:1px solid #e5e7eb !important; border-radius:12px !important;
        box-shadow:0 12px 28px rgba(0,0,0,.18) !important;
        width:300px !important;
      }
      #notifyPanel .np-head{
        background:#f9fafb !important; color:#111827 !important;
        border-bottom:1px solid #e5e7eb !important;
        font-weight:700; letter-spacing:.2px;
      }
      #notifyPanel .np-body{ max-height:55vh !important; }
      #notifyPanel .np-item{
        padding:10px 12px !important; border-bottom:1px dashed #e5e7eb !important;
        display:flex; flex-direction:column; gap:4px;
      }
      #notifyPanel .np-item:last-child{ border-bottom:none !important; }
      #notifyPanel .np-item time{ color:#6b7280 !important; font-size:12px !important; }
      #notifyPanel .np-empty{ color:#6b7280 !important; }
      #rtStatus{font-size:10px;font-weight:600;float:right;line-height:20px;}
    `;
    const style = document.createElement('style');
    style.id = 'notifyPatch'; style.textContent = css;
    document.head.appendChild(style);
  })();

  let NOTIFY_COUNT = 0;
  function setBellCount(n){
    NOTIFY_COUNT = Math.max(0, Math.min(99, Number(n)||0));
    const bell = document.getElementById('notifyBell');
    if (bell) {
      bell.setAttribute('data-count', String(NOTIFY_COUNT));
      bell.setAttribute('aria-label', NOTIFY_COUNT ? `Thông báo: ${NOTIFY_COUNT} chưa đọc` : 'Thông báo');
    }
    const badge = document.getElementById('notifyCount');
    if (badge) { badge.textContent = String(NOTIFY_COUNT); badge.hidden = NOTIFY_COUNT === 0; }
  }
  function bumpBell(n=1){ setBellCount(NOTIFY_COUNT + n); }

  (function bindBellReset(){
    const bell = document.getElementById('notifyBell');
    bell?.addEventListener('click', ()=> setBellCount(0));
  })();

  (function initCountFromDOM(){
    const list = document.getElementById('notifyList');
    if (!list) return;
    const init = list.querySelectorAll('.np-item').length;
    setBellCount(init);
  })();

  function pushNotify(text){
    const list = document.getElementById('notifyList');
    if(!list) return;
    const empty = list.querySelector('.np-empty'); if (empty) empty.remove();
    const item = document.createElement('div');
    item.className = 'np-item';
    const now = new Date().toLocaleString('vi-VN');
    const content = document.createElement('span');
    content.textContent = String(text);
    const time = document.createElement('time');
    time.textContent = now;
    item.append(content, time);
    if (list.firstChild) list.insertBefore(item, list.firstChild);
    else list.appendChild(item);
    const items = list.querySelectorAll('.np-item');
    if (items.length > 100) list.removeChild(items[items.length-1]);
    if (document.getElementById('notifyPanel')?.style.display !== 'block') bumpBell(1);
  }
  window.pushNotify = window.pushNotify || pushNotify;

  function updateRowFromRecord(r){
    if(!r || !r.ma_hd || !STAFF_PERMISSION_READY || (!STAFF_CAN_MANAGE_ORDERS && String(r.id_nv ?? '').trim()!==STAFF_OWN_ID)) return false;
    const tr = document.querySelector(`#tbody tr[data-ma="${CSS.escape(r.ma_hd)}"]`);
    if(!tr) return false;

    tr.dataset.xacnhan          = getScannerName(r);
    tr.dataset.dong             = (r.nv_dong_hang || '').trim();
    tr.dataset.prepdate         = r.ngay_chuan_bi_don || '';
    tr.dataset.dongdate         = r.ngay_dong_hang || '';
    tr.dataset.giaothanhcong    = r.ngay_giao_thanh_cong || '';
    tr.dataset.nv_giaohang      = r.nv_giao_hang || '';

    const cMaVD = tr.querySelector('[data-cell="ma_vd"]');
    if(cMaVD) cMaVD.textContent = r.ma_vd ?? '';
    const cLocation = tr.querySelector('[data-cell="vi_tri"]');
    if(cLocation) cLocation.innerHTML=renderLocationCell(r);
    const cPacking=tr.querySelector('[data-cell="don_hang"]');
    if(cPacking) cPacking.innerHTML=renderPacking(r);
    const packingCheck=tr.querySelector('.order-check');
    if(packingCheck)packingCheck.dataset.packed=String(r.don_dong_hang===true);
    refreshSelectionUI();
    const cNgay    = tr.querySelector('[data-cell="ngay"]');
    const cTen     = tr.querySelector('[data-cell="ten_kh"]');
    const cTien    = tr.querySelector('[data-cell="tong_tien"]');
    const cTT      = tr.querySelector('[data-cell="trang_thai"]');
    const cNgayXN  = tr.querySelector('[data-cell="ngay_xn"]');
    const cNVXN    = tr.querySelector('[data-cell="nv_quet"]');

    if (cNgay)    cNgay.innerHTML    = fmtDateHTML(r.ngay);
    if (cTen)     cTen.innerHTML     = renderCustomerName(r);
    tr.dataset.kh=String(r.ma_kh??'').trim();
    tr.dataset.seller=String(r.id_nv??'');
    tr.dataset.pendingEligible=isPendingNonCodOrder(r)?'1':'0';
    void refreshCustomerPendingCount(r);
    if (cTien)    cTien.textContent  = (r.tong_tien!=null ? Number(r.tong_tien).toLocaleString('vi-VN') : '');
    if (cTT)      cTT.innerHTML      = renderStatusCell(r.ma_hd, r.id_trang_thai);
    if (cNgayXN)  cNgayXN.innerHTML  = fmtDateHTML(r.ngay_trang_thai);
    if (cNVXN)    cNVXN.textContent  = getScannerName(r);
    const cSeller=tr.querySelector('[data-cell="nv_ban"]');
    if(cSeller) cSeller.textContent=sellerName(r);

    // Ẩn nút "Đã giao" nếu trạng thái đã giao xong
    const delivered = (()=> {
      const s = vnFold(statusLabel(r) || '');
      return s.includes(vnFold('thành công')) || s.includes(vnFold('đã giao')) || s.includes('done');
    })();
    if (delivered){
      tr.querySelectorAll('.btn-da-giao').forEach(b=> b.style.display='none');
    }

    return true;
  }

  // Cho các handler bên ngoài init() gọi được hàm cập nhật dòng.
  window.updateRowFromRecord = updateRowFromRecord;

  // Gom các sự kiện liên tiếp, không hủy truy vấn đang tải vì Realtime.
  let pendingRefresh = false, refreshTimer = null, stopped = false;
  const LIST_REFRESH_DELAY=700;
  function scheduleRefresh(){
    if (stopped) return;
    invalidateOrderHistory();
    pendingRefresh = true;
    if (document.hidden || refreshTimer !== null) return;
    refreshTimer = setTimeout(flushRefresh, LIST_REFRESH_DELAY);
  }
  async function flushRefresh(){
    refreshTimer = null;
    if (stopped || !pendingRefresh || document.hidden) return;
    if (invoiceUpdateBusy || selectionBusy || document.getElementById('tbody')?.getAttribute('aria-busy') === 'true' ||
        manualStatusSaving > 0) {
      refreshTimer = setTimeout(flushRefresh, LIST_REFRESH_DELAY); return;
    }
    pendingRefresh = false;
    await reload({silent:true});
  }
  window.requestOrderListRefresh=scheduleRefresh;
  function setRealtimeState(status){
    const el = document.getElementById('rtStatus');
    if (!el) return;
    el.textContent = status === 'SUBSCRIBED' ? '● Realtime online' : '● Đang mất kết nối';
    el.style.color = status === 'SUBSCRIBED' ? '#15803d' : '#b45309';
  }

  const deliveryToastSeen = new Set();
  async function showDeliverySuccessToast(payload){
    const row=payload.new;
    if(payload.table!=='giao_hang'||payload.eventType!=='INSERT'||String(row?.id_trang_thai)!=='18'||!row.ma_hd)return;
    const key=String(row.id??(row.ma_hd+'|'+row.ngay_trang_thai));
    if(deliveryToastSeen.has(key))return;
    deliveryToastSeen.add(key);
    if(deliveryToastSeen.size>500)deliveryToastSeen.delete(deliveryToastSeen.values().next().value);
    const {data:order,error}=await restrictStaff(supa.from(TABLE).select('ma_hd,ten_kh,dia_chi,tong_tien')).eq('ma_hd',row.ma_hd).limit(1).maybeSingle();
    if(error||!order)return;
    let name='';
    if(row.id_nhan_vien){
      const result=await supa.from('kv_nhan_vien').select('ten_nv').eq('id_nv',row.id_nhan_vien).limit(1).maybeSingle();
      name=result.data?.ten_nv||'';
    }
    let host=document.getElementById('deliverySuccessToasts');
    if(!host){
      host=document.createElement('div');host.id='deliverySuccessToasts';
      host.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;display:flex;flex-direction:column;gap:8px;width:min(360px,calc(100vw - 32px));pointer-events:none';
      document.body.append(host);
    }
    const toast=document.createElement('div');toast.setAttribute('role','status');
    toast.style.cssText='pointer-events:auto;background:#064e3b;color:#fff;border:1px solid #34d399;border-radius:12px;padding:14px;box-shadow:0 8px 24px #0006;font-size:14px;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere';
    const close=document.createElement('button');close.textContent='×';close.setAttribute('aria-label','Đóng');close.style.cssText='float:right;background:transparent;color:white;border:0;font-size:20px;cursor:pointer';close.onclick=()=>toast.remove();
    const title=document.createElement('strong');title.textContent='✓ GIAO HÀNG THÀNH CÔNG';
    const detail=document.createElement('div');detail.textContent=[order.ma_hd,order.ten_kh,order.dia_chi,name?'NV giao: '+name:'',order.tong_tien!=null?Number(order.tong_tien).toLocaleString('vi-VN')+' đ':''].filter(Boolean).join('\n');
    toast.append(close,title,detail);host.append(toast);
    void sendDeliveryDesktopNotification('GIAO HÀNG THÀNH CÔNG',detail.textContent,'delivery-'+key).catch(error=>console.warn('Desktop notification:',error));
    while(host.children.length>4)host.firstElementChild.remove();
    setTimeout(()=>toast.remove(),12000);
  }

  async function sendDeliveryDesktopNotification(title,body,tag){
    if(!('Notification' in window)||Notification.permission!=='granted')throw Error('Chrome chưa cho phép thông báo.');
    const options={body,tag};
    const registration=await navigator.serviceWorker?.getRegistration();
    if(registration?.active){
      try{await registration.showNotification(title,options);return;}catch(error){console.warn('Service worker notification:',error);}
    }
    const notification=new Notification(title,options);
    notification.onclick=()=>{window.focus();notification.close();};
  }
  function enableDeliveryDesktopNotifications(){
    const bell=document.getElementById('notifyBell');
    if(!bell||document.getElementById('testDesktopNotify'))return;
    const btn=document.createElement('button');btn.id='testDesktopNotify';btn.type='button';btn.textContent='🔔 Test Win';btn.title='Thử thông báo Windows';
    bell.insertAdjacentElement('afterend',btn);
    btn.onclick=async()=>{
      try{
        if(!('Notification' in window))throw Error('Trình duyệt không hỗ trợ thông báo.');
        if(Notification.permission==='default')await Notification.requestPermission();
        if(Notification.permission!=='granted')throw Error('Chrome đang chặn thông báo. Mở cài đặt quyền của trang và chọn Cho phép.');
        await sendDeliveryDesktopNotification('THỬ THÔNG BÁO WINDOWS','Mỹ phẩm Ngọc Châu – kiểm tra thông báo giao hàng','delivery-test');
        alert('Đã gửi yêu cầu thông báo. Nếu không thấy, kiểm tra cài đặt thông báo Windows và chế độ Không làm phiền.');
      }catch(error){alert(error.message);}
    };
  }
  enableDeliveryDesktopNotifications();

  function setupRealtime(){
    if (!supa || stopped || window.__DON_HANG_RT_CH__) return;
    const eventNames = {INSERT:'Thêm mới', UPDATE:'Cập nhật', DELETE:'Xóa'};
    function onChange(payload){
      const type = payload.eventType;
      if (!eventNames[type] || !STAFF_PERMISSION_READY) return;
      void showDeliverySuccessToast(payload).catch(error=>console.warn('Delivery toast:',error));
      if(!STAFF_CAN_MANAGE_ORDERS && (payload.table!==TABLE || type==='DELETE' || String(payload.new?.id_nv ?? '').trim()!==STAFF_OWN_ID)){
        scheduleRefresh(); return;
      }
      // DELETE chỉ có thể chứa khóa chính; không công bố dữ liệu bản ghi cũ.
      const ma = type === 'DELETE' ? '' : String(payload.new?.ma_hd || '').trim();
      const subject = payload.table === 'giao_hang' ? 'lịch sử giao hàng' : 'đơn hàng';
      const icon = type === 'INSERT' ? '➕' : type === 'DELETE' ? '🗑️' : '🔄';
      // Không mở alert khi n8n/nhân viên khác cập nhật liên tục; hiển thị trong chuông.
      const hasStatus=type!=='DELETE' && payload.new && Object.prototype.hasOwnProperty.call(payload.new,'id_trang_thai');
      const statusText=hasStatus ? ` — ${describeOrderStatus(payload.new.id_trang_thai)}` : '';
      pushNotify(`${icon} ${eventNames[type]} ${subject}${ma ? ' ' + ma : ''}${statusText}`);
      scheduleRefresh();
    }
    const ch = supa.channel('rt-don_hang')
      .on('postgres_changes', { event: '*', schema: 'public', table: TABLE }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'giao_hang' }, onChange);
    window.__DON_HANG_RT_CH__ = ch;
    ch.subscribe((status, error) => {
      if (stopped) return;
      setRealtimeState(status);
      if (status === 'SUBSCRIBED') scheduleRefresh();
      if (error) console.warn('Realtime:', status, error);
    });
  }
  window.startOrderRealtime = setupRealtime;
  // Đồng bộ bù khi quay lại tab hoặc kết nối mạng được khôi phục.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && window.__DON_HANG_RT_CH__) scheduleRefresh();
  });
  window.addEventListener('online', () => {
    if (window.__DON_HANG_RT_CH__) scheduleRefresh();
  });

  window.addEventListener('capnhat-don-hang', ()=>{
    onCapNhatDon();
  });

  window.addEventListener('beforeunload', ()=>{
    stopped = true;
    clearTimeout(refreshTimer);
    try { if (window.__DON_HANG_RT_CH__) supa.removeChannel(window.__DON_HANG_RT_CH__); } catch {}
  });
})();

/* ================== NHẬN TÍN HIỆU TỪ FORM CON ================== */
window.addEventListener('message', async (ev) => {
  const msg = (ev && ev.data) || {};
  if(ev.origin !== location.origin || ev.source !== document.getElementById('detailFrame')?.contentWindow) return;
  if(msg.type === 'don-updated' && ['confirm','ship'].includes(msg.action) && msg.ma_hd && supa){
    const ma=String(msg.ma_hd).trim();
    try{
      const {data,error}=await restrictStaff(supa.from('don_hang').select('id_trang_thai').eq('ma_hd',ma)).single();
      if(error) throw error;
      if(data?.id_trang_thai!==INTERNAL_STATUS.CHECKED){
        notifyStatusResult(`Đơn ${ma}: trạng thái hiện tại là ${describeOrderStatus(data?.id_trang_thai)}. Chưa xác nhận được trạng thái 16.`,false);
        return;
      }
      notifyStatusResult(`Xác nhận kiểm đơn thành công!\nMã hóa đơn: ${ma}\nTrạng thái: ${describeOrderStatus(data.id_trang_thai)}`);
    }catch(e){notifyStatusResult(`Đơn ${ma}: chưa đọc lại được trạng thái sau xác nhận.\n${e.message||e}`,false);}
  }else if(msg.type === 'close-overlay'){
    closeOverlay();
    window.requestOrderListRefresh?.();
  }
});

document.addEventListener('click', async event => {
  const button = event.target.closest?.('.show-invoice-qr');
  if (!button) return;
  event.stopPropagation();
  const code = button.dataset.qrMa;
  const dialog = document.getElementById('invoiceQr');
  const image = dialog.querySelector('.qr-image');
  dialog.querySelector('.qr-value').textContent = code;
  image.textContent = 'Đang tạo mã QR…';
  dialog.showModal();
  try {
    const {default: render} = await import('/js/pages/invoice-qr.js?v=1');
    if (dialog.open && dialog.querySelector('.qr-value').textContent === code) {
      image.replaceChildren(render(code));
    }
  } catch {
    image.textContent = 'Không tạo được mã QR. Vui lòng đóng và thử lại.';
  }
}, true);
