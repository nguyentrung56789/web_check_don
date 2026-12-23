
/* ================== CẤU HÌNH & TRẠNG THÁI ================== */
const TABLE = 'don_hang'; // bảng ghi và Realtime
const READ_VIEW = 'sql_kiem_tra_don_hang';
const VIEW_COLS = 'id,ngay,id_kh,ma_kh,ten_kh,dia_chi,tong_tien,ma_hd,chi_nhanh,dien_thoai,nv_giao_hang,ngay_chuan_bi_don,ngay_check_don,ngay_di_giao,ngay_giao_thanh_cong,ngay_dong_hang,nv_dong_hang,id_nv,url_anh,id_trang_thai,ma_vd,ten_nv,dien_thoai_nv,id_trang_thai_giao_hang,trang_thai,ngay_trang_thai,id_nhan_vien,created_at_giao_hang,nv_quet,thong_tin_checkin,don_dong_hang';
// Đọc tên nhân viên quét trực tiếp từ View mới.
function getScannerName(row){
  return String(row?.nv_quet ?? '').trim();
}
let STATUS_CATALOG = [];
async function loadStatusCatalog(){
  const {data,error}=await supa.from('giao_hang_trang_thai').select('id_trang_thai,trang_thai').order('id_trang_thai');
  if(error) throw error;
  STATUS_CATALOG = (data||[]).map(x=>[String(x.id_trang_thai),String(x.trang_thai)]);
}
function statusId(label){
  if(!label) return null;
  const entry=STATUS_CATALOG.find(([id,name])=>id===label||vnFold(name)===vnFold(label));
  if(!entry) throw new Error('Không tìm thấy mã trạng thái: '+label);
  return entry[0];
}
function statusLabel(row){
  const id = String(row?.id_trang_thai ?? '').trim();
  return STATUS_CATALOG.find(([code]) => code === id)?.[1] || '';
}
async function readOrderFromView(ma){
  const {data,error}=await supa.from(READ_VIEW).select(VIEW_COLS).eq('don_dong_hang',true).eq('ma_hd',ma).maybeSingle();
  if(error) throw error;
  return data;
}

let supa = null;

// Cấu hình runtime lấy từ /api/getConfig
let APP_CONFIG = {};


/* ================== PHÂN TRANG (OFFSET-BASED) ================== */
let PAGE_SIZE = 100;     // mặc định, có thể đổi ở #pgSize
let CURRENT_PAGE = 1;    // 1-based
let TOTAL_COUNT = 0;     // tổng theo bộ lọc hiện tại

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
  if(info) info.textContent = `Trang ${CURRENT_PAGE}/${totalPages()} — ${TOTAL_COUNT} bản ghi`;
  if(prev) prev.disabled = (CURRENT_PAGE<=1);
  if(next) next.disabled = (CURRENT_PAGE>=totalPages());
  const sizeSel = document.getElementById('pgSize');
  if(sizeSel && sizeSel.value !== String(PAGE_SIZE)) sizeSel.value = String(PAGE_SIZE);
}
function bindPager(){
  document.getElementById('pgPrev')?.addEventListener('click', ()=>{
    if (CURRENT_PAGE>1){ CURRENT_PAGE--; reload(); }
  });
  document.getElementById('pgNext')?.addEventListener('click', ()=>{
    if (CURRENT_PAGE<totalPages()){ CURRENT_PAGE++; reload(); }
  });
  document.getElementById('pgSize')?.addEventListener('change', ()=>{
    const v = parseInt(document.getElementById('pgSize').value,10) || 100;
    PAGE_SIZE = v;
    resetToPage1();
    reload();
  });
  updatePagerUI();
}

/* ================== BẢO VỆ TRANG (KHÔNG DÙNG NV) ================== */
if (typeof window.checkAccess === 'function') { try { window.checkAccess(); } catch(_) {} }
const __ACCESS_OK__ = true;


/* filter trạng thái theo don_hang.id_trang_thai */
const STATUS_FILTER_KEY = 'ddh_filter_status';
let FILTER_STATUS = ''; // mã text, ví dụ '01'
function loadStatusFilter(){ try{ FILTER_STATUS = localStorage.getItem(STATUS_FILTER_KEY) || ''; }catch{} }
function saveStatusFilter(){ try{ localStorage.setItem(STATUS_FILTER_KEY, FILTER_STATUS); }catch{} }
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

