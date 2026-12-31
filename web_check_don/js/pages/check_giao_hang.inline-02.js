

let ordersOpening=true,initFailed=false,authenticatedEmployee='';
let supa=null;
const CFG={...(window.COD_CONFIG||{})};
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
const supabaseReady=(async()=>{
  if(typeof window.checkLogin!=='function')throw new Error('Không tìm thấy kiểm tra đăng nhập.');
  const login=await window.checkLogin();
  if(!login||!safeTrim(login.ma_nv))throw new Error('Vui lòng đăng nhập lại.');
  authenticatedEmployee=safeTrim(login.ma_nv);
  $('#deliveryUser').textContent=safeTrim(login.ten_nv)||authenticatedEmployee;
  document.documentElement.classList.add('auth-ok');
  const {url,anon}=await resolveSupabaseConfig();
  CFG.url=url;CFG.key=anon;
  supa=await window.getCheckSupabase();
  return supa;
})();
const KEY_DON_HD    = 'ma_hd';
const KEY_KH='ma_kh';
const TABLE_DON     = 'don_hang'; // Ghi trạng thái và Realtime giữ nguyên
const ORDERS_READ_VIEW = 'sql_kiem_tra_don_hang'; // Đọc danh sách, số đơn chưa giao và popup
const ORDERS_DATE_COL = 'ngay';
const MAP_CHECKIN_VIEW = 'sql_nv_checkin_khach_hang';
const TABLE_CT      = 'sql_don_hang_chi_tiet'; // View chi tiết loại hóa đơn hủy

