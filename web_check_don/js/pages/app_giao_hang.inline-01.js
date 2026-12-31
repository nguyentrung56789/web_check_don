
/*
 * app_giao_hang.js
 * Tách tự động từ app_giao_hang.html.
 * Các khối JavaScript nội tuyến được giữ nguyên thứ tự xuất hiện trong file gốc.
 */

    /*
     * KIỂM TRA ĐĂNG NHẬP CHUNG
     * Đọc giống main.html:
     *   1. localStorage["nv"]
     *   2. localStorage["chatwoot_crm_user"]
     * Ưu tiên ma_nv, nếu không có thì dùng id_nv.
     */
    window.deliveryAuthReady = window.checkLogin().then(user => {
      if(!user) return false;
      window.APP_LOGIN_USER=user;
      document.documentElement.classList.add('auth-ok');
      const who=document.getElementById('who');if(who)who.textContent=user.ten_nv||user.ma_nv;
      return user;
    });

  

    /*
     * Gắn thông tin nhân viên lên giao diện
     * trước khi chạy app_giao_hang.js.
     */
    (function hienThiNhanVien() {
      const user = window.APP_LOGIN_USER;

      if (!user) return;

      const who = document.getElementById("who");

      if (who) {
        who.textContent =
          `👤 ${user.ten_nv || user.ma_nv}`;
      }
    })();
  

/* global ZXing */
window.APP_GIAO_HANG_BUILD = '2026-12-20-pending-nav1';
/* ====================== app_giao_hang.js — build r7 (NO-GEO, CHECK-IN OVERLAY, SCAN BEEP, NOTIFY PANEL) ======================
 * - KHÔNG xin GPS, KHÔNG gửi vị trí/webhook tại file này
 * - Khi lên "Giao thành công": mở checkin.html full-screen từ TRÊN xuống (truyền đúng ma_kh & ma_hd)
 * - Nếu đơn đã "Giao thành công" từ trước: chỉ báo & dừng
 * - Gỡ panel chuông cũ; thay bằng Notify Panel (mở khi bấm 🔔 #tabBell)
 * - Thêm âm "beep" khi quét; mở khóa audio đúng cách cho iOS/Android
 * =========================================================================================================================== */

/* ===== Supabase (DB/Auth) - chờ internal_key.js tải cấu hình ===== */
let supa = null;

const confNV = {
  table: 'kv_nhan_vien',
  url: '',
  key: ''
};

const CFG = {
  ...(window.COD_CONFIG || {})
};

function safeTrim(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  return '';
}

function readConfigString(value, keys = []) {
  const direct = safeTrim(value);
  if (direct) return direct;

  if (value && typeof value === 'object') {
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const nested = safeTrim(value[key]);
        if (nested) return nested;
      }
    }
  }

  return '';
}