function debounce(fn,ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; }
function setScanMsg(cls,text){
  const el=document.getElementById('scanMsg');
  if(!text){ el && (el.textContent=''); el && (el.className='state muted'); return; }
  const isError=cls==='err';
  const icon=isError?'<span class="scan-warning-icon" aria-hidden="true">⚠︎</span> ':'';
  el && (el.innerHTML=`<b class="${cls}">${icon}${esc(text)}</b>`, el.className=isError?'state scan-error':'state');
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
  fr.removeAttribute('src'); fr.src=url; ov.style.display='flex';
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

/* ================== SCAN / NÚT ================== */
function bindScanAndButtons(){
  const scan=document.getElementById('scan');
  const btnCheck=document.getElementById('btnCheck');

  if (scan) scan.placeholder = 'Quét mã hóa đơn/mã vận đơn';

  scan?.focus();
  btnCheck?.addEventListener('click', ()=>{ setScanMsg('ok','Đang ở chế độ: Check đơn hàng'); });

  const processScan = ()=>{
    let code=(scan?.value||'').trim();
    if(!code){ setScanMsg('err','Vui lòng nhập/quet mã'); scan?.focus(); return; }
    checkAndOpenByScan(code);
    if(scan){ scan.value=''; scan.focus(); }
  };
  scan?.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); processScan(); }});
  scan?.addEventListener('input',()=>{ const v=scan.value; if(v && v.includes('\n')){ scan.value=v.replace(/\s+$/,''); processScan(); }});

  const $q=document.getElementById('q');
  if($q) $q.oninput=debounce(()=>{ resetToPage1(); reload(); },300);


  const selTT = document.getElementById('filterTrangThai');
  selTT?.addEventListener('change', ()=>{
    FILTER_STATUS = selTT.value;  // mã trạng thái dạng text
    saveStatusFilter();
    resetToPage1(); reload();
  });

  document.getElementById('filterNhanVien')?.addEventListener('change', e=>{
    if (FILTER_NV === e.target.value) return;
    FILTER_NV=e.target.value; resetToPage1(); reload();
  });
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

// Tìm theo mã hóa đơn trước, sau đó theo mã vận đơn; phân biệt lỗi truy vấn và mã trùng.
async function lookupScannedOrder(source, columns, code, packingOnly=false){
  for(const field of ['ma_hd','ma_vd']){
    let q=supa.from(source).select(columns).eq(field,code);
    if(packingOnly) q=q.eq('don_dong_hang',true);
    const {data,error}=await q.limit(2);
    if(error) throw new Error('Lỗi truy vấn Supabase: '+(error.message||String(error)));
    if((data||[]).length>1) throw new Error('Mã trùng nhiều bản ghi. Vui lòng kiểm tra lại mã hóa đơn: '+code);
    if(data?.length) return data[0];
  }
  return null;
}

function scanError(message){
  showSlideBanner('❌ '+message,'err');
  setScanMsg('err',message);
}