/* ===== Helpers ===== */
const $=s=>document.querySelector(s);
const fmtMoney=n=>(Number(n||0)).toLocaleString('vi-VN');
const TZ='Asia/Ho_Chi_Minh';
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
function fmtDateVN(input){
  if(!input) return '';
  const d=new Date(input);
  const f=new Intl.DateTimeFormat('vi-VN',{timeZone:TZ,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  return f.format(d).replace(',','');
}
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

const NON_COD_FILTER='ma_vd.is.null,ma_vd.eq.""';
const isNonCodOrder=row=>row?.ma_vd===null||row?.ma_vd==='';
const isDeliveredOrder=row=>['3','18'].includes(safeTrim(row?.id_trang_thai));
const isPendingNonCodOrder=row=>isNonCodOrder(row)&&!isDeliveredOrder(row)&&!['3','18'].includes(safeTrim(row?.id_trang_thai_don_hang));
const showPendingCount=(row,count)=>isPendingNonCodOrder(row)&&count>1;
// Chỉ đếm đơn chưa giao: cả trạng thái lịch sử mới nhất và trạng thái đơn hàng đều NULL hoặc khác 3,18.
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
      const query=supa.from(ORDERS_READ_VIEW).select('id,ma_kh,ma_hd,ma_vd,id_trang_thai,id_trang_thai_don_hang')
        .in('ma_kh',batch).or(`and(or(${NON_COD_FILTER}),or(id_trang_thai_don_hang.is.null,id_trang_thai_don_hang.not.in.(3,18)),or(id_trang_thai.is.null,id_trang_thai.not.in.(3,18)))`)
        .order('ma_kh').order('ma_hd').order('id').range(offset,offset+499);
      const {data,error}=await (signal?query.abortSignal(signal):query);
      if(error)throw error;
      for(const r of data||[]){
        const ma=safeTrim(r.ma_hd);
        // Kiểm tra lại điều kiện và đếm mỗi mã hóa đơn một lần.
        if(ma&&isPendingNonCodOrder(r))grouped.get(safeTrim(r.ma_kh))?.add(ma);
      }
      if((data||[]).length<500)break;
    }
    for(const [key,orders] of grouped)counts.set(key,orders.size);
  }
  return counts;
}
let statusCatalog = new Map();
let catalogPromise = null;
async function loadStatusCatalog(){
  if (!catalogPromise) catalogPromise = sbSelect('giao_hang_trang_thai', {order:'id_trang_thai.asc'}, 'id_trang_thai,trang_thai')
    .then(rows => {statusCatalog = new Map(rows.map(r=>[safeTrim(r.id_trang_thai),safeTrim(r.trang_thai)])); return statusCatalog;})
    .catch(e=>{catalogPromise=null;throw e;});
  return catalogPromise;
}
function statusName(id){const k=safeTrim(id);return statusCatalog.get(k)||(k?'Mã '+k:'Chưa có trạng thái');}
function currentEmployee(){
  let u;try{u=JSON.parse(localStorage.getItem('nv')||'null');}catch{}
  const nv=safeTrim(u?.ma_nv);
  if(!authenticatedEmployee||nv!==authenticatedEmployee)throw new Error('Tài khoản đã thay đổi. Vui lòng tải lại trang.');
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
  if(pending.nv!==nv||safeTrim(row.id_trang_thai)!==pending.next)throw new Error('Có lịch sử chưa xác nhận của đơn này. Cần quản trị kiểm tra trước khi quét lại.');
  // Không tự gửi lại một INSERT có thể đã thành công nhưng mất phản hồi.
  throw new Error('Đơn đã cập nhật nhưng lịch sử chưa được xác nhận. Kiểm tra bảng giao_hang trước khi xử lý tiếp.');
}
async function updateAndLog(ma,row,next,nv,extra={}){
  if(!statusCatalog.has(next))throw new Error('Thiếu mã trạng thái '+next+' trong danh mục');
  const cur=row.id_trang_thai;
  const filter={id:`eq.${row.id}`,id_trang_thai:cur===null?'is.null':`eq.${cur}`};
  const timestamp=nowVN_ISO();
  const changed=await sbPatch(TABLE_DON,filter,{...extra,id_trang_thai:next});
  if(changed.length!==1)throw new Error('Đơn đã thay đổi trên thiết bị khác hoặc không có quyền cập nhật.');
  rememberPending(ma,{next,nv,timestamp});
  try{await insertHistory(ma,next,nv,timestamp);clearPending(ma);}
  catch(e){throw new Error('Đã cập nhật mã '+next+' nhưng chưa xác nhận lưu lịch sử giao_hang: '+(e.message||e));}
}
let savingDelivery=false;
const ordersWrap=$('#ordersWrap'),ordersSheet=$('#ordersSheet'),ordersList=$('#ordersList'),ordersEmpty=$('#ordersEmpty'),statusFilter=$('#statusFilter');
const detailWrap=$('#detailWrap'),detailSheet=$('#detailSheet'),detailTitle=$('#detailTitle'),ctBody=$('#ctBody');
const backOrders=$('#backOrders');
function openSheet(wrap,sheet){
  clearTimeout(wrap._closeTimer);
  wrap._sheetOpen=true;
  wrap.style.display='block';
  requestAnimationFrame(()=>{if(wrap._sheetOpen)sheet.classList.add('active');});
}
function closeSheet(wrap,sheet){
  wrap._sheetOpen=false;sheet.classList.remove('active');
  detailRequestSeq++;detailAbort?.abort();
  clearTimeout(wrap._closeTimer);
  wrap._closeTimer=setTimeout(()=>{if(!wrap._sheetOpen)wrap.style.display='none';},260);
}
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(document.getElementById('deliveryPendingDialog')?.open)return;
  if(detailWrap._sheetOpen){closeSheet(detailWrap,detailSheet);return;}
  if(document.documentElement.classList.contains('delivery-embedded')&&!document.getElementById('deliveryEmbedDialog').open&&!e.defaultPrevented){
    window.parent.postMessage({type:'close-delivery-page'},location.origin);
  }
});