async function resolveSupabaseConfig() {
  if (window.configReady && typeof window.configReady.then === 'function') {
    await window.configReady;
  }

  let rawUrl = window.getConfig?.('url');
  let rawAnon = window.getConfig?.('anon');

  let url = readConfigString(rawUrl, [
    'url', 'value', 'SUPABASE_URL', 'supabaseUrl', 'supabase_url'
  ]);

  let anon = readConfigString(rawAnon, [
    'anon', 'key', 'value', 'SUPABASE_ANON', 'SUPABASE_ANON_KEY',
    'supabaseAnon', 'supabaseKey', 'supabase_anon_key'
  ]);

  if (!url || !anon) {
    const internalKey = typeof window.getInternalKey === 'function'
      ? safeTrim(window.getInternalKey())
      : '';

    const response = await fetch('/api/getConfig', {
      method: 'GET',
      headers: {
        'x-internal-key': internalKey,
        'Accept': 'application/json'
      },
      cache: 'no-store'
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Không lấy được cấu hình Supabase: HTTP ${response.status} ${detail}`);
    }

    const config = await response.json();

    if (!url) {
      url = readConfigString(config, [
        'url', 'SUPABASE_URL', 'supabaseUrl', 'supabase_url'
      ]);
    }

    if (!anon) {
      anon = readConfigString(config, [
        'anon', 'key', 'SUPABASE_ANON', 'SUPABASE_ANON_KEY',
        'supabaseAnon', 'supabaseKey', 'supabase_anon_key'
      ]);
    }
  }

  url = safeTrim(url).replace(/\/+$/, '');
  anon = safeTrim(anon);

  if (!url) throw new Error('Thiếu URL Supabase');
  if (!anon) throw new Error('Thiếu anon key Supabase');
  if (!/^https:\/\//i.test(url)) throw new Error(`URL Supabase không hợp lệ: ${url}`);

  console.log('[GIAO HÀNG] Cấu hình Supabase hợp lệ:', {
    url,
    urlType: typeof url,
    anonType: typeof anon,
    anonLength: anon.length
  });

  return { url, anon };
}

const supabaseReady = (async () => {
  const { url, anon } = await resolveSupabaseConfig();

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    throw new Error('Thư viện Supabase chưa được tải');
  }

  supa = window.supabase.createClient(String(url), String(anon), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });

  confNV.url = String(url);
  confNV.key = String(anon);
  CFG.url = String(url);
  CFG.key = String(anon);

  console.log('[GIAO HÀNG] Supabase sẵn sàng:', CFG.url);
  return supa;
})().catch(error => {
  console.error('[GIAO HÀNG] Lỗi khởi tạo Supabase:', error);
  const message = error instanceof Error ? error.message : String(error);
  alert(message || 'Không thể khởi tạo Supabase');
  throw error;
});

/* ===== Cấu hình động từ cod_config.js ===== */
const KEY_VD        = 'ma_vd'; // Tra cứu vận đơn từ view lịch sử
const PACK_HISTORY_VIEW = 'sql_don_hang_lich_sugiao_hang';
const KEY_DON_HD    = 'ma_hd';
const KEY_KH        = CFG.keyColKH   || 'ma_kh';
const DATE_COL      = CFG.dateCol    || 'ngay_chuan_bi_don';
const TABLE_DON     = 'don_hang'; // Ghi trạng thái và Realtime giữ nguyên
const ORDERS_READ_VIEW = 'sql_kiem_tra_don_hang'; // Chỉ đọc danh sách trượt lên
const ORDERS_DATE_COL = 'ngay_chuan_bi_don';
const MAP_CHECKIN_VIEW = 'sql_nv_checkin_khach_hang';
const TABLE_CT      = 'sql_don_hang_chi_tiet'; // View chi tiết loại hóa đơn hủy

/* ===== Helpers ===== */
const $=s=>document.querySelector(s);
const fmtMoney=n=>(Number(n||0)).toLocaleString('vi-VN');
const TZ='Asia/Ho_Chi_Minh';

/* ===== Slide banner (TRƯỢT TỪ TRÊN XUỐNG) ===== */
let slideEl=null;
function ensureSlide(){
  if(slideEl) return slideEl;
  slideEl=document.createElement('div');
  slideEl.id='slideNotice';
  slideEl.setAttribute('role','status');
  slideEl.style.cssText=`
    position:fixed;z-index:99999;left:50%;top:0;transform:translate(-50%,-120%);opacity:0;pointer-events:none;
    padding:12px 14px;border-radius:14px;font-weight:800;letter-spacing:.2px;line-height:1.35;box-shadow:0 10px 28px rgba(0,0,0,.22);
    background:#e0f2fe;color:#075985;border:1px solid #38bdf8;transition:transform .22s ease,opacity .22s ease;`;
  document.body.appendChild(slideEl);return slideEl;
}
function showSlide(msg,type='info',ms){
  const el=ensureSlide();
  if(type==='warn'){ el.style.background='#fde68a'; el.style.color='#92400e'; el.style.border='1px solid #f59e0b'; }
  else if(type==='ok'){ el.style.background='#bbf7d0'; el.style.color='#065f46'; el.style.border='1px solid #10b981'; }
  else if(type==='err'){ el.style.background='#fecaca'; el.style.color='#7f1d1d'; el.style.border='1px solid #ef4444'; }
  else { el.style.background='#e0f2fe'; el.style.color='#075985'; el.style.border='1px solid #38bdf8'; }
  let dur = typeof ms==='number' ? ms : 2800;
  if(type==='warn' && ms==null) dur=3200;
  if(type==='err'  && ms==null) dur=4200;
  el.textContent=String(msg||''); el.style.opacity='1'; el.style.transform='translate(-50%, 12px)';
  clearTimeout(showSlide._t); showSlide._t=setTimeout(()=>{ el.style.opacity='0'; el.style.transform='translate(-50%,-120%)'; }, dur);
}

/* ===== Notify Panel (🔔 #tabBell + #bellNum) ===== */
/* ===== Notify Panel (🔔 #tabBell + #bellNum) — canh NGAY DƯỚI CHUÔNG ===== */
(function initBellPanel(){
  // CSS
  if(!document.getElementById('notifyStyles')){
    const st=document.createElement('style');
    st.id='notifyStyles';
    st.textContent=`
      #notifyOverlay{position:fixed;inset:0;display:none;background:rgba(2,6,23,.35);z-index:99999}
      #notifyPanel{position:fixed;transform:translateX(-50%);
        width:min(92vw,520px);background:#fff;color:#111827;border:1px solid #e5e7eb;border-radius:14px;
        box-shadow:0 12px 28px rgba(0,0,0,.18)}
      .np-head{padding:12px 16px;font-weight:800;letter-spacing:.2px;background:#f9fafb;border-bottom:1px solid #e5e7eb;
        display:flex;align-items:center;justify-content:space-between}
      .np-close{border:none;background:transparent;font-size:18px;line-height:1;cursor:pointer;color:#6b7280}
      .np-close:hover{color:#111827}
      .np-body{max-height:55vh;overflow:auto}
      .np-item{padding:10px 14px;border-bottom:1px dashed #e5e7eb;display:flex;flex-direction:column;gap:4px}
      .np-item:last-child{border-bottom:none}
      .np-item time{color:#6b7280;font-size:12px}
      .np-empty{padding:14px;color:#6b7280;text-align:center}`;
    document.head.appendChild(st);
  }

  // Overlay + Panel
  let overlay=document.getElementById('notifyOverlay');
  if(!overlay){
    overlay=document.createElement('div');
    overlay.id='notifyOverlay';
    overlay.innerHTML=`
      <div id="notifyPanel" role="dialog" aria-modal="true" aria-labelledby="npTitle">
        <div class="np-head">
          <div id="npTitle">Thông báo</div>
          <button id="npClose" class="np-close" aria-label="Đóng">×</button>
        </div>
        <div id="notifyList" class="np-body">
          <div class="np-empty">Chưa có thông báo.</div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
  }

  const panel=document.getElementById('notifyPanel');
  const list =document.getElementById('notifyList');
  const btnX =document.getElementById('npClose');
  const bell =document.getElementById('tabBell');
  const badge=document.getElementById('bellNum');

  // --- Badge helper ---
  let COUNT=0;
  function setBadge(n){
    COUNT=Math.max(0, Math.min(99, Number(n)||0));
    if(!badge) return;
    badge.textContent=String(COUNT);
    badge.style.display = COUNT>0 ? 'block' : 'none';
  }
  function bump(n=1){ setBadge(COUNT+n); }

  // --- Đặt panel NGAY DƯỚI CHUÔNG ---
  function positionPanel(){
    if(!panel || !bell) return;
    const r = bell.getBoundingClientRect(); // toạ độ chuông
    const gap = 8;                          // khoảng cách dưới chuông
    // vị trí ngang: tâm theo chuông, nhưng giữ không tràn mép
    const vw = Math.max(document.documentElement.clientWidth, window.innerWidth || 0);
    const panelW = Math.min(vw * 0.92, 520);
    let left = r.left + r.width/2;
    left = Math.max(panelW/2 + 6, Math.min(vw - panelW/2 - 6, left));
    panel.style.left = left + 'px';
    panel.style.top  = (r.bottom + gap) + 'px';
  }

  // --- Mở/Đóng panel ---
  function onEsc(e){ if(e.key==='Escape') closePanel(); }
  function openPanel(){
    overlay.style.display='block';
    positionPanel();           // <<— CANH DƯỚI CHUÔNG NGAY KHI MỞ
    setBadge(0);
    document.addEventListener('keydown',onEsc);
  }
  function closePanel(){
    overlay.style.display='none';
    document.removeEventListener('keydown',onEsc);
  }
  addEventListener('resize', ()=>{ if(overlay.style.display==='block') positionPanel(); });

  // --- Gắn events ---
  bell?.addEventListener('click',(e)=>{ e.stopPropagation(); if(overlay.style.display==='block') closePanel(); else openPanel(); });
  btnX?.addEventListener('click',closePanel);
  overlay.addEventListener('click',e=>{ if(e.target===overlay) closePanel(); });

  // --- API công khai để nơi khác push thông báo ---
  function esc(s){ return String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
  window.pushNotify = function(text){
    if(!list) return;
    const empty=list.querySelector('.np-empty'); if(empty) empty.remove();
    const item=document.createElement('div');
    item.className='np-item';
    const now=new Date().toLocaleString('vi-VN');
    item.innerHTML=`${esc(text)}<time>${now}</time>`;
    list.prepend(item);
    const items=list.querySelectorAll('.np-item');
    if(items.length>100) list.removeChild(items[items.length-1]);
    bump(1);
  };
  window.setNotifyCount = setBadge;

  // Khởi tạo badge theo số item hiện có
  setBadge(list.querySelectorAll('.np-item').length);
})();


/* ===== Time helpers ===== */
function fmtDateVN(input){
  if(!input) return '';
  const d=new Date(input);
  const f=new Intl.DateTimeFormat('vi-VN',{timeZone:TZ,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  return f.format(d).replace(',','');
}
function nowVN_ddmmyyyy_hhmm(){
  const fmt=new Intl.DateTimeFormat('en-GB',{ timeZone:TZ, day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', hour12:false });
  const parts=Object.fromEntries(fmt.formatToParts(new Date()).map(p=>[p.type,p.value]));
  return `${parts.day}-${parts.month}-${parts.year} ${parts.hour}:${parts.minute}`;
}

/* ===== Supabase REST helpers ===== */
async function sbSelect(table,filterObj,selectCols='*',signal){
  await supabaseReady;
  const qs=new URLSearchParams({select:selectCols,...filterObj}).toString();
  const res=await fetch(`${CFG.url}/rest/v1/${table}?${qs}`,{signal,headers:{apikey:CFG.key,Authorization:`Bearer ${CFG.key}`}});
  if(!res.ok)throw new Error(await res.text());return res.json();
}
async function sbSelectWithCount(table,filterObj,selectCols='*',signal){
  await supabaseReady;
  const qs=new URLSearchParams({select:selectCols,...filterObj}).toString();
  const res=await fetch(`${CFG.url}/rest/v1/${table}?${qs}`,{signal,cache:'no-store',headers:{apikey:CFG.key,Authorization:`Bearer ${CFG.key}`,'Prefer':'count=exact'}});
  if(!res.ok)throw new Error(await res.text());
  const rows=await res.json();
  const range=res.headers.get('content-range');
  let total=null;
  if(range&&range.includes('/')){ const n=range.split('/').pop(); total=/^\d+$/.test(n)?Number(n):null; }
  return {rows,total};
}
async function sbPatch(table,filterObj,bodyObj){
  await supabaseReady;
  const qs=new URLSearchParams(filterObj).toString();
  const res=await fetch(`${CFG.url}/rest/v1/${table}?${qs}`,{
    method:'PATCH',
    headers:{apikey:CFG.key,Authorization:`Bearer ${CFG.key}`,'Content-Type':'application/json',Prefer:'return=representation'},
    body:JSON.stringify(bodyObj)
  });
  if(!res.ok)throw new Error(await res.text());return res.json();
}

/* ===== Đếm số đơn phải giao từ trạng thái hiện tại trong don_hang ===== */
const customerNotice=document.getElementById('customerPendingNotice');
let customerWarningCode='',customerWarningSeq=0;
function resetCustomerWarning(code,mode,force=false){
  const key=mode+':'+code;
  if(!force&&customerWarningCode===key)return;
  customerWarningCode=key;customerWarningSeq++;
  if(customerNotice){customerNotice.hidden=true;customerNotice.textContent='';}
}

// Đơn KHÔNG COD gồm ma_vd NULL hoặc đúng chuỗi rỗng; loại mã vận đơn có giá trị.
const NON_COD_FILTER='ma_vd.is.null,ma_vd.eq.""';
const isNonCodOrder=row=>row?.ma_vd===null||row?.ma_vd==='';
const isDeliveredOrder=row=>['3','18'].includes(safeTrim(row?.id_trang_thai));
const showPendingCount=(row,count)=>isNonCodOrder(row)&&!isDeliveredOrder(row)&&count>1;
// Chỉ đếm đơn chưa giao: trạng thái NULL hoặc khác 3,18.
// Lấy theo lô khách hàng, không phụ thuộc bộ lọc nhân viên, ngày hay trạng thái đang xem.
async function loadCustomerPendingCounts(rows,signal){
  await supabaseReady;
  const codes=[...new Set(rows.map(r=>safeTrim(r.ma_kh)).filter(Boolean))];
  const counts=new Map();
  for(let i=0;i<codes.length;i+=50){
    const batch=codes.slice(i,i+50);
    const grouped=new Map(batch.map(k=>[k,new Set()]));
    for(let offset=0;;offset+=500){
      if(signal?.aborted)throw new DOMException('Aborted','AbortError');
      const query=supa.from(TABLE_DON).select('id,ma_kh,ma_hd,ma_vd,id_trang_thai')
        .in('ma_kh',batch).or(`and(or(${NON_COD_FILTER}),or(id_trang_thai.is.null,id_trang_thai.not.in.(3,18)))`)
        .order('ma_kh').order('ma_hd').order('id').range(offset,offset+499);
      const {data,error}=await (signal?query.abortSignal(signal):query);
      if(error)throw error;
      for(const r of data||[]){
        const ma=safeTrim(r.ma_hd);
        // Kiểm tra lại điều kiện và đếm mỗi mã hóa đơn một lần.
        if(ma&&isNonCodOrder(r)&&!isDeliveredOrder(r))grouped.get(safeTrim(r.ma_kh))?.add(ma);
      }
      if((data||[]).length<500)break;
    }
    for(const [key,orders] of grouped)counts.set(key,orders.size);
  }
  return counts;
}
const SCAN_SUCCESS_NOTICE_MS=1800;
async function showCustomerPendingAfterScan(maKh,savedAt=0,warningSeq=customerWarningSeq){
  const kh=safeTrim(maKh);
  if(!kh)return;
  try{
    const counts=await loadCustomerPendingCounts([{ma_kh:kh}]);
    if(warningSeq!==customerWarningSeq)return;
    const count=counts.get(kh);
    const message=count>1?'⚠ Lưu ý: Khách hàng này còn '+count+' đơn chưa giao hàng':'';
    // Hiện thông tin ngay; giữ banner thành công như cũ, nhưng KHÔNG khóa quét.
    if(customerNotice){customerNotice.textContent=message;customerNotice.hidden=!message;}
    if(message&&savedAt){
      const remaining=Math.max(0,SCAN_SUCCESS_NOTICE_MS-(Date.now()-savedAt));
      setTimeout(()=>{if(warningSeq===customerWarningSeq&&!savingDelivery)showSlide(message,'err',6000);},remaining);
    }
  }catch(e){
    if(warningSeq!==customerWarningSeq)return;
    console.warn('[GIAO HÀNG] Không kiểm tra được số đơn phải giao:',e);
    if(customerNotice){
      customerNotice.textContent='⚠ Không kiểm tra được số đơn chưa giao của khách hàng';
      customerNotice.hidden=false;
    }
  }
}

/* ===== Lấy mã khách theo mã hóa đơn ===== */
async function getMaKhByMaHd(ma_hd){
  try{
    const rows=await sbSelect(TABLE_DON,{[KEY_DON_HD]:`eq.${ma_hd}`,limit:1},KEY_KH);
    return rows?.[0]?.[KEY_KH]??null;
  }catch(e){console.warn('Không lấy được mã khách:',e);return null;}
}

/* ===== Đăng nhập (gọn/chống lỗi) ===== */
(function initAuthSection(){
  const app=document.getElementById('app'), who=document.getElementById('who');
  const userBtn=document.getElementById('userBtn'), userMenu=document.getElementById('userMenu');
  window.deliveryAuthReady.then(u=>{if(!u)return;if(app)app.style.display='block';if(who)who.textContent=u.ten_nv||u.ma_nv;});
  if(userBtn&&userMenu){
    userBtn.addEventListener('click',()=>userMenu.style.display=userMenu.style.display==='block'?'none':'block');
    document.addEventListener('click',e=>{if(!userBtn.contains(e.target)&&!userMenu.contains(e.target))userMenu.style.display='none';});
  }
})();

/* ===== CAMERA: một stream, giải mã thích ứng, tự tắt 60s ===== */
const video=$('#preview'),startBtn=$('#startBtn'),refreshBtn=$('#refreshBtn'),camCard=$('#camCard'),beep=$('#beep');
const scanTools=$('#scanCameraTools'),scanTorch=$('#scanTorch'),scanZoom=$('#scanZoom'),scanZoomWrap=$('#scanZoomWrap'),scanZoomValue=$('#scanZoomValue');
const formats=[ZXing.BarcodeFormat.CODE_128,ZXing.BarcodeFormat.EAN_13,ZXing.BarcodeFormat.EAN_8,ZXing.BarcodeFormat.QR_CODE];
function makeScanReader(harder=false){
  const h=new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS,formats]]);
  if(harder)h.set(ZXing.DecodeHintType.TRY_HARDER,true);
  return new ZXing.BrowserMultiFormatReader(h);
}
let reader=makeScanReader(),hardReader=makeScanReader(true);
let currentStream=null,last='',scanLock=false,noScanTimer=null;
let scanTimer=null,cameraGeneration=0,cameraStarting=false,cameraWanted=false;
let focusCaps={},cameraControlQueue=Promise.resolve(),torchOn=false;
const cameraBlocks=new Set();
let deferredCameraStop=null;
const SHEET_CAMERA_STOP_MS=300;
function vibrate(p){try{navigator.vibrate?p=navigator.vibrate(p):camCard?.classList.add('flash'),setTimeout(()=>camCard?.classList.remove('flash'),400);}catch{camCard?.classList.add('flash');setTimeout(()=>camCard?.classList.remove('flash'),400);}}
function setInfo(type,t){
  // Dùng ô trạng thái dưới camera, không tạo dòng thông báo phía trên.
  const el=document.getElementById('statusText');
  const message=String(t??'').trim();
  // Camera tự khởi động lại không xóa kết quả quét vừa hiển thị.
  if(!el || !message || message==='Đang quét...')return;
  el.classList.remove('info-ok','info-err','info-warn');
  if(type==='ok')el.classList.add('info-ok');
  else if(type==='err')el.classList.add('info-err');
  else if(type==='warn')el.classList.add('info-warn');
  el.textContent=message;
  el.title=message;
  el.scrollLeft=0;
}
function hasLiveCamera(){return !!currentStream?.getVideoTracks().some(t=>t.readyState==='live');}
function cameraAllowed(){const app=document.getElementById('app');return !!app&&getComputedStyle(app).display!=='none'&&document.visibilityState!=='hidden'&&!cameraBlocks.size;}
function startNoScanTimer(){
  clearTimeout(noScanTimer);
  noScanTimer=setTimeout(()=>{sleepCamera();showSlide('⏸ Tự tắt camera sau 60s không quét mã');},60000);
}
function stopTracks(stream){try{stream?.getTracks().forEach(t=>t.stop());}catch{}}
function sleepCamera(keepWanted=false,message='⏸ Camera đã tắt do không có mã trong 60s.'){
  clearTimeout(deferredCameraStop);deferredCameraStop=null;
  if(!keepWanted)cameraWanted=false;
  cameraGeneration++;
  clearTimeout(scanTimer);clearTimeout(noScanTimer);scanTimer=noScanTimer=null;
  const old=currentStream;currentStream=null;
  stopTracks(old);if(video?.srcObject!==old)stopTracks(video?.srcObject);
  try{video?.pause();if(video)video.srcObject=null;}catch{}
  try{reader.reset();hardReader.reset();}catch{}
  if(scanTools)scanTools.hidden=true;
  if(scanTorch){scanTorch.hidden=true;scanTorch.setAttribute('aria-pressed','false');}
  if(scanZoomWrap)scanZoomWrap.hidden=true;
  torchOn=false;focusCaps={};cameraControlQueue=Promise.resolve();
  if(startBtn)startBtn.disabled=false;
  if(message)setInfo('',message);
}
async function ensureCamera(){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera cần HTTPS và quyền truy cập camera.');
  // Chỉ lùi cấu hình khi không phù hợp, không xin quyền lặp lại nếu người dùng từ chối.
  const profiles=[{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30,max:30}}, {facingMode:{ideal:'environment'},width:{ideal:640},height:{ideal:480}}, {facingMode:{ideal:'environment'}}];
  for(let i=0;i<profiles.length;i++){
    try{return await navigator.mediaDevices.getUserMedia({video:profiles[i],audio:false});}
    catch(e){if(i===profiles.length-1||!['OverconstrainedError','ConstraintNotSatisfiedError','NotFoundError'].includes(e.name))throw e;}
  }
}
function trackCapabilities(track){try{return track?.getCapabilities?.()||{};}catch{return {};}}
function trackSettings(track){try{return track?.getSettings?.()||{};}catch{return {};}}
async function tuneFocus(track){
  const caps=trackCapabilities(track);
  for(const key of ['focusMode','exposureMode','whiteBalanceMode']){
    if(Array.isArray(caps[key])&&caps[key].includes('continuous')){
      try{const old=track.getConstraints?.()||{};await track.applyConstraints({...old,advanced:[...(old.advanced||[]),{[key]:'continuous'}]});}catch{}
    }
  }
}
function cameraControls(track){
  focusCaps=trackCapabilities(track);
  const settings=trackSettings(track),z=focusCaps.zoom;
  const torchSupported=focusCaps.torch===true||Array.isArray(focusCaps.torch)&&focusCaps.torch.includes(true);
  if(scanTorch){scanTorch.hidden=!torchSupported;scanTorch.textContent='🔦 Đèn';scanTorch.setAttribute('aria-pressed','false');}
  const zoomSupported=!!z&&Number.isFinite(z.min)&&Number.isFinite(z.max)&&z.max>z.min;
  if(scanZoomWrap)scanZoomWrap.hidden=!zoomSupported;
  if(zoomSupported&&scanZoom){
    scanZoom.min=String(z.min);scanZoom.max=String(Math.min(z.max,Math.max(z.min,4)));
    if(Number(scanZoom.max)<=z.min)scanZoom.max=String(z.max);
    scanZoom.step=String(z.step>0?z.step:.1);
    scanZoom.value=String(Math.min(Number(scanZoom.max),Math.max(z.min,settings.zoom??z.min)));
    scanZoomValue.textContent=Number(scanZoom.value).toFixed(1)+'×';
  }
  if(scanTools)scanTools.hidden=!torchSupported&&!zoomSupported;
}
function applyCameraControl(key,value){
  const track=currentStream?.getVideoTracks()[0],generation=cameraGeneration;
  if(!track)return Promise.resolve(false);
  const job=cameraControlQueue.catch(()=>{}).then(async()=>{
    if(generation!==cameraGeneration||track.readyState!=='live')return false;
    try{
      const old=track.getConstraints?.()||{};
      const advanced=(old.advanced||[]).map(x=>{const copy={...x};delete copy[key];return copy;}).filter(x=>Object.keys(x).length);
      await track.applyConstraints({...old,advanced:[...advanced,{[key]:value}]});
      return generation===cameraGeneration;
    }catch(e){console.warn('[CAMERA]',key,e);return false;}
  });
  cameraControlQueue=job;return job;
}
scanTorch?.addEventListener('click',async()=>{
  if(scanTorch.disabled)return;scanTorch.disabled=true;
  const gen=cameraGeneration,next=!torchOn;
  try{if(await applyCameraControl('torch',next)){torchOn=next;scanTorch.setAttribute('aria-pressed',String(next));scanTorch.textContent=next?'🔦 Tắt đèn':'🔦 Đèn';}
  else if(gen===cameraGeneration){setInfo('warn','Thiết bị không bật được đèn camera');showSlide('Thiết bị không bật được đèn camera','warn');}}
  finally{scanTorch.disabled=false;}
});
scanZoom?.addEventListener('change',async()=>{
  const gen=cameraGeneration;
  if(await applyCameraControl('zoom',Number(scanZoom.value))){scanZoomValue.textContent=Number(scanZoom.value).toFixed(1)+'×';}
  else if(gen===cameraGeneration){const v=trackSettings(currentStream?.getVideoTracks()[0]).zoom;if(Number.isFinite(v)){scanZoom.value=String(v);scanZoomValue.textContent=v.toFixed(1)+'×';}setInfo('warn','Không chỉnh được zoom camera');showSlide('Không chỉnh được zoom camera','warn');}
});
function isDecodeMiss(e){return [ZXing.NotFoundException,ZXing.ChecksumException,ZXing.FormatException].some(C=>typeof C==='function'&&e instanceof C);}
function runScanLoop(generation){
  let misses=0,lastFrame=-1,frameSize='',unexpected=0;
  const tick=()=>{
    if(generation!==cameraGeneration)return;
    if(cameraBlocks.size)return; // Biểu mẫu đã chặn quét; chờ tắt camera sau animation.
    if(!cameraAllowed()||!hasLiveCamera()){sleepCamera(true,'');return;}
    if(scanLock||savingDelivery||video.readyState<2||!video.videoWidth||!video.videoHeight||video.currentTime===lastFrame){scanTimer=setTimeout(tick,70);return;}
    lastFrame=video.currentTime;
    const size=video.videoWidth+'x'+video.videoHeight;
    if(size!==frameSize){reader.reset();hardReader.reset();frameSize=size;}
    const t=performance.now();
    try{
      // 3 lượt thường, 1 lượt TRY_HARDER khi chưa nhận ra mã: tránh ép CPU liên tục.
      const result=(misses>=3&&misses%4===3?hardReader:reader).decode(video);
      misses=0;unexpected=0;void onScan(result);
    }catch(e){
      misses++;
      if(!isDecodeMiss(e)&&++unexpected>=5){console.warn('[CAMERA] Lỗi giải mã:',e);sleepCamera(false,'');setInfo('err','Lỗi giải mã. Nhấn Bật camera để thử lại.');return;}
      if(isDecodeMiss(e))unexpected=0;
    }
    const elapsed=performance.now()-t;
    // Tự giãn nhịp trên máy yếu; không giải mã cùng một khung hình nhiều lần.
    scanTimer=setTimeout(tick,Math.max(65,Math.min(250,Math.round(elapsed*1.2))));
  };
  scanTimer=setTimeout(tick,0);
}
async function startReader(stream,generation){
  const track=stream.getVideoTracks()[0];if(!video||!track)throw Error('Không có luồng video.');
  video.muted=true;video.setAttribute('playsinline','');video.srcObject=stream;
  let timeout;
  try{await Promise.race([video.play(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Camera chưa phát hình.')),10000);})]);}finally{clearTimeout(timeout);}
  if(generation!==cameraGeneration)return;
  cameraControls(track);
  // Không chặn vòng quét trong khi camera điều chỉnh lấy nét.
  cameraControlQueue=tuneFocus(track);
  track.addEventListener('ended',()=>{if(generation===cameraGeneration){sleepCamera(false,'');setInfo('err','Camera đã ngắt. Nhấn Bật camera để mở lại.');}},{once:true});
  try{localStorage.setItem('cam_ok','1');}catch{}
  setInfo('','');if(cameraAllowed()){startNoScanTimer();runScanLoop(generation);}
}

/* ==== Âm báo phân biệt nhận mã và kết quả xử lý; không chờ âm thanh ==== */
// [tần số Hz, thời lượng ms, khoảng nghỉ sau ms]. Tự phát tại máy, không tải file mạng.
const SCAN_TONES=Object.freeze({
  received: [[1050,65,20]],
  shipping: [[850,60,35],[1250,90,0]],
  delivered: [[920,55,25],[1240,55,25],[1650,95,0]],
  packed: [[1550,100,45],[1550,100,0]],
  duplicate: [[480,65,35],[480,65,35],[480,65,0]],
  warning: [[620,100,40],[420,150,0]],
  error: [[270,280,0]]
});
let scanAudioContext=null,scanAudioNext=0,scanAudioUnlockBound=false;
let scanFallbackQueue=Promise.resolve();
const scanWavCache=new Map();
function getScanAudioContext(){
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)return null;
  if(!scanAudioContext||scanAudioContext.state==='closed'){
    try{scanAudioContext=new AC();scanAudioNext=0;}catch{return null;}
  }
  return scanAudioContext;
}
function unlockScanBeepOnce(){
  if(!scanAudioUnlockBound){
    scanAudioUnlockBound=true;
    // Bắt cả chạm trên iOS và thao tác chuột/bàn phím. Nếu hệ điều hành ngắt âm thanh,
    // thao tác tiếp theo lại mở khóa; không xóa listener khi resume chưa thành công.
    const unlock=()=>{
      const ctx=getScanAudioContext();
      if(ctx&&ctx.state!=='running')try{Promise.resolve(ctx.resume()).catch(()=>{});}catch{}
    };
    for(const type of ['pointerdown','touchend','click','keydown'])document.addEventListener(type,unlock,{capture:true,passive:true});
  }
  // Không cố phát tiếng thử khi tự mở camera; tránh một tiếng báo giả.
  const ctx=getScanAudioContext();
  if(ctx&&ctx.state!=='running'&&navigator.userActivation?.isActive){
    try{Promise.resolve(ctx.resume()).catch(()=>{});}catch{}
  }
}
function scheduleScanTone(ctx,pattern){
  let cursor=Math.max(ctx.currentTime+.008,scanAudioNext);
  for(const [hz,ms,gap] of pattern){
    const duration=ms/1000,end=cursor+duration;
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(hz,cursor);
    gain.gain.setValueAtTime(0,cursor);
    gain.gain.linearRampToValueAtTime(.30,cursor+.005);
    gain.gain.setValueAtTime(.30,end-.008);
    gain.gain.linearRampToValueAtTime(0,end);
    osc.connect(gain);gain.connect(ctx.destination);
    osc.onended=()=>{try{osc.disconnect();gain.disconnect();}catch{}};
    osc.start(cursor);osc.stop(end+.002);
    cursor=end+gap/1000;
  }
  scanAudioNext=cursor+.025;
}
// Fallback HTMLAudio với WAV sinh tại máy nếu Web Audio không khả dụng.
function scanToneWav(kind){
  if(scanWavCache.has(kind))return scanWavCache.get(kind);
  const pattern=SCAN_TONES[kind],rate=16000;
  const length=pattern.reduce((n,[,ms,gap])=>n+Math.round((ms+gap)*rate/1000),0);
  const bytes=new Uint8Array(44+length*2),d=new DataView(bytes.buffer);
  const str=(offset,value)=>{for(let i=0;i<value.length;i++)bytes[offset+i]=value.charCodeAt(i);};
  str(0,'RIFF');d.setUint32(4,36+length*2,true);str(8,'WAVE');str(12,'fmt ');
  d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,rate,true);
  d.setUint32(28,rate*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);str(36,'data');d.setUint32(40,length*2,true);
  let offset=0;
  for(const [hz,ms,gap] of pattern){
    const n=Math.round(ms*rate/1000),fade=Math.round(rate*.008);
    for(let i=0;i<n;i++){
      const env=Math.min(1,i/fade,(n-1-i)/fade);
      d.setInt16(44+(offset+i)*2,Math.round(10000*env*Math.sin(2*Math.PI*hz*i/rate)),true);
    }
    offset+=n+Math.round(gap*rate/1000);
  }
  let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
  const url='data:audio/wav;base64,'+btoa(binary);scanWavCache.set(kind,url);return url;
}
function fallbackScanTone(kind){
  if(!beep)return;
  scanFallbackQueue=scanFallbackQueue.catch(()=>{}).then(()=>new Promise(resolve=>{
    let timer;
    const done=()=>{clearTimeout(timer);beep.removeEventListener('ended',done);beep.removeEventListener('error',done);resolve();};
    try{
      beep.src=scanToneWav(kind);beep.muted=false;beep.volume=1;
      beep.addEventListener('ended',done,{once:true});beep.addEventListener('error',done,{once:true});
      timer=setTimeout(done,1500);Promise.resolve(beep.play()).catch(done);
    }catch{done();}
  }));
}
function playScanBeep(kind='received'){
  if(!Object.prototype.hasOwnProperty.call(SCAN_TONES,kind))kind='error';
  // Âm thanh luôn bật theo yêu cầu; lỗi loa/autoplay không được làm gián đoạn quét.
  try{
    unlockScanBeepOnce();
    const ctx=getScanAudioContext();
    if(!ctx){fallbackScanTone(kind);return;}
    if(ctx.state==='running'){scheduleScanTone(ctx,SCAN_TONES[kind]);return;}
    const requestedAt=Date.now();
    Promise.resolve(ctx.resume()).then(()=>{
      if(ctx.state==='running'&&Date.now()-requestedAt<1000)scheduleScanTone(ctx,SCAN_TONES[kind]);
    }).catch(()=>{if(Date.now()-requestedAt<1000)fallbackScanTone(kind);});
  }catch{try{fallbackScanTone(kind);}catch{}}
}

/* ===== Bật/tắt camera, tạm dừng khi mở form và khi chạy nền ===== */
async function activateCamera(auto=false){
  cameraWanted=true;
  if(!startBtn||cameraStarting||hasLiveCamera()||!cameraAllowed())return;
  cameraStarting=true;startBtn.disabled=true;
  const generation=++cameraGeneration;
  let stream=null;
  try{
    stream=await ensureCamera();
    if(generation!==cameraGeneration||!cameraAllowed()){stopTracks(stream);return;}
    currentStream=stream;await startReader(stream,generation);
  }catch(e){
    stopTracks(stream);
    if(generation===cameraGeneration){
      sleepCamera(false,'');
      setInfo('err',auto?'Chưa tự mở được camera. Nhấn Bật camera và cấp quyền nếu được hỏi.':'Không mở được camera: '+(e.message||'Không rõ'));
      if(!auto)showSlide('KHÔNG MỞ ĐƯỢC CAMERA','err');
    }
  }finally{
    cameraStarting=false;
    if(!hasLiveCamera()&&startBtn)startBtn.disabled=false;
    if(generation!==cameraGeneration&&cameraWanted&&cameraAllowed())void activateCamera(true);
  }
}
function pauseCameraFor(reason,deferForSheet=false){
  if(cameraBlocks.has(reason))return;
  cameraBlocks.add(reason);
  // Ngừng giải mã NGAY để không nhận thêm mã khi form đang mở.
  clearTimeout(scanTimer);clearTimeout(noScanTimer);scanTimer=noScanTimer=null;
  if(!deferForSheet){
    // Ẩn tab, chuyển trang, check-in... vẫn tắt camera ngay.
    clearTimeout(deferredCameraStop);deferredCameraStop=null;
    if(hasLiveCamera()||cameraStarting)sleepCamera(true,'');
    return;
  }
  // Form tự hẹn dừng camera sau khi animation đã bắt đầu.
}
function scheduleSheetCameraStop(){
  if(cameraBlocks.size&&deferredCameraStop===null&&(hasLiveCamera()||cameraStarting)){
    deferredCameraStop=setTimeout(()=>{
      deferredCameraStop=null;
      if(cameraBlocks.size&&(hasLiveCamera()||cameraStarting))sleepCamera(true,'');
    },SHEET_CAMERA_STOP_MS);
  }
}
function resumeCameraFor(reason){
  cameraBlocks.delete(reason);
  if(cameraBlocks.size)return;
  clearTimeout(deferredCameraStop);deferredCameraStop=null;
  if(cameraWanted&&cameraAllowed()){
    // Đóng form rất nhanh: tận dụng stream đang mở, không xin camera lần nữa.
    if(hasLiveCamera()){
      if(!cameraStarting){clearTimeout(scanTimer);startNoScanTimer();runScanLoop(cameraGeneration);}
    }else void activateCamera(true);
  }
}
startBtn?.addEventListener('click',()=>{unlockScanBeepOnce();void activateCamera();});
refreshBtn?.addEventListener('click',()=>{if(cameraStarting)return;sleepCamera(false,'');void activateCamera();});
function autoStartCamera(){window.deliveryAuthReady.then(u=>{if(!u||!cameraAllowed())return;unlockScanBeepOnce();void activateCamera(true);});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',autoStartCamera,{once:true});
else queueMicrotask(autoStartCamera);
let wasHidden=document.visibilityState==='hidden';
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){wasHidden=true;pauseCameraFor('hidden');return;}
  if(wasHidden){wasHidden=false;cameraBlocks.delete('hidden');if(cameraAllowed())autoStartCamera();}
});
window.addEventListener('pagehide',()=>pauseCameraFor('pagehide'));
window.addEventListener('pageshow',e=>{cameraBlocks.delete('pagehide');if(e.persisted)autoStartCamera();});

/* —— Chặn quét trùng 2 phút —— */
const SCAN_BLOCK_MS=120000,recentScans=new Map(),recentPacked=new Map();
const isBlocked=c=>{const t=recentScans.get(c);return t&&(Date.now()-t<SCAN_BLOCK_MS);}
const markScanned=c=>recentScans.set(c,Date.now());
const isRecentlyPacked=c=>{const t=recentPacked.get(c);return t&&(Date.now()-t<SCAN_BLOCK_MS);};
const markPacked=c=>{recentPacked.set(c,Date.now());markScanned(c);};
setInterval(()=>{const now=Date.now();for(const cache of [recentScans,recentPacked])for(const[k,v]of cache.entries())if(now-v>SCAN_BLOCK_MS)cache.delete(k);},30000);

function showAlreadyPacked(){
  playScanBeep('duplicate');
  const message='Đã đóng hàng rồi, kiểm tra lại';
  renderStatus(message);
  statusText?.classList.remove('info-ok');
  statusText?.classList.add('info-err');
  setInfo('err',message);
  showSlide(message,'err',5000);
  vibrate([60,40,60]);
}

/* ====================== CHECK-IN OVERLAY (full-screen, trượt từ TRÊN xuống) ====================== */
(function(){
  let ciWrap=null, ciPanel=null, ciFrame=null;

  function ensureCheckinOverlay(){
    if(ciWrap) return;
    ciWrap=document.createElement('div'); ciWrap.id='checkinOverlay';
    ciWrap.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.08);display:none;z-index:9999';
    ciWrap.innerHTML=`
      <div id="ciPanel" style="position:fixed;inset:0;background:#fff;transform:translateY(-100%);transition:transform .22s ease;display:flex;flex-direction:column">
        <div id="ciHeader" style="height:20px;flex:0 0 auto;padding:8px 0;border-bottom:1px solid #eee">
          <div style="width:44px;height:4px;background:#c9d2dc;border-radius:4px;margin:0 auto"></div>
        </div>
        <div style="padding:10px 12px;font-weight:700">Check-in giao thành công</div>
        <iframe id="ciFrame" src="" style="border:0;flex:1 1 auto;width:100%"></iframe>
      </div>`;
    document.body.appendChild(ciWrap);
    ciPanel=ciWrap.querySelector('#ciPanel');
    ciFrame=ciWrap.querySelector('#ciFrame');

    ciWrap.addEventListener('click',e=>{ if(e.target===ciWrap) closeCheckin(); });
    ciWrap.querySelector('#ciHeader').addEventListener('click',closeCheckin);

    let y0=0,y=0,drag=false;
    ciPanel.addEventListener('touchstart',e=>{drag=true;y0=e.touches[0].clientY;ciPanel.style.transition='none';});
    ciPanel.addEventListener('touchmove',e=>{if(!drag)return;y=e.touches[0].clientY;const dy=Math.max(0,y-y0);ciPanel.style.transform=`translateY(${dy}px)`;});
    ciPanel.addEventListener('touchend',()=>{ciPanel.style.transition='transform .22s ease';const dy=Math.max(0,y-y0);if(dy>100)closeCheckin();else ciPanel.style.transform='translateY(0)';drag=false;y0=y=0;});
  }

  function buildCheckinURL(ma_kh, ma_hd){
    const q = new URLSearchParams();
    if (ma_kh) q.set('ma_kh', String(ma_kh).trim());
    if (ma_hd) q.set('ma_hd', String(ma_hd).trim());
    return 'checkin.html?' + q.toString();
  }

  function openCheckinByMaKh(ma_kh, ma_hd){
    ensureCheckinOverlay();
    pauseCameraFor('checkinOverlay');clearTimeout(ciWrap._closeTimer);
    ciFrame.removeAttribute('src');
    ciFrame.src = buildCheckinURL(ma_kh, ma_hd);
    document.documentElement.style.overflow='hidden';
    document.body.style.overflow='hidden';
    ciWrap.style.display='block';
    requestAnimationFrame(()=>{ciPanel.style.transform='translateY(0)';});
  }

  function closeCheckin(){
    if(!ciWrap||!ciPanel) return;
    ciPanel.style.transform='translateY(-100%)';
    clearTimeout(ciWrap._closeTimer);ciWrap._closeTimer=setTimeout(()=>{ciWrap.style.display='none';ciFrame.src='about:blank';resumeCameraFor('checkinOverlay');},220);
    document.documentElement.style.overflow=''; document.body.style.overflow='';
  }

  async function openCheckinByMaHd(ma_hd){
    try{
      const ma_kh=await getMaKhByMaHd(ma_hd);
      if(!ma_kh){ setInfo('warn','Không tìm thấy mã khách để mở check-in');showSlide('KHÔNG TÌM THẤY MÃ KHÁCH','warn'); return; }
      openCheckinByMaKh(ma_kh, ma_hd);
    }catch(e){ setInfo('err','Lỗi mở check-in');showSlide('LỖI MỞ CHECK-IN','err'); }
  }

  window.__openCheckinByMaKh=openCheckinByMaKh;
  window.__openCheckinByMaHd=openCheckinByMaHd;
})();

/* ===== Mode & Status ===== */
let MODE='hang';
const modeVD=$('#modeVD'),modeHang=$('#modeHang'),rowVD=$('#rowVD'),rowDon=$('#rowDon'),lblVD=$('#lblVD'),lblHang=$('#lblHang');
const mavd=$('#mavd'),madon=$('#madon'),statusText=$('#statusText');
function applyMode(){const previous=MODE;MODE=modeVD?.checked?'vd':'hang';if(previous!==MODE)resetCustomerWarning('',MODE,true);rowVD&&(rowVD.style.display=MODE==='vd'?'grid':'none');rowDon&&(rowDon.style.display=MODE==='vd'?'none':'grid');lblHang?.classList.toggle('active',MODE==='hang');lblVD?.classList.toggle('active',MODE==='vd');}
modeHang&&(modeHang.checked=true);modeVD&&(modeVD.checked=false);modeVD?.addEventListener('change',applyMode);modeHang?.addEventListener('change',applyMode);applyMode();
function renderStatus(t){setInfo(t==='Giao thành công'||t==='Đã đóng hàng'?'ok':'',t||'Trạng thái giao hàng');}

/* ===== Danh mục trạng thái và lưu lịch sử trực tiếp ===== */
let statusCatalog = new Map();
let catalogPromise = null;
async function loadStatusCatalog(){
  if (!catalogPromise) catalogPromise = sbSelect('giao_hang_trang_thai', {order:'id_trang_thai.asc'}, 'id_trang_thai,trang_thai')
    .then(rows => {statusCatalog = new Map(rows.map(r=>[safeTrim(r.id_trang_thai),safeTrim(r.trang_thai)])); return statusCatalog;})
    .catch(e=>{catalogPromise=null;throw e;});
  return catalogPromise;
}
function statusName(id){const k=safeTrim(id);return statusCatalog.get(k)||(k?'Mã '+k:'Chưa có trạng thái');}
function nextStatusNew(cur){
  if(cur==='17') return '18';
  if(cur==='18'||cur==='19'||cur==='20') return null;
  if(cur==='16') return '17';
  return null;
}
function currentEmployee(){
  let u;try{u=JSON.parse(localStorage.getItem('nv')||'null');}catch{}
  const nv=safeTrim(u?.ma_nv);
  if(!nv) throw new Error('Chưa đăng nhập nhân viên. Vui lòng đăng nhập lại.');
  return nv;
}
function nowVN_ISO(){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}
// RLS chỉ cho INSERT, không gọi .select() sau insert.
async function insertHistory(ma, next, nv, timestamp){
  const {error}=await supa.from('giao_hang').insert({ma_hd:ma,id_trang_thai:next,id_nhan_vien:nv,ngay_trang_thai:timestamp});
  if(error) throw error;
}
const pendingHistory=new Map();
function pendingKey(ma){return 'giao_hang_pending_v1:'+ma;}
function rememberPending(ma, row){pendingHistory.set(ma,row);try{localStorage.setItem(pendingKey(ma),JSON.stringify(row));}catch{}}
function getPending(ma){if(pendingHistory.has(ma))return pendingHistory.get(ma);try{return JSON.parse(localStorage.getItem(pendingKey(ma))||'null');}catch{return null;}}
function clearPending(ma){pendingHistory.delete(ma);try{localStorage.removeItem(pendingKey(ma));}catch{}}
async function loadOrder(ma){
  const rows=await sbSelect(TABLE_DON,{[KEY_DON_HD]:`eq.${ma}`,limit:2},'id,id_trang_thai,ma_kh,ma_vd');
  if(rows.length!==1) throw new Error(rows.length?'Mã hóa đơn bị trùng':'Không tìm thấy hóa đơn');
  return rows[0];
}
async function saveHistoryPending(ma, row, nv){
  const pending=getPending(ma);if(!pending)return false;
  const rows=await sbSelect('giao_hang',{ma_hd:`eq.${ma}`},'id_trang_thai');
  const current=safeTrim(row.id_trang_thai);
  if(rows.some(h=>safeTrim(h.id_trang_thai)===current)){
    clearPending(ma);return true;
  }
  throw new Error('Chưa có lịch sử giao_hang tương ứng trạng thái hiện tại của hóa đơn '+ma+'.');
}
function captureDeliveryPhoto(){
  try{
    if(!video || video.readyState<2 || !video.videoWidth || !video.videoHeight || !video.srcObject?.getVideoTracks().some(t=>t.readyState==='live'))return null;
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
    canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx)return null;
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    return canvas;
  }catch(error){console.warn('Delivery photo capture:',error);return null;}
}
async function encodeDeliveryPhoto(canvas){
  if(!canvas)return null;
  try{
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.85));
    if(!blob)return canvas.toDataURL('image/jpeg',0.85).split(',')[1]||null;
    return await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result).split(',')[1]||null);
      reader.onerror=reject;
      reader.readAsDataURL(blob);
    });
  }catch(error){console.warn('Delivery photo encode:',error);return null;}
}
function notifyDeliveryWebhook(ma,next,nv,timestamp,photoCanvas){
  if(String(next)!=='18')return;
  void Promise.resolve().then(async()=>{
    const payload={action:'giaohang',ma_hd:ma,id_trang_thai:next,id_nhan_vien:nv,ten_nv:window.APP_LOGIN_USER?.ten_nv??null,ngay_trang_thai:timestamp,ma_kh:null,ten_kh:null,dia_chi:null,dien_thoai:null,lat:null,lng:null,image_b64:null};
    const photoPromise=encodeDeliveryPhoto(photoCanvas);
    try{
      const rows=await sbSelect(TABLE_DON,{ma_hd:'eq.'+ma,limit:1},'ma_kh,ten_kh,dia_chi,dien_thoai');
      const row=rows[0]||{};
      for(const key of ['ma_kh','ten_kh','dia_chi','dien_thoai'])payload[key]=row[key]??null;
      if(payload.ma_kh){
        await Promise.allSettled([
          (async()=>{if(!payload.dia_chi||!payload.dien_thoai){const c=await sbSelect('kv_khachhang',{ma_kh:'eq.'+payload.ma_kh,limit:1},'dia_chi,dien_thoai');payload.dia_chi=payload.dia_chi||c[0]?.dia_chi||null;payload.dien_thoai=payload.dien_thoai||c[0]?.dien_thoai||null;}})(),
          (async()=>{const points=await sbSelect(MAP_CHECKIN_VIEW,{ma_kh:'eq.'+payload.ma_kh,con_hoat_dong:'eq.true',lat:'not.is.null',lng:'not.is.null',order:'lat.asc,lng.asc'},'lat,lng');const p=points.find(mapRowValid);if(p){payload.lat=orderCoord(p.lat);payload.lng=orderCoord(p.lng);}})()
        ]);
      }
    }catch(error){console.warn('Webhook customer lookup:',error);}
    payload.image_b64=await photoPromise;
    const response=await fetch('https://n8n.clawbot.io.vn/webhook/hoadon',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!response.ok)console.warn('Webhook giao hàng HTTP',response.status);
  }).catch(error=>console.warn('Webhook giao hàng:',error));
}
async function updateAndLog(ma,row,next,nv,extra={}){
  if(!statusCatalog.has(next))throw new Error('Thiếu mã trạng thái '+next+' trong danh mục');
  const cur=row.id_trang_thai;
  const filter={id:`eq.${row.id}`,id_trang_thai:cur===null?'is.null':`eq.${cur}`};
  const timestamp=nowVN_ISO();
  const photoCanvas=String(next)==='18'?captureDeliveryPhoto():null;
  const changed=await sbPatch(TABLE_DON,filter,{...extra,id_trang_thai:next});
  if(changed.length!==1)throw new Error('Đơn đã thay đổi trên thiết bị khác hoặc không có quyền cập nhật.');
  rememberPending(ma,{next,nv,timestamp});
  try{await insertHistory(ma,next,nv,timestamp);clearPending(ma);notifyDeliveryWebhook(ma,next,nv,timestamp,photoCanvas);}
  catch(e){throw new Error('Đã cập nhật mã '+next+' nhưng chưa xác nhận lưu lịch sử giao_hang: '+(e.message||e));}
}
let savingDelivery=false;
async function doSaveByMode(codeScanned){
  if(savingDelivery)return;
  const mode=MODE;
  const code=safeTrim(codeScanned||(mode==='hang'?madon?.value:mavd?.value));
  if(!code){playScanBeep('error');setInfo('err','Thiếu mã');showSlide('THIẾU MÃ','err');return;}
  resetCustomerWarning(code,mode);
  if(mode==='vd' && isRecentlyPacked(code)){showAlreadyPacked();return;}
  if(mode!=='vd' && isBlocked(code)){playScanBeep('duplicate');setInfo('warn','Mã này vừa quét rồi — chờ 2 phút.');showSlide('MÃ VỪA QUÉT — CHỜ 2 PHÚT','warn');vibrate([60,40,60]);return;}
  resetCustomerWarning(code,mode,true);
  const warningSeq=customerWarningSeq;
  let scannedCustomer='',savedAt=0;
  savingDelivery=true;const save=$('#saveBtn');if(save)save.disabled=true;
  try{
    await supabaseReady;
    const nv=currentEmployee();
    // Kiểm tra nhân viên và đọc mã đơn/vận đơn song song; giữ nguyên kiểm tra quyền.
    const [,employeeResult,firstRows]=await Promise.all([
      loadStatusCatalog(),
      supa.from('kv_nhan_vien').select('ma_nv,id_nv').eq('ma_nv',nv).eq('hoat_dong',true).limit(2),
      mode==='hang'?loadOrder(code):sbSelect(PACK_HISTORY_VIEW,{ma_vd:`eq.${code}`,limit:1},'ma_hd')
    ]);
    const {data:employee,error:employeeError}=employeeResult;
    if(employeeError||employee?.length!==1)throw new Error('Nhân viên không hợp lệ, bị trùng hoặc không hoạt động.');
    const idNv=safeTrim(employee[0].id_nv);
    if(!idNv)throw new Error('Nhân viên chưa có id_nv. Vui lòng kiểm tra danh mục nhân viên.');
    if(mode==='hang'){
      const row=firstRows;
      // Chỉ kiểm tra lưu ý số đơn nếu hóa đơn vừa quét không COD.
      scannedCustomer=isNonCodOrder(row)?safeTrim(row.ma_kh):'';
      // Lịch sử giao_hang là căn cứ nghiệp vụ; don_hang chỉ dùng khóa cập nhật đồng thời.
      const history=await sbSelect('giao_hang',{ma_hd:`eq.${code}`,order:'ngay_trang_thai.desc'},'id_trang_thai,id_nhan_vien,ngay_trang_thai');
      const ids=new Set(history.map(h=>safeTrim(h.id_trang_thai)));
      const raw=safeTrim(row.id_trang_thai);
      const terminal=new Set(['19','20','5','6']);
      const latest=safeTrim(history[0]?.id_trang_thai);
      const cur=terminal.has(raw)?raw:terminal.has(latest)?latest:
        (ids.has('18')||ids.has('3'))?'18':
        ids.has('17')?'17':ids.has('16')?'16':'';
      const pending=getPending(code);
      if(pending){
        if(ids.has(safeTrim(pending.next)))clearPending(code);
        else if(cur!=='18'&&!terminal.has(cur))throw new Error('Chưa có lịch sử giao_hang của lần cập nhật trước.');
      }
      const next=nextStatusNew(cur);
      if(!next){
        renderStatus(statusName(cur));
        let message;
        if(cur==='18') message=`Hóa đơn số ${code} đã giao hàng rồi`;
        else if(terminal.has(cur)) message=`Hóa đơn số ${code} ${statusName(cur).toLowerCase()} — không thể giao hàng`;
        else if(cur==='21') message=`Hóa đơn số ${code} đã đóng hàng nhưng không ở trạng thái 16 (Đã kiểm đơn) — không thể đi giao`;
        else message=`Hóa đơn số ${code} chưa kiểm đơn`;
        setInfo(cur==='18'?'ok':'err',message);
        showSlide(message,cur==='18'?'ok':'warn',5000);
        playScanBeep(cur==='18'?'duplicate':'warning');
        if(cur!=='18')vibrate([60,40,60]);
        markScanned(code);
        return;
      }
      if(currentEmployee()!==nv)throw new Error('Tài khoản đã thay đổi.');
      let differentEmployee=false;
      if(next==='18'){
        const assigned=safeTrim(history.find(h=>safeTrim(h.id_trang_thai)==='17')?.id_nhan_vien);
        differentEmployee=!!assigned&&assigned!==idNv;
      }
      if(currentEmployee()!==nv)throw new Error('Tài khoản đã thay đổi.');
      await updateAndLog(code,row,next,idNv);
      const name=statusName(next);renderStatus(name);setInfo('ok','✔ '+name);showSlide('LƯU THÀNH CÔNG — '+name.toUpperCase(),'ok');savedAt=Date.now();playScanBeep(next==='18'?'delivered':'shipping');vibrate([80,60,80]);markScanned(code);
      if(differentEmployee){
        const warning='Đã giao hàng thành công — lưu ý: khác nhân viên nhận giao hàng.';
        setInfo('warn',warning);showSlide(warning,'warn',5500);
      }
      if(next==='18'){if(safeTrim(row.ma_kh))window.__openCheckinByMaKh?.(row.ma_kh,code);else window.__openCheckinByMaHd?.(code);}
    }else{
      // Tra cứu mã vận đơn trước tiên trong view lịch sử đã tạo.
      // Một hóa đơn có thể có nhiều dòng lịch sử, không coi đó là mã vận đơn trùng.
      const vdRows=firstRows;
      if(!vdRows.length)throw new Error('Không tìm thấy mã vận đơn '+code+' trong lịch sử giao hàng. Kiểm tra ma_vd và lịch sử kiểm đơn.');
      const ma=safeTrim(vdRows[0].ma_hd);
      if(!ma)throw new Error('Vận đơn chưa có mã hóa đơn');
      // Các kiểm tra độc lập chạy song song. Vẫn kiểm tra trùng mã và lịch sử trước khi ghi.
      const [otherRows,orderRows,packedRows,checkedResult]=await Promise.all([
        sbSelect(PACK_HISTORY_VIEW,{ma_vd:`eq.${code}`,ma_hd:`neq.${ma}`,limit:1},'ma_hd'),
        sbSelect(TABLE_DON,{ma_hd:`eq.${ma}`,limit:2},'id,ma_hd,ma_vd,id_trang_thai,ma_kh'),
        sbSelect(PACK_HISTORY_VIEW,{ma_hd:`eq.${ma}`,id_trang_thai:'eq.21',limit:1},'ma_hd'),
        sbSelect(PACK_HISTORY_VIEW,{ma_vd:`eq.${code}`,ma_hd:`eq.${ma}`,id_trang_thai:'eq.16',limit:1},'ma_hd').then(rows=>({rows}),error=>({error}))
      ]);
      if(otherRows.length)throw new Error('Mã vận đơn trùng ở nhiều hóa đơn. Vui lòng kiểm tra dữ liệu.');
      if(orderRows.length!==1)throw new Error(orderRows.length?'Mã hóa đơn bị trùng':'Không tìm thấy hóa đơn trong don_hang');
      const row=orderRows[0];
      if(safeTrim(row.ma_vd)!==code)throw new Error('Mã vận đơn của hóa đơn đã thay đổi. Vui lòng quét lại.');
      // Quét mã vận đơn (COD): giữ nguyên lưu và lịch sử, không hiện lưu ý số đơn.
      const cur=safeTrim(row.id_trang_thai);
      // Đã đóng hàng nếu trạng thái hiện tại là 21 HOẶC đã có lịch sử 21.
      // Cảnh báo đỏ và dừng trước khi ghi lại trạng thái, thời gian hoặc lịch sử.
      if(cur==='21' || packedRows.length){
        const pending=getPending(ma);
        if(packedRows.length && pending?.next==='21')clearPending(ma);
        markPacked(code);
        showAlreadyPacked();
        return;
      }
      // Đơn chưa đóng vẫn phải có lịch sử kiểm đơn ID 16.
      if(checkedResult.error)throw checkedResult.error;
      const checkedRows=checkedResult.rows;
      if(!checkedRows.length)throw new Error('Hóa đơn '+ma+' chưa kiểm đơn – Không được cập nhật (không có lịch sử ID 16)');
      // Không tự bỏ qua lịch sử chưa xác nhận của một thao tác khác.
      const pending=getPending(ma);
      if(pending && (pending.next!=='21'||pending.nv!==idNv||cur!=='21'))
        await saveHistoryPending(ma,row,idNv);
      // Chỉ cần có lịch sử ID 16. Không giới hạn giá trị trạng thái hiện tại.
      if(!statusCatalog.has('21'))throw new Error('Thiếu mã trạng thái 21 trong danh mục');
      // Đối chiếu trạng thái vừa đọc chỉ để chống cập nhật đồng thời, kể cả NULL.
      // Đơn đã ở ID 21 hoặc có lịch sử 21 đã được chặn ở trên.
      // Dùng cùng thời điểm quét theo giờ Việt Nam cho cả hai bảng.
      const timestamp=nowVN_ISO();
      const [datePart,timePart]=timestamp.split('T');
      const [year,month,day]=datePart.split('-');
      const ngayCheckDon=`${day}-${month}-${year} ${timePart.slice(0,5)}`;
      if(currentEmployee()!==nv)throw new Error('Tài khoản đã thay đổi.');
      const changed=await sbPatch(TABLE_DON,{id:`eq.${row.id}`,ma_hd:`eq.${ma}`,ma_vd:`eq.${code}`,id_trang_thai:row.id_trang_thai===null?'is.null':`eq.${row.id_trang_thai}`},{id_trang_thai:'21',ngay_check_don:ngayCheckDon});
      if(changed.length!==1)throw new Error('Đơn đã thay đổi hoặc không có quyền cập nhật');
      if(!packedRows.length){
        rememberPending(ma,{next:'21',nv:idNv,timestamp});
        try{await insertHistory(ma,'21',idNv,timestamp);}
        catch(e){
          // Khóa chính ma_hd + id_trang_thai tránh ghi trùng khi quét lại.
          if(e?.code!=='23505')throw new Error('Đã cập nhật ID 21 nhưng chưa lưu lịch sử giao_hang: '+(e.message||e));
        }
        const verified=await sbSelect(PACK_HISTORY_VIEW,{ma_hd:`eq.${ma}`,id_trang_thai:'eq.21',limit:1},'ma_hd');
        if(!verified.length)throw new Error('Đã cập nhật ID 21 nhưng chưa đọc được lịch sử đóng hàng');
        clearPending(ma);
      }
      renderStatus(statusName('21'));setInfo('ok','✔ '+statusName('21'));showSlide('LƯU THÀNH CÔNG — ĐÃ ĐÓNG HÀNG','ok');savedAt=Date.now();playScanBeep('packed');vibrate([80,60,80]);markPacked(code);
    }
  }catch(e){playScanBeep('error');setInfo('err','Lỗi cập nhật: '+(e.message||e));showSlide(e.message||String(e),'err',5500);vibrate([60,40,60]);}
  finally{
    savingDelivery=false;if(save)save.disabled=false;
    if(savedAt&&mode==='hang')queuePendingCountRefresh();
    if(scannedCustomer)void showCustomerPendingAfterScan(scannedCustomer,savedAt,warningSeq);
  }
}

/* ===== onScan: không chờ âm thanh, giữ khóa ghi đơn ===== */
let lastDuplicateNotice='',lastDuplicateAt=0;
async function onScan(res){
  if(!res||!cameraAllowed()||savingDelivery)return;
  const code=safeTrim(res.getText?.()??res.text);if(!code||code===last||scanLock)return;
  const packed=MODE==='vd'&&isRecentlyPacked(code),blocked=MODE!=='vd'&&isBlocked(code);
  if(packed||blocked){
    resetCustomerWarning(code,MODE);
    const key=MODE+':'+code;
    if(lastDuplicateNotice===key&&Date.now()-lastDuplicateAt<2000)return;
    lastDuplicateNotice=key;lastDuplicateAt=Date.now();
    startNoScanTimer();playScanBeep('received');
    if(packed)showAlreadyPacked();else{playScanBeep('duplicate');setInfo('warn','Mã này vừa quét rồi — chờ 2 phút.');showSlide('MÃ VỪA QUÉT — CHỜ 2 PHÚT','warn');vibrate([40,40,40]);}
    return;
  }
  startNoScanTimer();last=code;scanLock=true;
  playScanBeep('received');
  if(MODE==='vd')mavd&&(mavd.value=code);else madon&&(madon.value=code);
  setInfo('','Đã quét: '+code+' → đang lưu...');showSlide('ĐANG LƯU MÃ: '+code,'info',1600);
  try{await doSaveByMode(code);}catch(e){playScanBeep('error');setInfo('err','Lỗi lưu: '+(e.message||e));showSlide('LỖI LƯU','err');}
  finally{setTimeout(()=>{scanLock=false;last='';},200);}
}
$('#saveBtn')?.addEventListener('click',()=>doSaveByMode());
for(const field of [madon,mavd]){
  field?.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing)return;
    event.preventDefault();
    if(event.repeat||savingDelivery||scanLock)return;
    void doSaveByMode();
  });
}

/* ===== Bottom sheets (Đơn hàng, Chi tiết) ===== */
const tabOrders=$('#tabOrders'), tabMap=$('#tabMap'), pendingOrdersBadge=$('#pendingOrdersBadge');
const ordersWrap=$('#ordersWrap'),ordersSheet=$('#ordersSheet'),ordersList=$('#ordersList'),ordersEmpty=$('#ordersEmpty'),statusFilter=$('#statusFilter');
const detailWrap=$('#detailWrap'),detailSheet=$('#detailSheet'),detailTitle=$('#detailTitle'),ctBody=$('#ctBody');
const backOrders=$('#backOrders');

function openSheet(wrap,sheet){
  if(!wrap||!sheet)return;
  clearTimeout(wrap._closeTimer);
  const token=(wrap._sheetToken||0)+1;wrap._sheetToken=token;wrap._sheetOpen=true;
  // Chỉ khóa vòng quét tại đây; teardown camera sau khi form đã trượt lên.
  pauseCameraFor(wrap.id,true);
  wrap.style.display='block';
  sheet.style.transition='';sheet.style.transform='';
  sheet.classList.remove('active');
  // Hai khung hình đảm bảo trạng thái ban đầu được vẽ trước animation.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(wrap._sheetOpen&&wrap._sheetToken===token){sheet.classList.add('active');scheduleSheetCameraStop();}
  }));
}
function closeSheet(wrap,sheet){
  if(!wrap||!sheet)return;
  wrap._sheetOpen=false;wrap._sheetToken=(wrap._sheetToken||0)+1;
  if(wrap===ordersWrap){const pendingDialog=document.getElementById('deliveryPendingDialog');if(pendingDialog?.open)pendingDialog.close();ordersOpenSeq++;ordersOpening=false;closeScannerPicker();cancelOrdersLoad();}
  if(wrap===detailWrap){detailRequestSeq++;detailAbort?.abort();}
  sheet.style.transition='';sheet.style.transform='';sheet.classList.remove('active');
  clearTimeout(wrap._closeTimer);
  wrap._closeTimer=setTimeout(()=>{if(!wrap._sheetOpen){wrap.style.display='none';resumeCameraFor(wrap.id);}},260);
}
function attachSwipe(wrap,sheet){
  if(!wrap||!sheet)return;
  let y0=0,y=0,drag=false;
  sheet.addEventListener('touchstart',e=>{if(wrap===ordersWrap&&e.target.closest('#ordersScannerPicker, #ordersRefreshButton, .order-pending-count')){drag=false;return;}drag=true;y0=e.touches[0].clientY;sheet.style.transition='none';});
  sheet.addEventListener('touchmove',e=>{if(!drag)return;y=e.touches[0].clientY;const dy=Math.max(0,y-y0);sheet.style.transform=`translateY(${dy}px)`;});
  sheet.addEventListener('touchend',()=>{if(!drag)return;sheet.style.transition='transform .2s ease';const dy=Math.max(0,y-y0);if(dy>100)closeSheet(wrap,sheet);else sheet.style.transform='translateY(0)';drag=false;y0=y=0;});
  wrap.addEventListener('click',e=>{if(e.target===wrap)closeSheet(wrap,sheet);});
}
attachSwipe(ordersWrap,ordersSheet);attachSwipe(detailWrap,detailSheet);

/* ====== MAP SHEET (iframe map_tuyen.html) ====== */
(function(){
  let mapWrap=null,mapSheet=null,mapFrame=null,tempQuery=null,pendingMapKey=null,mapOpening=false;
  function ensureMapSheet(){
    if(mapWrap) return;
    mapWrap=document.createElement('div'); mapWrap.id='mapWrap';
    mapWrap.style.cssText='position:fixed;inset:0;display:none;background:rgba(0,0,0,.08);z-index:9998';
    mapWrap.innerHTML=`
      <div id="__mapSheet" style="position:fixed;left:0;right:0;bottom:0;margin:0 auto;width:calc(100vw - 24px);max-width:900px;background:#fff;border-radius:16px 16px 0 0;box-shadow:0 -8px 24px rgba(0,0,0,.18);transition:transform .22s ease;transform:translateY(100%);overflow:hidden">
        <div id="__mapHeader" style="padding:10px 12px;border-bottom:1px solid #eee">
          <div style="width:44px;height:4px;background:#c9d2dc;border-radius:4px;margin:0 auto"></div>
        </div>
        <div style="padding:8px 12px 6px;font-weight:700">Bản đồ tuyến</div>
        <iframe id="__mapFrame" src="" style="display:block;border:0;width:100%;height:calc(100vh - 160px)"></iframe>
      </div>`;
    document.body.appendChild(mapWrap);
    mapSheet=mapWrap.querySelector('#__mapSheet');
    mapFrame=mapWrap.querySelector('#__mapFrame');
    mapWrap.addEventListener('click',e=>{if(e.target===mapWrap)closeMapSheet();});
    mapWrap.querySelector('#__mapHeader').addEventListener('click',closeMapSheet);
    let y0=0,y=0,drag=false;
    mapSheet.addEventListener('touchstart',e=>{drag=true;y0=e.touches[0].clientY;mapSheet.style.transition='none';});
    mapSheet.addEventListener('touchmove',e=>{if(!drag)return;y=e.touches[0].clientY;const dy=Math.max(0,y-y0);mapSheet.style.transform=`translateY(${dy}px)`;});
    mapSheet.addEventListener('touchend',()=>{mapSheet.style.transition='transform .22s ease';const dy=Math.max(0,y-y0);if(dy>100)closeMapSheet();else mapSheet.style.transform='translateY(0)';drag=false;y0=y=0;});
  }
  function injectNoLogoCSS(){
    try{
      const d=mapFrame.contentDocument||mapFrame.contentWindow.document;
      const css = `
        .leaflet-control-attribution, .leaflet-control-container, [class*="attribution"], [aria-label*="Attribution"] { display:none !important; }
        img[alt*="OpenStreetMap"], img[alt*="Carto"], a[href*="openstreetmap"]{ display:none !important; }`;
      const st=d.createElement('style'); st.textContent=css; d.head.appendChild(st);
    }catch{}
  }
  function clearPendingMapKey(){
    if(pendingMapKey){try{sessionStorage.removeItem(pendingMapKey);}catch{}pendingMapKey=null;}
  }
  function openMapSheet(queryText,pendingIds=null){
    ensureMapSheet();
    const ids=pendingIds||safeTrim(queryText).replace(/^ma:\s*/i,'').split(/\s+/).filter(Boolean);
    // Never open an unfiltered map from the delivery list.
    if(!ids.length){showSlide('KHÔNG CÓ KHÁCH HÀNG CHƯA GIAO','info');return;}
    const mapParams=new URLSearchParams(pendingIds?{}:{no_logo:'1'});
    clearPendingMapKey();
    if(pendingIds){
      // A short reference avoids URL-length limits for large delivery routes.
      const key='nc_delivery_pending_map_'+Date.now()+'_'+Math.random().toString(36).slice(2);
      try{
        sessionStorage.setItem(key,JSON.stringify(ids));pendingMapKey=key;
        mapParams.set('pending_key',key);
      }catch(error){
        mapParams.set('ids',ids.join(','));
        if(mapParams.toString().length>4000)throw new Error('Không lưu được bộ lọc bản đồ. Vui lòng thử lại.');
      }
    }else mapParams.set('ids',ids.join(','));
    pauseCameraFor('mapWrap');clearTimeout(mapWrap._closeTimer);
    tempQuery=pendingIds?null:(queryText||null);
    mapFrame.onload=()=>{
      if(!pendingIds)injectNoLogoCSS();
      const qText=tempQuery??'';
      if(qText)pushQueryAndReloadMap(qText);
      tempQuery=null;
    };
    mapFrame.src='map_tuyen.html?'+mapParams.toString();
    mapWrap.style.display='block'; requestAnimationFrame(()=>{mapSheet.style.transform='translateY(0)';});
    document.documentElement.style.overflow='hidden'; document.body.style.overflow='hidden';
  }
  function closeMapSheet(){
    mapSheet.style.transform='translateY(100%)';
    clearTimeout(mapWrap._closeTimer);mapWrap._closeTimer=setTimeout(()=>{mapWrap.style.display='none';clearPendingMapKey();mapFrame.removeAttribute('src');resumeCameraFor('mapWrap');},220);
    document.documentElement.style.overflow=''; document.body.style.overflow='';
  }
  function pushQueryAndReloadMap(queryText){
    if(!mapFrame||!mapFrame.contentWindow) return;
    const tryFill=()=>{
      const w=mapFrame.contentWindow,d=w.document;
      try{ if(typeof w.setQuery==='function'&&typeof w.reloadMap==='function'){w.setQuery(queryText);w.reloadMap();return true;} }catch{}
      try{
        const input=d.querySelector('#q,#search,#query,input[name="q"],input[type="search"]');
        if(!input) return false;
        input.value=queryText; ['input','change','keyup'].forEach(t=>input.dispatchEvent(new Event(t,{bubbles:true})));
        let reloadBtn=d.querySelector('#btnReload,[data-reload]')||Array.from(d.querySelectorAll('button,a')).find(el=>safeTrim(el.textContent).toLowerCase().includes('tải lại'));
        if(reloadBtn){reloadBtn.click();return true;}
        const form=input.form||input.closest('form'); if(form){form.requestSubmit?form.requestSubmit():form.submit();return true;}
        input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
        input.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',bubbles:true}));
        return true;
      }catch{}
      try{w.postMessage({type:'MAP_SET_AND_RELOAD',query:queryText},'*');return true;}catch{}
      return false;
    };
    let tries=0;const t=setInterval(()=>{tries++;if(tryFill()||tries>25)clearInterval(t);},100);
  }
  function getVisibleCustomerIds(){
    if(!ordersList) return [];
    return [...ordersList.querySelectorAll('.order')]
      .filter(el=>getComputedStyle(el).display!=='none' && el.dataset.hasLocation==='1')
      .map(el=>safeTrim(el.dataset.kh))
      .filter(Boolean)
      .filter((v,i,a)=>a.indexOf(v)===i);
  }
  async function openPendingMap(fromList){
    if(mapOpening)return;
    if(ordersOpening){showSlide('ĐANG TẢI DANH SÁCH ĐƠN HÀNG','info');return;}
    mapOpening=true;
    const button=fromList?$('#ordersMapLink'):tabMap;
    button?.setAttribute('aria-busy','true');
    try{
      const user=await window.deliveryAuthReady;if(!user)return;
      const scope=await prepareOrdersScanner();
      const scanner=fromList?safeTrim(ordersScannerFilter.value):'';
      const ids=new Set();
      // Filter before pagination; include every pending customer, even beyond page one.
      for(let offset=0;;){
        const params=buildOrdersParams(scope,PENDING_DELIVERY_STATUS,offset,500,scanner,'');
        params.order='id.asc';
        const {rows,total}=await sbSelectWithCount(ORDERS_READ_VIEW,params,'ma_kh');
        if(currentEmployee()!==scope.maNv)throw new Error('Tài khoản đã thay đổi.');
        if(offset===0&&!scanner&&Number.isSafeInteger(total))setPendingOrderBadge(total);
        for(const row of rows||[]){const kh=safeTrim(row.ma_kh);if(kh)ids.add(kh);}
        offset+=(rows||[]).length;
        if(!rows?.length || (Number.isSafeInteger(total)?offset>=total:rows.length<500))break;
      }
      if(!ids.size){showSlide('KHÔNG CÓ KHÁCH HÀNG CHƯA GIAO','info');return;}
      openMapSheet('',[...ids]);
    }catch(err){showSlide('LỖI TẢI BẢN ĐỒ: '+(err.message||err),'err');}
    finally{mapOpening=false;button?.removeAttribute('aria-busy');}
  }
  $('#tabMap')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();void openPendingMap(false);});
  $('#ordersMapLink')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();void openPendingMap(true);});
  window.__openMapForOneCustomer = (ma_kh) => {
    const kh=safeTrim(ma_kh);
    if(!kh || !getVisibleCustomerIds().includes(kh)) return;
    openMapSheet('ma: '+kh);
  };
})();

/* ===== Phân trang danh sách đơn ===== */
let CURRENT_PAGE=1, PAGE_SIZE=50, TOTAL_ITEMS=null, TOTAL_PAGES=1;
const PAGING = {wrap:null, prev:null, next:null, info:null, sizeSel:null};
function ensurePaginationUI(){
  if(PAGING.wrap) return;
  PAGING.wrap=document.createElement('div');
  PAGING.wrap.id='ordersPaging';
  PAGING.wrap.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 6px;border-top:1px solid #eee;margin-top:8px';
  PAGING.wrap.innerHTML=`
    <div style="display:flex;align-items:center;gap:8px">
      <button id="pgPrev" style="border:1px solid #e5e7eb;border-radius:8px;padding:6px 10px;background:#fafafa">Trang trước</button>
      <span id="pgInfo" style="min-width:140px;display:inline-block;text-align:center">Trang 1/1</span>
      <button id="pgNext" style="border:1px solid #e5e7eb;border-radius:8px;padding:6px 10px;background:#fafafa">Trang sau</button>
    </div>
    <div style="display:flex;align-items:center;gap:6px">
      <label for="pgSize" style="color:#6b7280">Dòng/trang</label>
      <select id="pgSize" style="border:1px solid #e5e7eb;border-radius:8px;padding:6px 8px">
        <option value="50">50</option>
        <option value="100">100</option>
        <option value="200">200</option>
      </select>
    </div>`;
  ordersSheet?.appendChild(PAGING.wrap);
  PAGING.prev=PAGING.wrap.querySelector('#pgPrev');
  PAGING.next=PAGING.wrap.querySelector('#pgNext');
  PAGING.info=PAGING.wrap.querySelector('#pgInfo');
  PAGING.sizeSel=PAGING.wrap.querySelector('#pgSize');
  PAGING.prev.addEventListener('click',()=>{ if(CURRENT_PAGE>1){CURRENT_PAGE--;loadOrders();} });
  PAGING.next.addEventListener('click',()=>{ if(CURRENT_PAGE<TOTAL_PAGES){CURRENT_PAGE++;loadOrders();} });
  PAGING.sizeSel.addEventListener('change',()=>{ PAGE_SIZE=Number(PAGING.sizeSel.value)||50; CURRENT_PAGE=1; loadOrders(); });
}

/* ===== Bộ lọc người quét: dùng id_nhan_vien lịch sử, không phải id_nv người bán ===== */
const ordersScannerFilter=$('#ordersScannerFilter'),ordersScannerName=$('#ordersScannerName');
const ordersSearch=$('#ordersSearch'),ordersRefreshButton=$('#ordersRefreshButton');
let ordersSearchTimer=null;
let ordersScannerScope=null, ordersScannerInit=null;
const scannerPicker=$('#ordersScannerPicker'),scannerButton=$('#ordersScannerButton'),
  scannerButtonLabel=$('#ordersScannerButtonLabel'),scannerPopup=$('#ordersScannerPopup'),
  scannerQuery=$('#ordersScannerQuery'),scannerResults=$('#ordersScannerResults');
function scannerSearchKey(value){
  return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/đ/g,'d').trim().replace(/\s+/g,' ');
}
function scannerPickerAllowed(){
  if(!ordersScannerScope?.admin||ordersScannerFilter.disabled)return false;
  try{return currentEmployee()===ordersScannerScope.maNv;}catch{return false;}
}
function closeScannerPicker(restoreFocus=false){
  if(!scannerPopup)return;
  scannerPopup.hidden=true;scannerButton.setAttribute('aria-expanded','false');
  if(restoreFocus&&!scannerPicker.hidden)scannerButton.focus();
}
function syncScannerPicker(){
  const enabled=scannerPickerAllowed();
  scannerPicker.hidden=!enabled;
  scannerButton.disabled=!enabled;
  scannerButtonLabel.textContent=ordersScannerFilter.selectedOptions[0]?.textContent||'Tất cả NV';
  closeScannerPicker();
}
function selectScannerOption(value){
  if(!scannerPickerAllowed())return;
  const option=[...ordersScannerFilter.options].find(o=>o.value===value&&!o.disabled);
  if(!option||(value&&!ordersScannerScope.allowed.has(value)))return;
  const changed=ordersScannerFilter.value!==value;
  ordersScannerFilter.value=value;
  scannerButtonLabel.textContent=option.textContent;
  closeScannerPicker(true);
  if(changed)ordersScannerFilter.dispatchEvent(new Event('change',{bubbles:true}));
}
function renderScannerOptions(){
  scannerResults.replaceChildren();
  const terms=scannerSearchKey(scannerQuery.value).split(' ').filter(Boolean);
  const options=[...ordersScannerFilter.options].filter(o=>!o.disabled&&terms.every(t=>scannerSearchKey(o.textContent+' '+o.value).includes(t)));
  for(const option of options){
    const button=document.createElement('button');button.type='button';
    button.textContent=option.textContent;
    button.setAttribute('aria-pressed',String(option.value===ordersScannerFilter.value));
    button.addEventListener('click',()=>selectScannerOption(option.value));
    scannerResults.appendChild(button);
  }
  if(!options.length){const empty=document.createElement('div');empty.className='scanner-empty';empty.textContent='Không tìm thấy nhân viên';scannerResults.appendChild(empty);}
  scannerResults.scrollTop=0;
}
scannerButton.addEventListener('click',()=>{
  if(!scannerPickerAllowed()){syncScannerPicker();return;}
  if(!scannerPopup.hidden){closeScannerPicker();return;}
  scannerQuery.value='';renderScannerOptions();scannerPopup.hidden=false;
  scannerButton.setAttribute('aria-expanded','true');scannerQuery.focus();
});
scannerQuery.addEventListener('input',renderScannerOptions);
scannerQuery.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  const first=scannerResults.querySelector('button');
  if(e.key==='Enter'){e.preventDefault();first?.click();}
  else if(e.key==='ArrowDown'){e.preventDefault();first?.focus();}
});
scannerResults.addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();const buttons=[...scannerResults.querySelectorAll('button')];
    const next=buttons.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1);
    if(next<0)scannerQuery.focus();else buttons[next]?.focus();
  }
});
scannerPicker.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeScannerPicker(true);}});
document.addEventListener('pointerdown',e=>{if(!scannerPopup.hidden&&!scannerPicker.contains(e.target))closeScannerPicker();});

const SHORT_ORDER_STATUS={'16':'Đã kiểm','17':'Chưa giao','18':'Đã giao'};
const PENDING_DELIVERY_STATUS='17';
// Tổng số đơn theo đúng bộ lọc đang áp dụng, không chỉ số đơn trên trang hiện tại.
function setOrdersFilterCount(total=null,pending=false){
  if(!statusFilter)return;
  for(const option of statusFilter.options){
    const base=SHORT_ORDER_STATUS[option.value]||'Tất cả';
    const suffix=option.value===statusFilter.value
      ? ' ('+(pending?'…':Number.isSafeInteger(total)&&total>=0?total.toLocaleString('vi-VN'):'—')+')'
      : '';
    option.textContent=base+suffix;
    option.label=base+suffix;
  }
}
// Chỉ cache danh mục người quét; vai trò và nhân viên vẫn xác minh khi mở form.
let scannerCatalogCache=null,scannerCatalogTask=null;
const SCANNER_CATALOG_TTL_MS=300000;
async function getScannerCatalog(maNv){
  if(scannerCatalogCache?.maNv===maNv&&Date.now()-scannerCatalogCache.at<SCANNER_CATALOG_TTL_MS)return scannerCatalogCache.entries;
  if(scannerCatalogTask?.maNv===maNv)return scannerCatalogTask.promise;
  const promise=(async()=>{
    const names=new Map();let offset=0;
    while(true){
      if(currentEmployee()!==maNv)throw new Error('Tài khoản đã thay đổi.');
      const {data,error}=await supa.from('sql_giao_hang').select('ma_hd,id_nhan_vien,nv_quet')
        .not('id_nhan_vien','is',null).order('ma_hd').order('id_nhan_vien').range(offset,offset+499);
      if(error)throw error;
      if(!data?.length)break;
      for(const r of data){const id=safeTrim(r.id_nhan_vien),name=safeTrim(r.nv_quet);if(id&&(!names.has(id)||name))names.set(id,name||id);}
      offset+=data.length;if(data.length<500)break;
    }
    const entries=[...names].sort((a,b)=>a[1].localeCompare(b[1],'vi')||a[0].localeCompare(b[0]));
    if(currentEmployee()===maNv)scannerCatalogCache={maNv,entries,at:Date.now()};
    return entries;
  })();
  const task={maNv,promise};scannerCatalogTask=task;
  try{return await promise;}finally{if(scannerCatalogTask===task)scannerCatalogTask=null;}
}
async function populateScannerOptions(scope){
  try{
    const entries=await getScannerCatalog(scope.maNv);
    if(ordersScannerScope!==scope||currentEmployee()!==scope.maNv)return;
    const counts=new Map();for(const [,name] of entries)counts.set(name,(counts.get(name)||0)+1);
    ordersScannerFilter.replaceChildren(new Option('Tất cả NV',''));
    scope.allowed.clear();
    for(const [id,name] of entries){scope.allowed.add(id);ordersScannerFilter.add(new Option(counts.get(name)>1?`${name} (${id})`:name,id));}
    ordersScannerFilter.value='';ordersScannerFilter.hidden=false;ordersScannerFilter.disabled=false;
    syncScannerPicker();
  }catch(error){
    if(ordersScannerScope!==scope)return;
    console.warn('Không tải được danh mục người quét:',error);
    // Admin vẫn xem được tất cả đơn, danh mục có thể nạp lại bằng cách mở form.
    if(ordersWrap?.style.display==='block')showSlide('CHƯA TẢI ĐƯỢC DANH SÁCH NGƯỜI QUÉT — MỞ LẠI FORM ĐỂ THỬ LẠI','warn');
  }
}
async function prepareOrdersScanner(reset=false){
  const maNv=currentEmployee();
  if(!reset&&ordersScannerScope?.maNv===maNv)return ordersScannerScope;
  if(ordersScannerInit){await ordersScannerInit;if(!reset&&ordersScannerScope?.maNv===maNv)return ordersScannerScope;}
  ordersScannerScope=null;
  ordersScannerFilter.replaceChildren(new Option('Tất cả NV',''));
  ordersScannerFilter.hidden=true;ordersScannerFilter.disabled=true;ordersScannerName.hidden=true;syncScannerPicker();
  const task=(async()=>{
    await supabaseReady;
    const [staffResult,permissionResult]=await Promise.all([
      supa.from('kv_nhan_vien').select('ma_nv,id_nv,ten_nv').eq('ma_nv',maNv).eq('hoat_dong',true).limit(2),
      supa.from('sql_phan_quyen_nhan_vien').select('duoc_xem').eq('ma_nv',maNv).eq('id_chucnang','admin').eq('duong_dan','main.html')
    ]);
    const {data:staff,error:staffError}=staffResult;
    if(staffError)throw staffError;
    if(staff?.length!==1)throw new Error('Không xác định được nhân viên đang hoạt động.');
    const ownId=safeTrim(staff[0].id_nv),ownName=safeTrim(staff[0].ten_nv)||maNv;
    const {data:permissions,error:permissionError}=permissionResult;
    const admin=!permissionError&&permissions?.length===1&&permissions[0].duoc_xem===true;
    if(permissionError)console.warn('Không đọc được quyền Admin; giới hạn theo người quét.',permissionError);
    if(!admin&&!ownId)throw new Error('Nhân viên chưa có id_nv để lọc người quét.');
    if(currentEmployee()!==maNv)throw new Error('Tài khoản đã thay đổi, mở lại danh sách.');
    const scope={maNv,ownId,admin,allowed:new Set()};
    ordersScannerScope=scope;
    if(admin&&scannerCatalogCache?.maNv===maNv&&Date.now()-scannerCatalogCache.at<SCANNER_CATALOG_TTL_MS){scope.catalogStarted=true;void populateScannerOptions(scope);}
    else if(!admin){ordersScannerName.textContent='🔒 '+ownName;ordersScannerName.title='Chỉ xem đơn do '+ownName+' quét';ordersScannerName.hidden=false;}
    syncScannerPicker();return scope;
  })();
  ordersScannerInit=task;
  try{return await task;}finally{if(ordersScannerInit===task)ordersScannerInit=null;}
}

// Tìm theo mã hóa đơn hoặc tên salon trên toàn bộ tập dữ liệu trước khi phân trang.
// Bảo vệ cú pháp logic PostgREST khi từ khóa có dấu phẩy, ngoặc, dấu nháy.
function orderSearchPattern(value){
  const term=safeTrim(value).slice(0,120);
  if(!term)return '';
  const like='%'+term.replace(/[\\%_]/g,'\\$&')+'%';
  return '"'+like.replace(/[\\"]/g,'\\$&')+'"';
}
function buildOrdersParams(scope,status,offset,limit,selected,search=''){
  if(!scope)throw new Error('Chưa xác định quyền người quét.');
  const params={order:status==='17'?`ngay_trang_thai.desc.nullslast,id.desc`:`${ORDERS_DATE_COL}.desc.nullslast,id.desc`,limit,offset,or:`(${NON_COD_FILTER})`};
  if(status && !Object.prototype.hasOwnProperty.call(SHORT_ORDER_STATUS,status))throw new Error('Trạng thái lọc không hợp lệ.');
  if(status)params.id_trang_thai=`eq.${status}`;
  const scanner=scope.admin?safeTrim(selected):scope.ownId;
  if(scope.admin&&scanner&&!scope.allowed.has(scanner))throw new Error('Người quét không hợp lệ.');
  if(!scope.admin&&!scanner)throw new Error('Thiếu mã người quét.');
  if(scanner){
    params.id_nhan_vien=`eq.${scanner}`;
    // Chỉ gắn người quét khi bản ghi lịch sử tương ứng với trạng thái hiện tại.
    if(status)params.id_trang_thai_giao_hang=`eq.${status}`;
    else{
      const ids=[...statusCatalog.keys()].filter(id=>/^\d+$/.test(id));
      if(!ids.length)throw new Error('Thiếu danh mục trạng thái.');
      params.and=`(or(${ids.map(id=>`and(id_trang_thai.eq.${id},id_trang_thai_giao_hang.eq.${id})`).join(',')}))`;
    }
  }
  const pattern=orderSearchPattern(search);
  if(pattern){
    const searchOr=`or(ma_hd.ilike.${pattern},ten_kh.ilike.${pattern})`;
    // Giữ nguyên điều kiện AND về quyền người quét khi lọc Tất cả trạng thái.
    params.and=params.and?`(${params.and.slice(1,-1)},${searchOr})`:`(${searchOr})`;
  }
  return params;
}
// Count the same delivery workset that the bottom button opens (not page length).
let pendingCountTimer=null,pendingCountAbort=null,pendingCountSeq=0;
function setPendingOrderBadge(total){
  if(!pendingOrdersBadge)return;
  const valid=Number.isSafeInteger(total)&&total>=0;
  pendingOrdersBadge.textContent=valid?total.toLocaleString('vi-VN'):'—';
  pendingOrdersBadge.classList.toggle('has-pending',valid&&total>0);
  tabOrders?.setAttribute('aria-label',valid?'Đơn chưa giao: '+total+' đơn':'Đơn chưa giao: chưa tải được số lượng');
}
async function refreshPendingOrderCount(){
  if(document.hidden)return;
  const seq=++pendingCountSeq;
  pendingCountAbort?.abort();
  const ctrl=new AbortController();pendingCountAbort=ctrl;
  try{
    const user=await window.deliveryAuthReady;if(!user)return;
    const scope=await prepareOrdersScanner();
    if(ctrl.signal.aborted||seq!==pendingCountSeq)return;
    const {total}=await sbSelectWithCount(ORDERS_READ_VIEW,buildOrdersParams(scope,PENDING_DELIVERY_STATUS,0,1,'',''),'id',ctrl.signal);
    if(!ctrl.signal.aborted&&seq===pendingCountSeq&&currentEmployee()===scope.maNv)setPendingOrderBadge(total);
  }catch(err){
    if(!ctrl.signal.aborted&&seq===pendingCountSeq){setPendingOrderBadge(null);console.warn('Không tải được số đơn chưa giao',err);}
  }finally{if(pendingCountAbort===ctrl)pendingCountAbort=null;}
}
function queuePendingCountRefresh(){
  if(document.hidden||pendingCountTimer)return;
  pendingCountTimer=setTimeout(()=>{pendingCountTimer=null;void refreshPendingOrderCount();},650);
}
document.addEventListener('DOMContentLoaded',()=>{void refreshPendingOrderCount();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queuePendingCountRefresh();});
window.addEventListener('pageshow',e=>{if(e.persisted)queuePendingCountRefresh();});

async function setDefaultStatusFilter(){
  if(!statusFilter)return;
  await loadStatusCatalog();
  statusFilter.replaceChildren(new Option('Tất cả',''));
  for(const id of ['16','17','18'])if(statusCatalog.has(id))statusFilter.add(new Option(SHORT_ORDER_STATUS[id],id));
  if(![...statusFilter.options].some(o=>o.value==='17'))throw new Error('Thiếu trạng thái Đang giao hàng (17).');
  statusFilter.value=PENDING_DELIVERY_STATUS;
  setOrdersFilterCount(null,true);
}
document.addEventListener('DOMContentLoaded',()=>{setDefaultStatusFilter().catch(e=>showSlide(e.message,'err'));});
let ordersOpenSeq=0,ordersOpening=false;
tabOrders?.addEventListener('click',async()=>{
  if(ordersWrap?._sheetOpen)return;
  const openSeq=++ordersOpenSeq;ordersOpening=true;
  cancelOrdersLoad();
  if(ordersSearch){ordersSearch.value='';ordersSearch.disabled=true;}
  setOrdersRefreshBusy(true);
  if(statusFilter)statusFilter.disabled=true;
  if(ordersEmpty)ordersEmpty.style.display='none';
  if(ordersList)ordersList.innerHTML='<div class="muted" style="padding:12px;text-align:center">Đang tải đơn hàng…</div>';
  ensurePaginationUI();PAGING.prev.disabled=true;PAGING.next.disabled=true;PAGING.sizeSel.disabled=true;
  CURRENT_PAGE=1;
  // Mở ngay, không await camera, trạng thái hay quyền trước khi mở form.
  openSheet(ordersWrap,ordersSheet);
  try{
    await Promise.all([setDefaultStatusFilter(),prepareOrdersScanner(true)]);
    if(openSeq!==ordersOpenSeq||!ordersWrap._sheetOpen)return;
    if(ordersSearch)ordersSearch.disabled=false;
    if(statusFilter)statusFilter.disabled=false;
    PAGING.sizeSel.disabled=false;
    ordersOpening=false;
    void loadOrders();
  }catch(e){
    if(openSeq!==ordersOpenSeq||!ordersWrap._sheetOpen)return;
    if(ordersList)ordersList.textContent='Không tải được danh sách. Đóng và mở lại để thử lại.';
    showSlide(e.message,'err');
  }finally{if(openSeq===ordersOpenSeq){ordersOpening=false;if(!ordersActiveTask)setOrdersRefreshBusy(false);}}
});
ordersRefreshButton?.addEventListener('click',e=>{
  e.preventDefault();e.stopPropagation();
  if(ordersOpening||!ordersSheetVisible()||ordersRefreshButton.disabled)return;
  if(savingDelivery){requestOrdersRefresh();return;}
  closeScannerPicker();
  // Giữ nguyên trang, từ khóa và bộ lọc; tải lại dữ liệu chính và số đơn còn phải giao.
  queuePendingCountRefresh();
  void loadOrders({background:ordersLoaded,manual:true});
});
statusFilter?.addEventListener('change',()=>{CURRENT_PAGE=1;loadOrders();});
ordersScannerFilter?.addEventListener('change',()=>{syncScannerPicker();CURRENT_PAGE=1;loadOrders();});
ordersSearch?.addEventListener('input',()=>{
  clearTimeout(ordersSearchTimer);
  CURRENT_PAGE=1;
  // Hủy kết quả đang tải của từ khóa cũ ngay, tránh hiển thị sai số lượng.
  cancelOrdersLoad();ordersLoaded=false;setOrdersFilterCount(null,true);
  if(ordersList)ordersList.innerHTML='<div class="muted" style="padding:12px;text-align:center">Đang tải đơn hàng…</div>';
  if(ordersEmpty)ordersEmpty.style.display='none';
  if(PAGING.prev)PAGING.prev.disabled=true;if(PAGING.next)PAGING.next.disabled=true;
  ordersSearchTimer=setTimeout(()=>{ordersSearchTimer=null;void loadOrders();},300);
});
ordersSearch?.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.isComposing){e.preventDefault();CURRENT_PAGE=1;void loadOrders();}
});
document.getElementById('ordersHeader')?.addEventListener('click',(e)=>{
  if(e.target.closest('#ordersFilterRow, #ordersSearchRow')){e.stopPropagation();return;}
  closeSheet(ordersWrap,ordersSheet);
});
document.getElementById('detailHeader')?.addEventListener('click',()=>closeSheet(detailWrap,detailSheet));

/* ===== Đơn hàng + LOAD có phân trang ===== */
// Bổ sung điện thoại và địa chỉ từ danh mục khách khi đơn hàng thiếu.
function orderPhoneValue(v){const t=safeTrim(v);return /\d/.test(t)?t:'';}
function orderAddressValue(v){return safeTrim(v);}
async function loadCustomerContacts(rows,signal){
  const codes=[...new Set(rows.filter(r=>!orderPhoneValue(r.dien_thoai)||!orderAddressValue(r.dia_chi)).map(r=>safeTrim(r.ma_kh)).filter(Boolean))];
  const candidates=new Map();
  for(let i=0;i<codes.length;i+=50){
    const batch=codes.slice(i,i+50);
    for(let offset=0;;offset+=500){
      if(signal?.aborted)throw new DOMException('Aborted','AbortError');
      const query=supa.from('kv_khachhang').select('ma_kh,dien_thoai,dia_chi')
        .in('ma_kh',batch).order('ma_kh').order('dien_thoai').order('dia_chi').range(offset,offset+499);
      const {data,error}=await (signal?query.abortSignal(signal):query);
      if(error)throw error;
      for(const r of data||[]){
        const k=safeTrim(r.ma_kh);if(!k)continue;
        if(!candidates.has(k))candidates.set(k,{phones:new Set(),addresses:new Set()});
        const c=candidates.get(k),p=orderPhoneValue(r.dien_thoai),a=orderAddressValue(r.dia_chi);
        if(p)c.phones.add(p);
        if(a)c.addresses.add(a);
      }
      if((data||[]).length<500)break;
    }
  }
  const contacts=new Map();
  for(const [k,c] of candidates)contacts.set(k,{
    phone:c.phones.size===1?[...c.phones][0]:'',
    address:c.addresses.size===1?[...c.addresses][0]:''
  });
  return contacts;
}
function resolveOrderPhone(r,contacts){return orderPhoneValue(r.dien_thoai)||contacts.get(safeTrim(r.ma_kh))?.phone||'';}
// Giữ nguyên số hiển thị; chỉ tạo tel: cho số có định dạng gọi hợp lệ.
function renderOrderPhone(value){
  const raw=safeTrim(value);
  if(!raw)return 'Chưa có số';
  const dial=raw.replace(/[\s().-]/g,'');
  // Không tự ghép nhiều số hoặc bỏ ký tự bất thường thành một số khác.
  if(!/^\+?\d{8,15}$/.test(dial))return escapeOrderText(raw);
  return '<a class="order-phone-call" href="tel:'+escapeOrderText(dial)+'" title="Gọi điện" aria-label="Gọi '+escapeOrderText(raw)+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.2 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.7 3a2 2 0 0 1-.57 2.11L8 10.09a16 16 0 0 0 6 6l1.26-1.26a2 2 0 0 1 2.11-.57l3 .7A2 2 0 0 1 22 16.92z"/></svg>'+escapeOrderText(raw)+'</a>';
}
function resolveOrderAddress(r,contacts){return orderAddressValue(r.dia_chi)||contacts.get(safeTrim(r.ma_kh))?.address||'';}
// Hai bước kiểm tra vị trí giống trang Kiểm tra đơn hàng.
function escapeOrderText(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
function orderCoord(v){if(v==null || (typeof v!=='string'&&typeof v!=='number') || String(v).trim()==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;}
function orderCheckinValid(r){
  let c=r?.thong_tin_checkin;
  if(typeof c==='string'){try{c=JSON.parse(c);}catch{return false;}}
  if(Array.isArray(c))c=c[0];
  if(!c||typeof c!=='object'||!safeTrim(r?.ma_kh))return false;
  const lat=[c.lat,c.latitude,c.vi_do].map(orderCoord).find(v=>v!==null);
  const lng=[c.lng,c.lon,c.long,c.longitude,c.kinh_do].map(orderCoord).find(v=>v!==null);
  return lat!==undefined&&lng!==undefined&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
}
function mapRowValid(r){const lat=orderCoord(r.lat),lng=orderCoord(r.lng);return lat!==null&&lng!==null&&lat>=7&&lat<=25&&lng>=100&&lng<=112;}
async function loadMappableCustomers(rows,signal){
  const codes=[...new Set(rows.filter(orderCheckinValid).map(r=>safeTrim(r.ma_kh)))];
  const valid=new Map();
  // Chỉ truy vấn khách trên trang hiện tại; không tải toàn bộ danh bạ.
  for(let i=0;i<codes.length;i+=50){
    const batch=codes.slice(i,i+50);
    for(let offset=0;;offset+=500){
      if(signal?.aborted)throw new DOMException('Aborted','AbortError');
      const query=supa.from(MAP_CHECKIN_VIEW).select('ma_kh,lat,lng')
        .eq('con_hoat_dong',true).not('lat','is',null).not('lng','is',null).in('ma_kh',batch)
        .order('ma_kh').order('lat').order('lng').range(offset,offset+499);
      const {data,error}=await (signal?query.abortSignal(signal):query);
      if(error)throw error;
      for(const r of data||[]){
        const kh=safeTrim(r.ma_kh);
        if(kh&&mapRowValid(r)&&!valid.has(kh))valid.set(kh,{lat:orderCoord(r.lat),lng:orderCoord(r.lng)});
      }
      if((data||[]).length<500 || batch.every(k=>valid.has(k)))break;
    }
  }
  return valid;
}
function orderGoogleMapUrl(r,valid){
  if(!orderCheckinValid(r))return '';
  const point=valid.get(safeTrim(r.ma_kh));
  if(!point||!mapRowValid(point))return '';
  return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(`${point.lat},${point.lng}`);
}
function orderHasMap(r,valid){return !!orderGoogleMapUrl(r,valid);}
function orderListDate(r){
  const v=safeTrim(r[ORDERS_DATE_COL]);
  const m=v.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:\s+(\d{2}:\d{2})(?::\d{2})?)?$/);
  if(m)return `${m[1]}/${m[2]}/${m[3]}${m[4]?' '+m[4]:''}`;
  const date=v||r.ngay;
  return date&&!Number.isNaN(new Date(date).getTime())?fmtDateVN(date):r.ngay&&!Number.isNaN(new Date(r.ngay).getTime())?fmtDateVN(r.ngay):'';
}
let ordersLoaded=false,ordersLoadSeq=0,ordersAbort=null,ordersActiveTask=null;
let ordersRefreshTimer=null,ordersRefreshPending=false;
const ORDERS_REFRESH_MS=700;
function ordersSheetVisible(){return !!ordersWrap?._sheetOpen;}
function setOrdersRefreshBusy(busy){
  if(!ordersRefreshButton)return;
  ordersRefreshButton.disabled=busy;
  ordersRefreshButton.setAttribute('aria-busy',String(busy));
}
function cancelOrdersLoad(){
  ++ordersLoadSeq;
  ordersAbort?.abort();ordersAbort=null;ordersActiveTask=null;ordersLoaded=false;
  setOrdersRefreshBusy(false);
  clearTimeout(ordersSearchTimer);ordersSearchTimer=null;
  clearTimeout(ordersRefreshTimer);ordersRefreshTimer=null;ordersRefreshPending=false;
}
function requestOrdersRefresh(){
  queuePendingCountRefresh();
  if(!ordersSheetVisible()||ordersOpening)return;
  ordersRefreshPending=true;
  if(ordersRefreshTimer||ordersActiveTask)return;
  ordersRefreshTimer=setTimeout(()=>{
    ordersRefreshTimer=null;
    if(!ordersSheetVisible()){ordersRefreshPending=false;return;}
    if(ordersActiveTask||savingDelivery){requestOrdersRefresh();return;}
    if(ordersRefreshPending){ordersRefreshPending=false;void loadOrders({background:true});}
  },ORDERS_REFRESH_MS);
}
function loadOrders(options={}){
  clearTimeout(ordersSearchTimer);ordersSearchTimer=null;
  clearTimeout(ordersRefreshTimer);ordersRefreshTimer=null;ordersRefreshPending=false;
  ordersAbort?.abort();
  const controller=new AbortController();ordersAbort=controller;
  const seq=++ordersLoadSeq;
  setOrdersRefreshBusy(!!options.manual);
  const task=runOrdersLoad(seq,controller.signal,!!options.background);
  ordersActiveTask=task;
  task.finally(()=>{
    if(ordersActiveTask!==task)return;
    ordersActiveTask=null;
    if(ordersAbort===controller)ordersAbort=null;
    setOrdersRefreshBusy(false);
    if(ordersRefreshPending)requestOrdersRefresh();
  });
  return task;
}
async function runOrdersLoad(seq,signal,background){
  ensurePaginationUI();
  ordersLoaded=false;
  if(!background){
    setOrdersFilterCount(null,true);
    if(ordersList)ordersList.innerHTML='<div class="muted" style="padding:12px;text-align:center">Đang tải đơn hàng…</div>';
    if(ordersEmpty)ordersEmpty.style.display='none';
  }
  PAGING.prev.disabled=true;PAGING.next.disabled=true;
  const isCurrent=()=>seq===ordersLoadSeq&&!signal.aborted;
  try{
    const [,scope]=await Promise.all([loadStatusCatalog(),prepareOrdersScanner()]);
    if(!isCurrent())return;
    const search=safeTrim(ordersSearch?.value),status=safeTrim(statusFilter.value),scanner=ordersScannerFilter.value;
    const fields='id,ma_hd,ma_kh,ten_kh,dien_thoai,dia_chi,id_trang_thai,tong_tien,ngay,ngay_chuan_bi_don,thong_tin_checkin,nv_quet,ngay_trang_thai,id_nhan_vien,id_trang_thai_giao_hang,ma_vd';
    const readPage=()=>sbSelectWithCount(ORDERS_READ_VIEW,buildOrdersParams(scope,status,(CURRENT_PAGE-1)*PAGE_SIZE,PAGE_SIZE,scanner,search),fields,signal);
    let {rows,total}=await readPage();
    if(!isCurrent())return;
    let pages=Math.max(1,Math.ceil((typeof total==='number'?total:(rows?.length||0))/PAGE_SIZE));
    if(CURRENT_PAGE>pages){CURRENT_PAGE=pages;({rows,total}=await readPage());if(!isCurrent())return;}
    rows=rows||[];
    TOTAL_ITEMS=typeof total==='number'?total:rows.length;
    setOrdersFilterCount(total);
    if(status===PENDING_DELIVERY_STATUS&&!scanner&&!search&&Number.isSafeInteger(total))setPendingOrderBadge(total);
    TOTAL_PAGES=Math.max(1,Math.ceil(TOTAL_ITEMS/PAGE_SIZE));
    if(PAGING.info)PAGING.info.textContent=`Trang ${CURRENT_PAGE}/${TOTAL_PAGES}`;
    PAGING.prev.disabled=CURRENT_PAGE<=1;
    PAGING.next.disabled=CURRENT_PAGE>=TOTAL_PAGES;
    // Để truy vấn danh mục lịch sử không cạnh tranh với lần tải trang đầu.
    if(scope.admin&&!scope.catalogStarted){scope.catalogStarted=true;void populateScannerOptions(scope);}
    // Dữ liệu chính hiển thị ngay. Dữ liệu phụ tải song song, không chặn lần mở form.
    // Lượt nền giữ DOM hiện tại đến khi có bộ dữ liệu mới đầy đủ, tránh mất icon bản đồ và số đếm.
    if(!background)renderOrders(rows,new Map(),new Map(),new Map(),false);
    const [mapResult,contactResult,countResult]=await Promise.allSettled([
      loadMappableCustomers(rows,signal),loadCustomerContacts(rows,signal),loadCustomerPendingCounts(rows.filter(r=>isNonCodOrder(r)&&!isDeliveredOrder(r)),signal)
    ]);
    if(!isCurrent())return;
    const valid=mapResult.status==='fulfilled'?mapResult.value:new Map();
    const contacts=contactResult.status==='fulfilled'?contactResult.value:new Map();
    const counts=countResult.status==='fulfilled'?countResult.value:new Map();
    renderOrders(rows,valid,contacts,counts);
    ordersLoaded=true;
    const issues=[mapResult.status==='rejected'?'CHƯA KIỂM TRA ĐƯỢC VỊ TRÍ — TẠM ẨN LINK BẢN ĐỒ':'',contactResult.status==='rejected'?'CHƯA TẢI ĐƯỢC ĐIỆN THOẠI/ĐỊA CHỈ KHÁCH HÀNG':'',countResult.status==='rejected'?'CHƯA KIỂM TRA ĐƯỢC SỐ ĐƠN PHẢI GIAO':''].filter(Boolean);
    if(issues.length)showSlide(issues.join(' | '),'warn');
  }catch(e){
    if(!isCurrent())return;
    setOrdersFilterCount(null);
    console.error('loadOrders error',e);
    if(!background){if(ordersList)ordersList.innerHTML='';if(ordersEmpty)ordersEmpty.style.display='block';}
    if(PAGING.info)PAGING.info.textContent=`Trang ${CURRENT_PAGE}/${TOTAL_PAGES}`;
    showSlide('LỖI TẢI DANH SÁCH ĐƠN HÀNG: '+(e.message||e),'err');
  }finally{
    if(isCurrent()){PAGING.prev.disabled=CURRENT_PAGE<=1;PAGING.next.disabled=CURRENT_PAGE>=TOTAL_PAGES;}
  }
}

// ngay_trang_thai là timestamp không múi giờ, đang lưu theo giờ VN.
function orderScanDate(value){
  const v=safeTrim(value);
  const m=v.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if(m)return {short:`${m[4]}:${m[5]} ${m[3]}/${m[2]}`,full:`${m[4]}:${m[5]} ${m[3]}/${m[2]}/${m[1]}`};
  return {short:v,full:v};
}
function orderScanMeta(r){
  if(safeTrim(r.id_trang_thai)!==safeTrim(r.id_trang_thai_giao_hang))return '';
  const name=safeTrim(r.nv_quet),date=orderScanDate(r.ngay_trang_thai);
  const text=[name,date.short].filter(Boolean).join(' · ');
  return text?`<span class="order-scan-meta" title="${escapeOrderText([name,date.full].filter(Boolean).join(' · '))}">${escapeOrderText(text)}</span>`:'';
}
// Chỉ hiển thị nút cho chính người đã ghi lịch sử đi giao (17).
function canConfirmListDelivery(row,scope){
  return !!scope?.ownId && safeTrim(row.id_trang_thai)==='17' &&
    safeTrim(row.id_trang_thai_giao_hang)==='17' &&
    safeTrim(row.id_nhan_vien)===scope.ownId && !!safeTrim(row.ma_hd);
}
async function confirmListDelivery(row,button){
  if(savingDelivery || button.disabled)return;
  const ma=safeTrim(row.ma_hd);
  if(!canConfirmListDelivery(row,ordersScannerScope)){
    showSlide('Chỉ người đã quét đi giao mới được xác nhận đơn này.','err');return;
  }
  if(!window.confirm('Xác nhận giao thành công hóa đơn '+ma+' — '+fmtMoney(row.tong_tien)+'đ?'))return;
  savingDelivery=true;button.disabled=true;button.textContent='Đang lưu…';
  const save=$('#saveBtn');if(save)save.disabled=true;
  let completed=false;
  try{
    await supabaseReady;await loadStatusCatalog();
    const nv=currentEmployee();
    const {data:staff,error:staffError}=await supa.from('kv_nhan_vien').select('id_nv').eq('ma_nv',nv).eq('hoat_dong',true).limit(2);
    if(staffError)throw staffError;
    const idNv=safeTrim(staff?.[0]?.id_nv);
    if(staff?.length!==1||!idNv||nv!==ordersScannerScope?.maNv)throw new Error('Không xác định được nhân viên hiện tại.');
    const orders=await sbSelect(TABLE_DON,{ma_hd:'eq.'+ma,limit:2},'id,ma_hd,ma_vd,ma_kh,id_trang_thai');
    if(orders.length!==1)throw new Error('Không tìm thấy đúng một hóa đơn.');
    const current=orders[0];
    await saveHistoryPending(ma,current,idNv);
    if(safeTrim(current.id_trang_thai)!=='17')throw new Error('Đơn không còn ở trạng thái Đang giao hàng. Tải lại danh sách.');
    if(!isNonCodOrder(current))throw new Error('Đơn có mã vận đơn, không thuộc danh sách giao nội bộ.');
    const history=await sbSelect('giao_hang',{ma_hd:'eq.'+ma,id_trang_thai:'in.(17,18)'},'id_trang_thai,id_nhan_vien');
    const assigned=history.filter(h=>safeTrim(h.id_trang_thai)==='17');
    if(assigned.length!==1||safeTrim(assigned[0].id_nhan_vien)!==idNv)throw new Error('Chỉ nhân viên đã quét đi giao mới được xác nhận giao thành công.');
    if(history.some(h=>safeTrim(h.id_trang_thai)==='18'))throw new Error('Đơn đã có lịch sử giao thành công. Vui lòng kiểm tra lại.');
    if(currentEmployee()!==nv)throw new Error('Tài khoản đã thay đổi.');
    await updateAndLog(ma,current,'18',idNv);
    const verified=await sbSelect('giao_hang',{ma_hd:'eq.'+ma,id_trang_thai:'eq.18',id_nhan_vien:'eq.'+idNv,limit:1},'ma_hd');
    if(verified.length!==1)throw new Error('Đã cập nhật trạng thái nhưng chưa xác nhận được lịch sử 18. Kiểm tra dữ liệu trước khi thử lại.');
    completed=true;
    renderStatus(statusName('18'));setInfo('ok','✔ '+ma+' — Giao thành công');
    showSlide(ma+' — GIAO THÀNH CÔNG','ok');playScanBeep('delivered');vibrate([80,60,80]);markScanned(ma);
    if(statusFilter.value==='17'){
      const visible=ordersList?.querySelectorAll('.order');
      if(visible?.length===1&&CURRENT_PAGE>1)CURRENT_PAGE--;
    }
    requestOrdersRefresh();
    if(safeTrim(current.ma_kh))window.__openCheckinByMaKh?.(current.ma_kh,ma);
    else window.__openCheckinByMaHd?.(ma);
  }catch(e){
    const msg=e.message||String(e);
    if(completed){showSlide('Đã giao thành công; lỗi tải lại hoặc mở check-in: '+msg,'warn');}
    else {playScanBeep('error');setInfo('err',msg);showSlide(msg,'err',5500);}
    if(!completed)requestOrdersRefresh();
  }finally{
    savingDelivery=false;if(save)save.disabled=false;
    if(button.isConnected){button.disabled=false;button.textContent='Đang giao hàng ▾';}
  }
}
function renderOrders(rows,valid=new Map(),contacts=new Map(),pendingCounts=new Map(),ready=true){
  if(!ordersList)return;
  ordersList.innerHTML='';
  if(!rows.length){ordersEmpty&&(ordersEmpty.style.display='block');return;}
  ordersEmpty&&(ordersEmpty.style.display='none');
  const fragment=document.createDocumentFragment();
  rows.forEach(r=>{
    const ma=safeTrim(r.ma_hd),st=statusName(r.id_trang_thai);
    const canDeliver=canConfirmListDelivery(r,ordersScannerScope);
    const ma_kh=safeTrim(r.ma_kh),mapUrl=orderGoogleMapUrl(r,valid),hasLocation=!!mapUrl;
    const div=document.createElement('div');
    div.className='order';div.dataset.kh=ma_kh;div.dataset.hasLocation=hasLocation?'1':'0';
    div.innerHTML=`
      <div class="row1">
        <div class="order-invoice-group">
          <span class="invoice-code-wrap">
            ${hasLocation?`<a href="${escapeOrderText(mapUrl)}" target="_blank" rel="noopener noreferrer" class="map-link order-map-pin" title="Xem bản đồ" aria-label="Xem bản đồ" data-kh="${escapeOrderText(ma_kh)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></a>`:''}
            <a href="#" class="hd-link" data-ma="${escapeOrderText(ma)}">${escapeOrderText(ma)}</a>
          </span>
          <span class="order-invoice-date" title="${escapeOrderText(orderListDate(r))}">${escapeOrderText(orderListDate(r))}</span>
        </div>
        <span class="money">${fmtMoney(r.tong_tien)}</span>
        <div class="order-status-group">
          ${orderScanMeta(r)}
          ${canDeliver?'<button type="button" class="badge deliver-action" '+(ready?'title="Xác nhận giao thành công" aria-label="Xác nhận giao thành công"':'disabled title="Đang tải thông tin bổ sung" aria-label="Đang tải thông tin bổ sung"')+'>'+escapeOrderText(st)+' ▾</button>':'<span class="badge">'+escapeOrderText(st)+'</span>'}
        </div>
      </div>
      <div class="row3" style="justify-content:space-between">
        <span>KH: ${showPendingCount(r,pendingCounts.get(ma_kh)??0)?`<button type="button" class="order-pending-count" data-ma-kh="${escapeOrderText(ma_kh)}" data-pending-count="${pendingCounts.get(ma_kh)}" aria-haspopup="dialog" aria-controls="deliveryPendingDialog" title="Xem các đơn chưa giao của khách hàng">(${pendingCounts.get(ma_kh)} đơn)</button> `:''}${escapeOrderText(r.ten_kh||'')}</span>
        <span class="order-phone">ĐT: ${renderOrderPhone(resolveOrderPhone(r,contacts))}</span>
      </div>
      <div class="row3" style="justify-content:flex-start">
        <span>ĐC: ${escapeOrderText(resolveOrderAddress(r,contacts)||'Chưa có địa chỉ')}</span>
      </div>`;
    div.querySelector('.deliver-action')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();void confirmListDelivery(r,e.currentTarget);});
    div.querySelector('.hd-link')?.addEventListener('click',async(e)=>{e.preventDefault();await openDetail(ma);});
    // Link HTTPS trực tiếp: để hệ điều hành mở Google Maps hoặc trình duyệt.
    div.querySelector('.map-link')?.addEventListener('click',e=>e.stopPropagation());
    div.querySelector('.order-phone-call')?.addEventListener('click',e=>e.stopPropagation());
    fragment.appendChild(div);
  });
  ordersList.appendChild(fragment);
}

/* ===== Chi tiết đơn ===== */
let detailRequestSeq=0,detailAbort=null;
async function openDetail(ma){
  if(!detailTitle||!ctBody)return;
  const seq=++detailRequestSeq;detailAbort?.abort();const controller=new AbortController();detailAbort=controller;
  detailTitle.textContent='HĐ: '+ma;
  ctBody.innerHTML='<tr><td colspan="4">Đang tải...</td></tr>';
  openSheet(detailWrap,detailSheet);
  try{
    const invoices=await sbSelect(TABLE_DON,{[KEY_DON_HD]:`eq.${ma}`,or:'(status.is.null,status.neq.2)',limit:2},'id',controller.signal);
    if(invoices.length!==1||invoices[0].id==null)throw new Error('Không tìm thấy đúng một ID hóa đơn.');
    const rows=await sbSelect(TABLE_CT,{id_hd:`eq.${invoices[0].id}`,order:'ten_h.asc'},'ten_h,so_luong,don_gia,thanh_tien',controller.signal);
    if(seq===detailRequestSeq&&!controller.signal.aborted)renderCT(rows||[]);
  }catch(e){if(seq!==detailRequestSeq||controller.signal.aborted)return;ctBody.innerHTML=`<tr><td colspan="4">Lỗi tải chi tiết</td></tr>`;showSlide('LỖI TẢI CHI TIẾT','err');}
}
function renderCT(rows){
  if(!ctBody)return;
  let sum=0;ctBody.innerHTML='';
  rows.forEach(r=>{
    sum+=Number(r.thanh_tien||0);
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${escapeOrderText(r.ten_h||'')}</td><td>${escapeOrderText(r.so_luong||0)}</td><td>${fmtMoney(r.don_gia)}</td><td>${fmtMoney(r.thanh_tien)}</td>`;
    ctBody.appendChild(tr);
  });
  const tr=document.createElement('tr');tr.className='total-row';
  tr.innerHTML=`<td>Tổng cộng</td><td></td><td></td><td>${fmtMoney(sum)}</td>`;
  ctBody.appendChild(tr);
}
backOrders?.addEventListener('click',()=>{closeSheet(detailWrap,detailSheet);});

/* ===== Realtime (nhẹ) ===== */
let ch = null;
supabaseReady.then(() => {
  ch = supa.channel('rt-don-hang')
    .on('postgres_changes',{event:'INSERT',schema:'public',table:TABLE_DON},p=>{
      requestOrdersRefresh();
      try{ pushNotify(`➕ Thêm đơn mới ${p.new?.[KEY_DON_HD]||''}`); }catch{}
    })
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:TABLE_DON},p=>{
      requestOrdersRefresh();
      try{
        const ma = p.new?.[KEY_DON_HD] || p.old?.[KEY_DON_HD] || '';
        const tt = statusName(p?.new?.id_trang_thai);
        pushNotify(`🔄 Cập nhật đơn ${ma}${tt?` → “${tt}”`:''}`);
      }catch{}
    })
    .on('postgres_changes',{event:'DELETE',schema:'public',table:TABLE_DON},()=>{requestOrdersRefresh();})
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'giao_hang'},()=>{
      requestOrdersRefresh();
    })
    .subscribe(status => {
      console.log('[GIAO HÀNG] Realtime:', status);
    });
}).catch(error => {
  console.error('[REALTIME] Không khởi tạo được:', error);
});


/* Ghi chú: KHÔNG xin/quản lý vị trí tại file này. Check-in mở full-screen từ TRÊN xuống. */

    /*
     * Đăng xuất chung.
     * Dùng capture=true để xử lý trước sự kiện đăng xuất cũ
     * trong app_giao_hang.js nếu vẫn còn.
     */
    document.getElementById('logout')?.addEventListener('click',event=>{
      event.preventDefault();event.stopImmediatePropagation();void window.logoutSession();
    },true);