async function checkAndOpenByScan(code){
  try{
    setScanMsg('ok','Đang kiểm tra…');
    if(!supa){scanError('Supabase chưa sẵn sàng. Vui lòng thử lại.');return;}
    code=String(code??'').trim();
    const urlMatch=code.match(/[?&]ma_hd=([^&#]+)/i);
    if(urlMatch){
      try{code=decodeURIComponent(urlMatch[1]).trim();}
      catch{scanError('Mã QR không hợp lệ.');return;}
    }
    if(!code){scanError('Vui lòng nhập hoặc quét mã hóa đơn / mã vận đơn.');return;}

    // Giữ nguyên phạm vi đơn đóng hàng và thứ tự tìm kiếm của luồng cũ.
    const data=await lookupScannedOrder(READ_VIEW,'ma_hd,ma_vd',code,true);
    if(!data){
      // Chỉ kiểm tra bảng gốc để giải thích vì sao không thấy; không mở đơn ngoài phạm vi.
      const found=await lookupScannedOrder(TABLE,'ma_hd,ma_vd,don_dong_hang',code);
      if(!found){scanError('Không tìm thấy mã hóa đơn / mã vận đơn: '+code);return;}
      if(found.don_dong_hang!==true){
        scanError('Đơn hàng '+(found.ma_hd||code)+' chưa được chuyển đóng hàng.');return;
      }
      scanError('Đơn hàng '+(found.ma_hd||code)+' đã được chuyển đóng hàng nhưng chưa đọc được từ danh sách. Vui lòng tải lại hoặc kiểm tra quyền truy cập.');return;
    }
    if(!data.ma_hd){scanError('Đơn hàng thiếu mã hóa đơn: '+code);return;}

    const tenNV=getCurrentNVName();
    const qs=new URLSearchParams({ma_hd:data.ma_hd});
    const {data:detail,error:detailError}=await supa.from(READ_VIEW)
      .select('id_trang_thai,id_trang_thai_giao_hang').eq('don_dong_hang',true)
      .eq('ma_hd',data.ma_hd).maybeSingle();
    if(detailError) throw new Error('Lỗi truy vấn Supabase: '+(detailError.message||String(detailError)));
    if(!detail){scanError('Đơn hàng '+data.ma_hd+' không còn trong danh sách đóng hàng. Vui lòng kiểm tra lại.');return;}
    if(detail.id_trang_thai==='05'){
      scanError('Đơn hàng này đã bị hủy — không thể mở chi tiết.');return;
    }
    // Chỉ cho phép mở form xác nhận nếu hóa đơn đã có lịch sử Đã in (22).
    // Không dùng trạng thái hiện tại vì đơn có thể đã chuyển sang trạng thái khác.
    const {data:printedHistory,error:printedError}=await supa.from('giao_hang')
      .select('ma_hd').eq('ma_hd',data.ma_hd).eq('id_trang_thai','22').limit(1);
    if(printedError) throw new Error('Không kiểm tra được lịch sử Đã in: '+(printedError.message||String(printedError)));
    if(!printedHistory?.length){
      scanError('Đơn hàng '+data.ma_hd+' chưa có lịch sử Đã in (22) — không được xác nhận đơn.');return;
    }
    if(tenNV) qs.set('nv_xn',tenNV);
    setScanMsg('ok','Đã tìm thấy — mở chi tiết…');
    openOverlay(`check_don_giao_hang.html?${qs.toString()}`);
  }catch(err){
    scanError(err?.message||String(err));
  }
}

/* ================== TRẠNG THÁI + NÚT "ĐÃ GIAO" ================== */
function statusClass(val){
  const s = vnFold(STATUS_CATALOG.find(([id]) => id === String(val ?? '').trim())?.[1] || val || '');

  if (s === vnFold('Đã hủy') || s === vnFold('Đã chuyển hoàn')) return 'st-return';
  if (s === vnFold('Đã đóng hàng') || s === vnFold('Đã kiểm đơn')) return 'st-checked';
  if (s === vnFold('Đang giao hàng')) return 'st-shipping';
  if (s === vnFold('Giao thành công')) return 'st-success';

  return 'st-empty';
}

function renderStatusCell(ma, val){
  const raw = (val || '').toString().trim();
  const cls = statusClass(raw);

  // Trong từng đơn KHÔNG có "Tất cả" vì "Tất cả" chỉ dùng cho bộ lọc phía trên.
  // Dòng chưa có trạng thái sẽ hiện "—", bấm vào để chọn trạng thái.
  const statuses = [['', 'Chưa đóng'], ...STATUS_CATALOG.map(([id,name])=>[id,name])];

  const options = statuses.map(([value, label]) => {
    const selected = value === raw ? ' selected' : '';
    return `<option value="${esc(value)}"${selected}>${esc(label)}</option>`;
  }).join('');

  return `
    <select
      class="status-row-select ${cls}"
      data-ma="${esc(ma)}"
      data-old-status="${esc(raw)}"
      title="Bấm để đổi trạng thái"
    >${options}</select>
  `;
}

// UPDATE và INSERT trực tiếp vào table; không gọi RPC.
async function saveStatusWithHistory(ma_hd, newStatus){
  const ma_nv = getCurrentNVID();
  if (!ma_nv) throw new Error('Thiếu mã nhân viên đăng nhập. Vui lòng đăng nhập lại.');
  const code = statusId(newStatus);
  const {data: employees,error: empError} = await supa.from('kv_nhan_vien')
    .select('id_nv').eq('ma_nv',ma_nv).eq('hoat_dong',true).limit(2);
  if(empError) throw empError;
  if(employees?.length!==1 || employees[0].id_nv==null || !String(employees[0].id_nv).trim())
    throw new Error('Không xác định được id_nv của nhân viên đăng nhập.');
  const id_nv=String(employees[0].id_nv);
  const {data: order,error: orderError}=await supa.from('don_hang')
    .select('id,id_trang_thai').eq('ma_hd',ma_hd).single();
  if(orderError) throw orderError;
  async function existsHistory(){
    const {data,error}=await supa.from('giao_hang').select('ma_hd,id_trang_thai')
      .eq('ma_hd',ma_hd).eq('id_trang_thai',code).limit(1);
    if(error) throw error;
    return !!data?.length;
  }
  const duplicate=code!==null && await existsHistory();
  const nowVN=new Date(Date.now()+7*3600000).toISOString().slice(0,-1);
  const patch={id_trang_thai:code};
  if(code==='03'){
    patch.ngay_giao_thanh_cong=nowVN.slice(0,10);
    patch.nv_giao_hang=ma_nv;
  }
  let q=supa.from('don_hang').update(patch).eq('id',order.id);
  q=order.id_trang_thai===null?q.is('id_trang_thai',null):q.eq('id_trang_thai',order.id_trang_thai);
  const {data: updated,error: updateError}=await q.select('ma_hd,id_trang_thai');
  if(updateError) throw updateError;
  if(updated?.length!==1) throw new Error('Đơn đã thay đổi hoặc không có quyền cập nhật.');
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

  if (!ma_hd){
    showSlideBanner('❌ Thiếu mã hóa đơn', 'err');
    selectEl.value = oldStatus;
    return;
  }

  // Đổi màu ngay khi người dùng chọn
  selectEl.classList.remove('st-empty','st-return','st-checked','st-shipping','st-success');
  selectEl.classList.add(statusClass(newStatus));

  selectEl.disabled = true;

  try{
    const result = await saveStatusWithHistory(ma_hd, newStatus);

    selectEl.dataset.oldStatus = newStatus;

    // Đồng bộ lại toàn bộ dòng theo record mới từ DB
    if (typeof window.updateRowFromRecord === 'function') {
      const viewRow = await readOrderFromView(ma_hd);
      if(viewRow) window.updateRowFromRecord(viewRow); else await reload();
    } else {
      await reload();
    }

    const confirmed = await readOrderFromView(ma_hd);
    if (!confirmed || String(confirmed.id_trang_thai ?? '').trim() !== newStatus) {
      showSlideBanner('⚠️ Chưa xác nhận được trạng thái mới từ dữ liệu.', 'err');
    } else {
      showSlideBanner(result.duplicate ? `ℹ️ ${ma_hd}: trạng thái đã tồn tại trong giao_hang, không thêm trùng. Đã cập nhật đơn hàng.` : (newStatus ? `✅ Đã đổi trạng thái và lưu lịch sử: ${statusLabel(confirmed)}` : '✅ Đã bỏ trạng thái'), 'ok');
    }
    await reload();
  }catch(e){
    // Nếu lỗi, đọc lại dữ liệu thật (có thể giao dịch đã hoàn tất nhưng mất kết nối).
    try { await reload(); } catch (_) {}
    selectEl.value = selectEl.dataset.oldStatus || oldStatus;
    selectEl.classList.remove('st-empty','st-return','st-checked','st-shipping','st-success');
    selectEl.classList.add(statusClass(selectEl.value));

    showSlideBanner('❌ Lỗi cập nhật trạng thái: ' + esc(e.message || e), 'err');
  }finally{
    selectEl.disabled = false;
  }
}

/**
 * Đánh dấu đơn "Giao thành công"
 * - cập nhật DB
 * - cập nhật ngay UI (không reload) qua updateRowFromRecord
 * - ẩn nút "Đã giao"
 */
async function markDaGiao(ma_hd, btnEl){
  if (!supa){ showSlideBanner('❌ Supabase chưa khởi tạo', 'err'); return; }
  const nv_id = getCurrentNVID();
  if (!nv_id){ showSlideBanner('⚠️ Thiếu mã NV đăng nhập (ma_nv)', 'err'); return; }
  if (!ma_hd){ showSlideBanner('❌ Thiếu mã hóa đơn', 'err'); return; }

  const oldTxt = btnEl?.textContent;
  if (btnEl){ btnEl.disabled = true; btnEl.textContent = 'Đang cập nhật…'; }

  try{
    const result = await saveStatusWithHistory(ma_hd, '03');

    if (typeof window.updateRowFromRecord === 'function') {
      const viewRow = await readOrderFromView(ma_hd);
      if(viewRow) window.updateRowFromRecord(viewRow); else await reload();
    } else {
      await reload();
    }
    if (btnEl){ btnEl.style.display = 'none'; }

    const confirmed = await readOrderFromView(ma_hd);
    if (confirmed?.id_trang_thai !== statusId('Giao thành công')) {
      showSlideBanner('⚠️ Chưa xác nhận được trạng thái giao thành công từ don_hang.', 'err');
      return;
    }
    showSlideBanner(result.duplicate ? 'ℹ️ Trạng thái 03 đã tồn tại trong giao_hang, không thêm trùng. Đã cập nhật đơn hàng.' : '✅ Đã cập nhật: Giao thành công và lưu lịch sử', 'ok');
    try{
      if (typeof pushNotify === 'function'){
        pushNotify(`✅ Đơn ${ma_hd} → Giao thành công • NV: ${nv_id}`);
      }
    }catch{}
  }catch(e){
    showSlideBanner('❌ Lỗi cập nhật: ' + esc(e.message||e), 'err');
    if (btnEl){ btnEl.disabled = false; btnEl.textContent = oldTxt || 'Đã giao'; }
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
let selectedOnly = false, selectionBusy = false;
let packingFilter = 'pending';
const UNPACKED_VIEW = 'sql_don_chua_dong';
function historyFilterIds(){
  const label=STATUS_CATALOG.find(([id])=>id===FILTER_STATUS)?.[1];
  if(!label)return [FILTER_STATUS];
  return STATUS_CATALOG.filter(([,name])=>vnFold(name)===vnFold(label)).map(([id])=>id);
}
function packingSource(){
  if(FILTER_STATUS)return 'sql_don_dong_hang_lich_su_loc';
  if(packingFilter==='pending') return UNPACKED_VIEW;
  if(packingFilter==='packed') return 'sql_don_da_dong';
  return READ_VIEW;
}
function syncPackingFilter(){
  document.getElementById('packingFilter').value=packingFilter;
  const status=document.getElementById('filterTrangThai');
  status.disabled=false;
}
async function refreshUnpackedCount(version, signal){
  const el = document.getElementById('unpackedCount');
  if(!el || !supa) return;
  try{
    let query = supa.from(UNPACKED_VIEW).select('id', {count:'exact',head:true});
    if(FILTER_NV!=='') query=query.eq('id_nv',FILTER_NV);
    const {count,error} = await query.abortSignal(signal);
    if(version !== reloadVersion || signal.aborted) return;
    if(error || count == null) throw error || new Error('Không có số đếm');
    el.textContent = `Còn ${count.toLocaleString('vi-VN')} hóa đơn chưa đóng`;
  }catch(e){
    if(version === reloadVersion && !signal.aborted) el.textContent='Không đếm được hóa đơn chưa đóng';
  }
}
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
  selectionEl('btnViewRoute').disabled=selectionBusy||!selectedOrders.size;
  const packingBtn=selectionEl('btnPacking');
  for(const c of checks){if(c.checked)selectedPacking.set(c.value,c.dataset.packed==='true');}
  for(const ma of selectedPacking.keys()){if(!selectedOrders.has(ma))selectedPacking.delete(ma);}
  const mode=packingMode([...selectedOrders],selectedPacking);
  packingBtn.dataset.mode=mode;
  packingBtn.disabled=selectionBusy||mode!=='cancel';
  if(!selectionBusy)packingBtn.textContent=mode==='cancel'?'Hủy đóng hàng':mode==='mixed'?'Chọn cùng loại đơn':mode==='unknown'?'Chưa rõ trạng thái':'Hủy đóng hàng';
  packingBtn.title=mode==='mixed'?'Vui lòng chỉ chọn đơn đã đóng hàng hoặc đơn chưa đóng hàng.':'';
  selectionEl('selectionCount').textContent=`Đã chọn ${selectedOrders.size} đơn`;
}
function changeSelection(){refreshSelectionUI();if(selectedOnly){resetToPage1();reload();}}
function renderPacking(r){return r?.don_dong_hang===true?'<span class="packing-label">Đơn đóng hàng</span>':'';}
function batchesOf(arr,size=100){const out=[];for(let i=0;i<arr.length;i+=size)out.push(arr.slice(i,i+size));return out;}
async function openSelectedRoute(){
  if(selectionBusy||!supa||!selectedOrders.size)return;
  selectionBusy=true;refreshSelectionUI();
  try{
    const orders=[];
    for(const batch of batchesOf([...selectedOrders])){
      const {data,error}=await supa.from(READ_VIEW).select('ma_hd,ma_kh,ten_kh,thong_tin_checkin').eq('don_dong_hang',true).in('ma_hd',batch);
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
  if(mode!=='cancel')return;
  const target=mode==='transfer';
  const action=target?'Chuyển đóng hàng':'Hủy đóng hàng';
  selectionBusy=true;refreshSelectionUI();
  const btn=selectionEl('btnPacking');btn.textContent='Đang kiểm tra…';
  const confirmed=new Set();let failure='';
  try{
    // Đọc lại trạng thái hiện tại trước khi cập nhật để tránh thao tác nhầm.
    const fresh=new Map();
    for(const batch of batchesOf(ids)){
      const {data,error}=await supa.from(TABLE).select('ma_hd,don_dong_hang').in('ma_hd',batch);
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
      let query=supa.from(TABLE).update({don_dong_hang:target}).in('ma_hd',batch);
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
async function copyPackingInvoice(e){
  const button=e.target.closest('.copy-invoice');
  if(!button)return;
  const code=button.closest('tr').dataset.ma;
  if(!code)return;
  try{
    await navigator.clipboard.writeText(code);
  }catch{
    const field=document.createElement('textarea');
    field.value=code;
    field.style.cssText='position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(field);
    field.select();
    try{
      if(!document.execCommand('copy'))throw new Error();
    }catch{
      showSlideBanner('Không sao chép được mã '+code,'err');return;
    }finally{field.remove();button.focus({preventScroll:true});}
  }
  showSlideBanner('Đã sao chép '+code);
}
function bindViewRouteButton(){
  selectionEl('tbody').addEventListener('click',copyPackingInvoice);
  const tb=selectionEl('tbody');
  tb.addEventListener('change',e=>{
    const c=e.target.closest('.order-check');if(!c||selectionBusy)return;
    if(c.checked)selectedOrders.add(c.value);else selectedOrders.delete(c.value);changeSelection();
  });
  for(const id of ['selectPage','selectPageMobile'])selectionEl(id).addEventListener('change',e=>{
    if(selectionBusy)return;for(const c of visibleChecks()){if(e.target.checked)selectedOrders.add(c.value);else selectedOrders.delete(c.value);}changeSelection();
  });
  selectionEl('btnSelectedOnly').addEventListener('click',()=>{selectedOnly=!selectedOnly;resetToPage1();refreshSelectionUI();reload();});
  selectionEl('packingFilter').addEventListener('change',e=>{
    packingFilter=e.target.value;
    selectedOnly=false;
    resetToPage1();syncPackingFilter();refreshSelectionUI();reload();
  });
  syncPackingFilter();
  selectionEl('btnViewRoute').addEventListener('click',openSelectedRoute);
  selectionEl('btnPacking').addEventListener('click',transferPacking);
  selectionEl('btnToggleHeader').addEventListener('click',()=>{
    const header=selectionEl('orderHeader'),button=selectionEl('btnToggleHeader');
    header.hidden=!header.hidden;button.title=header.hidden?'Mở rộng':'Thu gọn';
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-expanded',String(!header.hidden));
  });
  refreshSelectionUI();
}

/* ============ DROPDOWN TRẠNG THÁI: render và áp dụng ============ */
function renderStatusFilterOptions(statusList){
  const sel = document.getElementById('filterTrangThai');
  if (!sel) return;

  // Luôn giữ đầy đủ đúng các trạng thái này, không phụ thuộc dữ liệu đang có trong DB
  const seen = new Set();
  const fixedStatuses = [['', 'Tất cả'], ...STATUS_CATALOG.filter(([,name])=>{
    const key=vnFold(name);
    if(seen.has(key))return false;
    seen.add(key);
    return true;
  })];

  // Chuyển bộ lọc đã lưu ở phiên bản cũ (tên) sang mã trạng thái.
  const fold = value => vnFold(value).replace(/đ/g,'d');
  const stored = String(FILTER_STATUS || '').trim();
  FILTER_STATUS = fixedStatuses.find(([id,name]) => id === stored || fold(name) === fold(stored))?.[0] || '';
  saveStatusFilter();

  sel.innerHTML = fixedStatuses
    .map(([value, label]) =>
      `<option value="${esc(value)}"${value === FILTER_STATUS ? ' selected' : ''}>${esc(label)}</option>`
    )
    .join('');
}

async function fetchDistinctStatuses(qtxt, from, to){
  let q = supa.from(READ_VIEW).select('id_trang_thai').eq('don_dong_hang',true);
  if(qtxt){
    const safe = qtxt.replace(/["\\(),%_*]/g, " ").trim();
    if(safe){ const pattern = '"%'+safe+'%"'; q=q.or(`ma_hd.ilike.${pattern},ma_vd.ilike.${pattern},ten_kh.ilike.${pattern}`); }
  }
  const { data } = await q;
  const set = new Set((data||[]).map(r => statusLabel(r).trim()).filter(Boolean));
  return [...set];
}

/* ================== TẢI DỮ LIỆU & RENDER ================== */
let FILTER_NV = '';
const SELLER_NAMES = new Map();
const FILTERABLE_SELLERS = new Set();
function sellerName(r){
  const id = String(r.id_nv ?? '').trim();
  return id ? (SELLER_NAMES.get(id) || id) : '—';
}
async function loadSellerOptions(){
  const sel = document.getElementById('filterNhanVien');
  try {
    const size = 500;
    for(let offset=0;;offset+=size){
      const {data,error}=await supa.from('kv_nhan_vien').select('id_nv,ten_nv,ma_nv').not('id_nv','is',null).order('id_nv').order('ten_nv').range(offset,offset+size-1);
      if(error) throw error;
      for(const r of data||[]){
        const id=String(r.id_nv??'').trim();
        if(id && !SELLER_NAMES.has(id)) SELLER_NAMES.set(id,String(r.ten_nv??'').trim()||id);
        if(id && String(r.ma_nv??'').trim()) FILTERABLE_SELLERS.add(id);
      }
      if((data||[]).length<size) break;
    }
    const entries=[...SELLER_NAMES].filter(([id])=>FILTERABLE_SELLERS.has(id)).sort((a,b)=>a[1].localeCompare(b[1],'vi')||a[0].localeCompare(b[0]));
    const counts=new Map();
    for(const [,name] of entries) counts.set(name,(counts.get(name)||0)+1);
    for(const [id,name] of entries) sel.add(new Option(counts.get(name)>1 ? `${name} (${id})` : name,id));
    sel.disabled=false;
  }catch(e){
    sel.options[0].textContent='Không tải được nhân viên';
    console.error('Lỗi tải nhân viên:',e);
  }
}
let reloadVersion = 0;
let reloadController = null;
async function reload(){
  const version = ++reloadVersion;
  reloadController?.abort();
  const controller = new AbortController();
  reloadController = controller;
  const tb=document.getElementById('tbody');
  if(!supa){ if(tb) tb.innerHTML='<tr><td colspan="13" class="empty">Chưa khởi tạo.</td></tr>'; return; }

  const qtxt=(document.getElementById('q')?.value||'').replace(/[%]/g,'').trim();

  setState(true, "đang lọc…");
  if(tb){
    tb.setAttribute("aria-busy", "true");
    tb.inert = true;
    if(!tb.querySelector("tr[data-ma]")) tb.innerHTML='<tr><td colspan="13" class="empty">Đang tải…</td></tr>';
  }

  let q = supa.from(packingSource()).select(VIEW_COLS, { count: 'exact' });
  q=q.eq('don_dong_hang',true);
  void refreshUnpackedCount(version, controller.signal);


  if(selectedOnly){
    if(!selectedOrders.size){
      if(tb){tb.innerHTML='<tr><td colspan="13" class="empty">Chưa chọn hóa đơn nào.</td></tr>';tb.removeAttribute('aria-busy');tb.inert=false;}
      setTotalCount(0);setState(true,'sẵn sàng');refreshSelectionUI();return;
    }
    q=q.in('ma_hd',[...selectedOrders]);
  }

  if(!selectedOnly && qtxt){
    const safe = qtxt.replace(/["\\(),%_*]/g, " ").trim();
    if(safe){ const pattern = '"%'+safe+'%"'; q=q.or(`ma_hd.ilike.${pattern},ma_vd.ilike.${pattern},ten_kh.ilike.${pattern}`); }
  }



  if (FILTER_STATUS) {
    q=q.overlaps('lich_su_ids',historyFilterIds());
    if(packingFilter==='pending')q=q.eq('chua_dong',true);
    if(packingFilter==='packed')q=q.eq('da_dong',true);
  }

  if (!selectedOnly && FILTER_NV !== '') q = q.eq('id_nv', FILTER_NV);

  q = q.order('ngay',{ascending:false}).order('id',{ascending:false});

  const { from: rFrom, to: rTo } = getPageRange();

  let data, count;
  try{
    const res = await q.range(rFrom, rTo).abortSignal(controller.signal).throwOnError();
    if (version !== reloadVersion) return;
    data  = res.data || [];
    count = res.count ?? 0;
    setTotalCount(count);
    if (rFrom >= count && count > 0) return reload();
    setState(true,'sẵn sàng');
  }catch(err){
    if (version !== reloadVersion) return;
    setState(false,'lỗi');
    if(tb) tb.innerHTML=`<tr><td colspan="13" class="empty">Lỗi: ${esc(err.message||err)}</td></tr>`;
    refreshSelectionUI();
    return;
  } finally {
    if (version === reloadVersion && tb) { tb.removeAttribute("aria-busy"); tb.inert = false; }
  }

  if (!data.length){
    if(tb) tb.innerHTML='<tr><td colspan="13" class="empty">Không có dữ liệu.</td></tr>';
    refreshSelectionUI();
    
    
    
    return;
  }

  if (tb) tb.innerHTML = data.map(r=>{
    const maRaw = r.ma_hd || '';
    const ma = esc(maRaw);

    return `
      <tr data-ma="${ma}" data-kh="${esc(r.ma_kh||'')}"
          data-xacnhan="${esc(getScannerName(r))}"
          data-dong="${esc(r.nv_dong_hang||'')}"
          data-prepdate="${esc(r.ngay_chuan_bi_don||'')}"
          data-dongdate="${esc(r.ngay_dong_hang||'')}"
          data-giaothanhcong="${esc(r.ngay_giao_thanh_cong||'')}"
          data-nv_giaohang="${esc(r.nv_giao_hang||'')}"
          data-diachi="${esc(r.dia_chi || r.diachi || '')}">
        <td data-cell="chon" data-label="Chọn"><input class="order-check" type="checkbox" value="${ma}" data-packed="${r.don_dong_hang===true}" aria-label="Chọn ${ma}" ${selectedOrders.has(orderKey(maRaw))?'checked':''} ${!maRaw||selectionBusy?'disabled':''}></td>
        <td data-cell="ma_hd" data-label="Mã hóa đơn"><span class="invoice-code">${maRaw ? `<button class="copy-invoice" type="button" title="Sao chép mã hóa đơn" aria-label="Sao chép ${ma}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/></svg></button>` : ''}<span>${ma}</span></span></td>
        <td data-cell="ma_vd" data-label="Mã VD">${esc(r.ma_vd ?? '')}</td>
        <td data-cell="vi_tri" data-label="Vị trí">${renderLocationCell(r)}</td>
        <td data-cell="ngay" data-label="Ngày">${fmtDateHTML(r.ngay)}</td>
        <td data-cell="ten_kh" data-label="Tên KH">${esc(r.ten_kh||'')}</td>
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

/* ================== KHỞI TẠO ================== */
async function init(){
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

    APP_CONFIG = (cfg && typeof cfg === 'object') ? cfg : {};
    window.APP_CONFIG = APP_CONFIG;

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

  

  await Promise.all([loadStatusCatalog(), loadSellerOptions()]);
  const requestedSeller=new URLSearchParams(location.search).get('id_nv');
  if(requestedSeller && SELLER_NAMES.has(requestedSeller)){
    FILTER_NV=requestedSeller;
    document.getElementById('filterNhanVien').value=FILTER_NV;
  }
  // Mỗi lần mở trang, luôn bật lọc chưa đóng; không khôi phục bộ lọc trạng thái cũ.
  packingFilter = 'pending';
  FILTER_STATUS = '';
  renderStatusFilterOptions();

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
    if(r?.don_dong_hang !== true || FILTER_STATUS || packingFilter!=='all'){ void reload(); return false; }
    if(!r || !r.ma_hd) return false;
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
    if (cTen)     cTen.textContent   = (r.ten_kh||'');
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
  function scheduleRefresh(){
    if (stopped) return;
    pendingRefresh = true;
    if (refreshTimer !== null) return;
    refreshTimer = setTimeout(flushRefresh, 450);
  }
  async function flushRefresh(){
    refreshTimer = null;
    if (stopped || !pendingRefresh) return;
    if (document.getElementById('tbody')?.getAttribute('aria-busy') === 'true' ||
        document.querySelector('#tbody .status-row-select:disabled')) {
      refreshTimer = setTimeout(flushRefresh, 350); return;
    }
    pendingRefresh = false;
    await reload();
  }
  function setRealtimeState(status){
    const el = document.getElementById('rtStatus');
    if (!el) return;
    el.textContent = status === 'SUBSCRIBED' ? '● Realtime online' : '● Đang mất kết nối';
    el.style.color = status === 'SUBSCRIBED' ? '#15803d' : '#b45309';
  }

  function setupRealtime(){
    if (!supa || stopped || window.__DON_HANG_RT_CH__) return;
    const eventNames = {INSERT:'Thêm mới', UPDATE:'Cập nhật', DELETE:'Xóa'};
    function onChange(payload){
      const type = payload.eventType;
      if (!eventNames[type]) return;
      // DELETE chỉ có thể chứa khóa chính; không công bố dữ liệu bản ghi cũ.
      const ma = type === 'DELETE' ? '' : String(payload.new?.ma_hd || '').trim();
      if(payload.table === TABLE && type === 'UPDATE' && payload.new?.don_dong_hang === false && ma){
        selectedOrders.delete(ma); selectedPacking.delete(ma);
        refreshSelectionUI();
      }
      const subject = payload.table === 'giao_hang' ? 'lịch sử giao hàng' : 'đơn hàng';
      const icon = type === 'INSERT' ? '➕' : type === 'DELETE' ? '🗑️' : '🔄';
      pushNotify(`${icon} ${eventNames[type]} ${subject}${ma ? ' ' + ma : ''}`);
      scheduleRefresh();
    }
    const ch = supa.channel('rt-don-dong-hang')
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

  window.addEventListener('capnhat-don-hang', scheduleRefresh);

  window.addEventListener('beforeunload', ()=>{
    stopped = true;
    clearTimeout(refreshTimer);
    try { if (window.__DON_HANG_RT_CH__) supa.removeChannel(window.__DON_HANG_RT_CH__); } catch {}
  });
})();

/* ================== NHẬN TÍN HIỆU TỪ FORM CON ================== */
window.addEventListener('message', (ev) => {
  const msg = (ev && ev.data) || {};
  if (msg.type === 'close-overlay' && ev.origin === location.origin && ev.source === document.getElementById('detailFrame')?.contentWindow) {
    closeOverlay();
    reload();

  }
});