const datePreset=$('#ordersDatePreset'),dateCustom=$('#ordersDateCustom'),dateFrom=$('#ordersDateFrom'),dateTo=$('#ordersDateTo'),dateApply=$('#ordersDateApply'),dateLabel=$('#ordersDateRange');
let selectedDatePreset='all',customInvoiceRange=null;
function vietnamToday(now=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
function dateAtUTC(value){return new Date(value+'T00:00:00Z');}
function dateKey(value){return value.toISOString().slice(0,10);}
function shiftDay(value,n){const d=dateAtUTC(value);d.setUTCDate(d.getUTCDate()+n);return dateKey(d);}
function monthStart(value,offset=0){const d=dateAtUTC(value);d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+offset);return dateKey(d);}
function yearStart(value,offset=0){const d=dateAtUTC(value);d.setUTCMonth(0,1);d.setUTCFullYear(d.getUTCFullYear()+offset);return dateKey(d);}
function validDateKey(value){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(dateAtUTC(value).getTime())&&dateKey(dateAtUTC(value))===value;}
function invoiceRange(preset,today=vietnamToday(),custom=null){
  const week=shiftDay(today,-((dateAtUTC(today).getUTCDay()+6)%7));
  const quarter=monthStart(today,-(dateAtUTC(today).getUTCMonth()%3));
  switch(preset){
    case 'all':return null;
    case 'today':return {start:today,end:shiftDay(today,1)};
    case 'yesterday':return {start:shiftDay(today,-1),end:today};
    case 'this-week':return {start:week,end:shiftDay(week,7)};
    case 'last-week':return {start:shiftDay(week,-7),end:week};
    case 'last7':return {start:shiftDay(today,-6),end:shiftDay(today,1)};
    case 'this-month':return {start:monthStart(today),end:monthStart(today,1)};
    case 'last-month':return {start:monthStart(today,-1),end:monthStart(today)};
    case 'last30':return {start:shiftDay(today,-29),end:shiftDay(today,1)};
    case 'this-quarter':return {start:quarter,end:monthStart(quarter,3)};
    case 'last-quarter':return {start:monthStart(quarter,-3),end:quarter};
    case 'this-year':return {start:yearStart(today),end:yearStart(today,1)};
    case 'last-year':return {start:yearStart(today,-1),end:yearStart(today)};
    case 'custom':return custom;
    default:throw new Error('Khoảng ngày không hợp lệ.');
  }
}
function activeInvoiceRange(){return invoiceRange(selectedDatePreset,vietnamToday(),customInvoiceRange);}
function dateLabelVN(value){return value.split('-').reverse().join('/');}
function syncDateLabel(){
  const range=activeInvoiceRange();
  dateLabel.textContent=range?dateLabelVN(range.start)+' – '+dateLabelVN(shiftDay(range.end,-1)):'';
}
function reloadForDate(){CURRENT_PAGE=1;syncDateLabel();void loadOrders();}
datePreset.addEventListener('change',()=>{
  const preset=datePreset.value;
  dateCustom.hidden=preset!=='custom';
  if(preset==='custom'){
    const prev=activeInvoiceRange(), today=vietnamToday();
    dateFrom.value=prev?.start||today;
    dateTo.value=prev?shiftDay(prev.end,-1):today;
    dateLabel.textContent='Chọn ngày rồi bấm Áp dụng.';
    return;
  }
  selectedDatePreset=preset;reloadForDate();
});
dateApply.addEventListener('click',()=>{
  const from=dateFrom.value,to=dateTo.value;
  if(!validDateKey(from)||!validDateKey(to)||from>to){showSlide('Chọn khoảng ngày hợp lệ.','warn');return;}
  customInvoiceRange={start:from,end:shiftDay(to,1)};selectedDatePreset='custom';reloadForDate();
});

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
  if(!ordersScannerScope||ordersScannerFilter.disabled)return false;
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

const SHORT_ORDER_STATUS={'16':'Đã kiểm','17':'Đang giao','18':'Đã giao'};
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
// Chỉ cache danh mục người quét; nhân viên đang đăng nhập vẫn được xác minh khi mở form.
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
    scope.catalogStarted=false;
    console.warn('Không tải được danh mục người quét:',error);
    // Mọi tài khoản đang hoạt động vẫn xem được tất cả đơn; danh mục có thể nạp lại.
    if(ordersWrap?.style.display==='block')showSlide('CHƯA TẢI ĐƯỢC DANH SÁCH NGƯỜI QUÉT — BẤM LÀM MỚI ĐỂ THỬ LẠI','warn');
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
    const {data:staff,error:staffError}=await supa.from('kv_nhan_vien')
      .select('ma_nv,id_nv').eq('ma_nv',maNv).eq('hoat_dong',true).limit(2);
    if(staffError)throw staffError;
    if(staff?.length!==1)throw new Error('Không xác định được nhân viên đang hoạt động.');
    // Giữ ownId chỉ để kiểm tra quyền xác nhận giao thành công, không dùng để giới hạn bộ lọc xem.
    const ownId=safeTrim(staff[0].id_nv);
    if(currentEmployee()!==maNv)throw new Error('Tài khoản đã thay đổi, mở lại danh sách.');
    const scope={maNv,ownId,allowed:new Set()};
    ordersScannerScope=scope;
    ordersScannerFilter.hidden=false;ordersScannerFilter.disabled=false;
    if(scannerCatalogCache?.maNv===maNv&&Date.now()-scannerCatalogCache.at<SCANNER_CATALOG_TTL_MS){scope.catalogStarted=true;void populateScannerOptions(scope);}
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
  const params={order:`${ORDERS_DATE_COL}.desc.nullslast,id.desc`,limit,offset,or:`(${NON_COD_FILTER})`};
  if(status && !Object.prototype.hasOwnProperty.call(SHORT_ORDER_STATUS,status))throw new Error('Trạng thái lọc không hợp lệ.');
  if(status)params.id_trang_thai=`eq.${status}`;
  const scanner=safeTrim(selected);
  if(scanner&&!scope.allowed.has(scanner))throw new Error('Người quét không hợp lệ.');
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
    // Giữ nguyên điều kiện AND về người quét được chọn khi lọc Tất cả trạng thái.
    params.and=params.and?`(${params.and.slice(1,-1)},${searchOr})`:`(${searchOr})`;
  }
  const range=activeInvoiceRange();
  if(range){
    const dates=`ngay.gte."${range.start}T00:00:00+07:00",ngay.lt."${range.end}T00:00:00+07:00"`;
    params.and=params.and?`(${params.and.slice(1,-1)},${dates})`:`(${dates})`;
  }
  return params;
}
async function setDefaultStatusFilter(){
  if(!statusFilter)return;
  await loadStatusCatalog();
  statusFilter.replaceChildren(new Option('Tất cả',''));
  for(const id of ['16','17','18'])if(statusCatalog.has(id))statusFilter.add(new Option(SHORT_ORDER_STATUS[id],id));
  if(![...statusFilter.options].some(o=>o.value==='17'))throw new Error('Thiếu trạng thái Đang giao hàng (17).');
  statusFilter.value='17';
  setOrdersFilterCount(null,true);
}
ordersRefreshButton?.addEventListener('click',e=>{
  e.preventDefault();e.stopPropagation();
  if(initFailed){location.reload();return;}
  if(ordersOpening||!ordersSheetVisible()||ordersRefreshButton.disabled)return;
  if(savingDelivery){requestOrdersRefresh();return;}
  closeScannerPicker();
  // Giữ nguyên trang, từ khóa và bộ lọc; tải lại dữ liệu chính và số đơn còn phải giao.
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
// Tra tọa độ hồ sơ theo mã khách, kể cả đơn chưa có lượt check-in.
function escapeOrderText(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
function orderCoord(v){if(v==null || (typeof v!=='string'&&typeof v!=='number') || String(v).trim()==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;}
function mapRowValid(r){const lat=orderCoord(r.lat),lng=orderCoord(r.lng);return lat!==null&&lng!==null&&lat>=7&&lat<=25&&lng>=100&&lng<=112;}
async function loadMappableCustomers(rows,signal){
  const codes=[...new Set(rows.map(r=>safeTrim(r.ma_kh)).filter(Boolean))];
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
function ordersSheetVisible(){return !!authenticatedEmployee&&!document.hidden&&!ordersOpening;}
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
    syncDateLabel();
    const search=safeTrim(ordersSearch?.value),status=safeTrim(statusFilter.value),scanner=ordersScannerFilter.value;
    const fields='id,ma_hd,ma_kh,ten_kh,dien_thoai,dia_chi,id_trang_thai,tong_tien,ngay,nv_quet,ngay_trang_thai,id_nhan_vien,id_trang_thai_giao_hang,ma_vd,id_trang_thai_don_hang';
    const readPage=()=>sbSelectWithCount(ORDERS_READ_VIEW,buildOrdersParams(scope,status,(CURRENT_PAGE-1)*PAGE_SIZE,PAGE_SIZE,scanner,search),fields,signal);
    let {rows,total}=await readPage();
    if(!isCurrent())return;
    let pages=Math.max(1,Math.ceil((typeof total==='number'?total:(rows?.length||0))/PAGE_SIZE));
    if(CURRENT_PAGE>pages){CURRENT_PAGE=pages;({rows,total}=await readPage());if(!isCurrent())return;}
    rows=rows||[];
    TOTAL_ITEMS=typeof total==='number'?total:rows.length;
    setOrdersFilterCount(total);
    TOTAL_PAGES=Math.max(1,Math.ceil(TOTAL_ITEMS/PAGE_SIZE));
    if(PAGING.info)PAGING.info.textContent=`Trang ${CURRENT_PAGE}/${TOTAL_PAGES}`;
    PAGING.prev.disabled=CURRENT_PAGE<=1;
    PAGING.next.disabled=CURRENT_PAGE>=TOTAL_PAGES;
    // Để truy vấn danh mục lịch sử không cạnh tranh với lần tải trang đầu.
    if(!scope.catalogStarted){scope.catalogStarted=true;void populateScannerOptions(scope);}
    // Dữ liệu chính hiển thị ngay. Dữ liệu phụ tải song song, không chặn lần mở form.
    // Lượt nền giữ DOM hiện tại đến khi có bộ dữ liệu mới đầy đủ, tránh mất icon bản đồ và số đếm.
    if(!background)renderOrders(rows,new Map(),new Map(),new Map(),false);
    const [mapResult,contactResult,countResult]=await Promise.allSettled([
      loadMappableCustomers(rows,signal),loadCustomerContacts(rows,signal),loadCustomerPendingCounts(rows.filter(isPendingNonCodOrder),signal)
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
    if(!background){if(ordersList)ordersList.textContent='Không tải được dữ liệu. Bấm làm mới để thử lại.';if(ordersEmpty)ordersEmpty.style.display='none';}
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
    showSlide(ma+' — GIAO THÀNH CÔNG','ok');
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
    else {showSlide(msg,'err',5500);}
    if(!completed)requestOrdersRefresh();
  }finally{
    savingDelivery=false;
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
    div.className='order';
    div.dataset.stage=isDeliveredOrder(r)?'done':(['2','17'].includes(safeTrim(r.id_trang_thai))?'shipping':'other');
    div.dataset.kh=ma_kh;div.dataset.hasLocation=hasLocation?'1':'0';
    div.innerHTML=`
      <div class="row1">
        <div class="order-invoice-group">
          <span class="invoice-code-wrap">
            ${hasLocation?`<a href="${escapeOrderText(mapUrl)}" target="_blank" rel="noopener noreferrer" class="map-link order-map-pin" title="Mở Google Maps" aria-label="Mở vị trí giao hàng ${escapeOrderText(ma)} trên Google Maps" data-kh="${escapeOrderText(ma_kh)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></a>`:''}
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
        <span class="order-customer">${showPendingCount(r,pendingCounts.get(ma_kh)??0)?`<button type="button" class="order-pending-count" data-ma-kh="${escapeOrderText(ma_kh)}" data-pending-count="${pendingCounts.get(ma_kh)}" aria-haspopup="dialog" aria-controls="deliveryPendingDialog" title="Xem các đơn chưa giao của khách hàng">(${pendingCounts.get(ma_kh)} đơn)</button> `:''}${escapeOrderText(r.ten_kh||'')}</span>
        <span class="order-phone">${renderOrderPhone(resolveOrderPhone(r,contacts))}</span>
      </div>
      <div class="row3" style="justify-content:flex-start">
        <span class="order-address">Địa chỉ: ${escapeOrderText(resolveOrderAddress(r,contacts)||'Chưa có địa chỉ')}</span>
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

const embedDialog=$('#deliveryEmbedDialog'),embedFrame=$('#deliveryEmbedFrame');
function openEmbed(title,url){
  $('#deliveryEmbedTitle').textContent=title;
  embedFrame.src=url;
  if(!embedDialog.open)embedDialog.showModal();
}
$('#deliveryEmbedClose').addEventListener('click',()=>embedDialog.close());
embedDialog.addEventListener('close',()=>{embedFrame.src='about:blank';});
window.__openCheckinByMaKh=(maKh,maHd)=>openEmbed('Check-in giao thành công','./checkin.html?'+new URLSearchParams({ma_kh:maKh,ma_hd:maHd}));
window.__openCheckinByMaHd=async maHd=>{
  try{
    const rows=await sbSelect(TABLE_DON,{ma_hd:'eq.'+maHd,limit:2},'ma_kh');
    if(rows.length!==1||!safeTrim(rows[0].ma_kh)){showSlide('Không tìm thấy mã khách.','warn');return;}
    window.__openCheckinByMaKh(rows[0].ma_kh,maHd);
  }catch(e){showSlide('Lỗi mở check-in: '+e.message,'err');}
};
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==embedFrame.contentWindow)return;
  if(e.data?.type==='CHECKIN_GIAO_HANG_THANH_CONG'){if(embedDialog.open)embedDialog.close();requestOrdersRefresh();}
});
$('#ordersMapLink').addEventListener('click',async e=>{
  e.preventDefault();
  try{
    if(ordersOpening){showSlide('Đang tải danh sách.','info');return;}
    if(ordersActiveTask)await ordersActiveTask;
    currentEmployee();
    if(!ordersLoaded){showSlide('Chưa tải xong danh sách đơn hàng.','warn');return;}
    const ids=[...new Set([...ordersList.querySelectorAll('.order[data-has-location="1"]')].map(el=>safeTrim(el.dataset.kh)).filter(Boolean))];
    if(!ids.length){showSlide('Không có khách hàng có vị trí hợp lệ.','warn');return;}
    openEmbed('Bản đồ giao hàng','./map_tuyen.html?'+new URLSearchParams({ids:ids.join(',')}));
  }catch(e){showSlide('Lỗi mở bản đồ: '+e.message,'err');}
});


let ch=null;
async function startDeliveryPage(){
  try{
    await supabaseReady;
    ensurePaginationUI();
    PAGING.prev.disabled=true;PAGING.next.disabled=true;PAGING.sizeSel.disabled=true;
    await Promise.all([setDefaultStatusFilter(),prepareOrdersScanner(true)]);
    ordersOpening=false;
    ordersSearch.disabled=false;statusFilter.disabled=false;datePreset.disabled=false;
    PAGING.sizeSel.disabled=false;
    void loadOrders();
    ch=supa.channel('rt-check-giao-hang')
      .on('postgres_changes',{event:'*',schema:'public',table:TABLE_DON},requestOrdersRefresh)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'giao_hang'},requestOrdersRefresh)
      .subscribe();
  }catch(e){
    initFailed=true;ordersOpening=false;setOrdersRefreshBusy(false);
    ordersList.textContent='Không tải được danh sách. Bấm làm mới để thử lại.';
    showSlide(e.message||String(e),'err');
  }
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){clearTimeout(ordersRefreshTimer);ordersRefreshTimer=null;return;}
  if(!ordersOpening&&!initFailed)requestOrdersRefresh();
});
window.addEventListener('online',requestOrdersRefresh);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
window.addEventListener('pagehide',()=>{cancelOrdersLoad();detailAbort?.abort();if(ch)supa.removeChannel(ch);});
void startDeliveryPage();

