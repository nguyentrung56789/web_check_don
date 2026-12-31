
/* ===== CONFIG ===== */
const CFG_CACHE_KEY='cod_cfg_cache_v2';
const EMP_TABLE='kv_nhan_vien';
const EMP_NAME_COL='ten_nv';
// Mã trạng thái kiểm đơn nội bộ.
const STATUS_CHECKED='16';
let EMP_ID_COL=null;
let loadedOrderId=null;

/* ===== Helpers ===== */
const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
function getParam(n){return new URLSearchParams(location.search).get(n)||''}
function money(v){try{return Number(v).toLocaleString('vi-VN')}catch{return v??''}}
function setSBState(ok,msg){
  const el=document.getElementById('state');
  el.textContent=String(msg || '');
  el.style.color=ok?'var(--ok)':'var(--muted)';
  el.setAttribute('role','status');
}

/* ===== Supabase client ===== */
let _supa=null;
async function getClient(){
  if(_supa) return _supa;
  const cfg=await loadConfig();
  _supa=window.supabase.createClient(cfg.url,cfg.key);
  return _supa;
}

/* ===== Tải INTERNAL KEY ===== */
async function ensureInternalKeyLoaded() {
  if (typeof window.getInternalKey === 'function') return window.getInternalKey() || '';
  await new Promise((resolve)=> {
    const s=document.createElement('script');
    s.src='./js/internal_key.js';
    s.onload=resolve;
    s.onerror=resolve;
    document.head.appendChild(s);
  });
  return (typeof window.getInternalKey === 'function') ? (window.getInternalKey() || '') : '';
}

/* ===== load config ===== */
async function loadConfig(){
  try{
    const INTERNAL_KEY = await ensureInternalKeyLoaded();
    const r = await fetch('/api/getConfig', {
      headers: { 'x-internal-key': INTERNAL_KEY || '' },
      cache: 'no-store'
    });
    if (r.ok) {
      const { url, anon } = await r.json();
      if (url && anon) {
        const cfg = { url, key: anon };
        localStorage.setItem(CFG_CACHE_KEY, JSON.stringify(cfg));
        return cfg;
      }
    }
  }catch(_){}

  try{
    const raw = localStorage.getItem(CFG_CACHE_KEY);
    if (raw) return JSON.parse(raw);
  }catch(_){}

  const byJs = await new Promise(res=>{
    let done=false;
    const s=document.createElement('script');
    s.src='cod_config.js';
    s.onload=()=>{done=true;res(window.COD_CONFIG||null)};
    s.onerror=()=>res(null);
    setTimeout(()=>{if(!done)res(window.COD_CONFIG||null)},300);
    document.head.appendChild(s);
  });

  if (byJs && byJs.url && (byJs.key || byJs.anon)) {
    const cfg = { url: byJs.url, key: byJs.key || byJs.anon };
    localStorage.setItem(CFG_CACHE_KEY, JSON.stringify(cfg));
    return cfg;
  }

  try{
    const r=await fetch('cod_config.json',{cache:'no-store'});
    if(r.ok){
      const j=await r.json();
      if (j.url && (j.key || j.anon)) {
        const cfg = { url: j.url, key: j.key || j.anon };
        localStorage.setItem(CFG_CACHE_KEY, JSON.stringify(cfg));
        return cfg;
      }
    }
  }catch(_){}

  throw new Error('Không lấy được cấu hình Supabase từ /api/getConfig và không tìm thấy fallback.');
}

/* ===== Lấy nhân viên ===== */
async function fillEmployees(){
  const supa=await getClient();
  const dl=document.getElementById('nvList');
  const candidates=['id','id_nv','ma_nv'];
  let data=null, idCol=null;

  for(const col of candidates){
    try{
      const r=await supa.from(EMP_TABLE).select(`${col}, ${EMP_NAME_COL}`).order(EMP_NAME_COL,{ascending:true}).limit(2000);
      if(!r.error && Array.isArray(r.data)){
        data=r.data;
        idCol=col;
        break;
      }
    }catch(_){}
  }

  if(!data){
    const r=await supa.from(EMP_TABLE).select(EMP_NAME_COL).order(EMP_NAME_COL,{ascending:true}).limit(2000);
    data=r.data||[];
    idCol=null;
  }

  EMP_ID_COL=idCol;
  dl.innerHTML=(data||[]).map(r=>{
    const name=(r?.[EMP_NAME_COL]??'').toString().trim();
    const id=idCol ? (r?.[idCol]??'') : '';
    const attrId=id ? ` data-id="${esc(id)}"` : '';
    return `<option value="${esc(name)}"${attrId}></option>`;
  }).join('');
}

function getEmpIdByName(name){
  const dl=document.getElementById('nvList');
  const opt=[...dl.options].find(o=>o.value===name);
  return opt?.dataset?.id || '';
}

/* ===== Prefill NV xác nhận từ URL ===== */
const NV_XN_FROM_PARENT=(getParam('nv_xn') || '').trim();
function prefillNhanVienXacNhanFromParent(){
  if(!NV_XN_FROM_PARENT) return;
  const ip=document.getElementById('nvConfirm');
  if(!ip) return;

  ip.value=NV_XN_FROM_PARENT;
  ip.dispatchEvent(new Event('input',{bubbles:true}));
  ip.readOnly=true;
  ip.removeAttribute('list');
  ip.setAttribute('aria-readonly','true');
  ip.classList.add('locked');
  ip.title='Tên NV được gán từ tham số URL';
}

/* ===== UI phụ ===== */
function setupScanFocus(){
  const scan=document.getElementById('scanMH');
  const add=()=>scan.classList.add('scan-focus');
  const rm=()=>scan.classList.remove('scan-focus');
  scan.addEventListener('focus',add);
  scan.addEventListener('blur',rm);
  setTimeout(()=>{
    scan.focus();
    add();
  },0);
}

function updateButtonsState(){
  const rows=[...document.querySelectorAll('#ctBody tr[data-ma]')];
  const allMatch=rows.length>0 && rows.every(tr=>{
    const qty=Number(tr.dataset.qty)||0;
    const kiem=Number(tr.querySelector('.kiem-input').value)||0;
    return kiem===qty;
  });
  document.getElementById('btnConfirm').disabled=IS_SUBMITTING||!allMatch;
  document.getElementById('btnShip').disabled=IS_SUBMITTING||!allMatch;
}

function decorateRow(tr, qty, kiem){
  tr.classList.remove('done','over');
  const tick=tr.querySelector('.kiem-tick');

  if(kiem>qty){
    tr.classList.add('over');
    tick.textContent='';
  }else if(kiem===qty){
    tr.classList.add('done');
    tick.textContent='✓';
  }else{
    tick.textContent='';
  }
}

/* chỉ hiện tăng giảm khi giá trị > 0 */
function updateSpinByValue(tr){
  const inp = tr.querySelector('.kiem-input');
  const v = Math.max(0, Number(inp?.value || 0));
  const canEdit = v >= 1;

  tr.classList.toggle('show-spin', canEdit);

  if(inp){
    inp.readOnly = !canEdit;
    inp.tabIndex = canEdit ? 0 : -1;
    inp.setAttribute('aria-readonly', String(!canEdit));
    inp.title = canEdit ? '' : 'Dòng có kiểm hàng = 0 chỉ tăng bằng quét mã';
  }
}

function bumpInputValue(inp, step=1){
  const current=Math.max(0, Number(inp.value || 0));
  inp.value=current + step;
  inp.dispatchEvent(new Event('input',{bubbles:true}));
}

/* ===== Load header ===== */
async function loadOrderInfo(){
  const supa=await getClient();
  const ma_hd=getParam('ma_hd').trim();
  document.getElementById('v_mahd').textContent=ma_hd||'—';

  if(!ma_hd){
    setSBState(false,'thiếu ma_hd trên URL');
    return;
  }

  try{
    const {data,error}=await supa.from('don_hang')
      .select('id,ma_hd,ten_kh,dia_chi,tong_tien,dien_thoai')
      .eq('ma_hd',ma_hd).or('status.is.null,status.neq.2')
      .maybeSingle();

    if(error) throw error;
    if(!data){
      setSBState(false,'Không tìm thấy hóa đơn hợp lệ (có thể đã hủy).');
      return;
    }

    if(data.id==null) throw new Error('Hóa đơn chưa có ID.');
    loadedOrderId=data.id;
    document.getElementById('v_tenkh').textContent=data.ten_kh||'—';
    document.getElementById('v_dthoai').textContent=data.dien_thoai||'—';
    document.getElementById('v_dc').textContent=data.dia_chi||'—';
    document.getElementById('v_tong').textContent=data.tong_tien!=null?money(data.tong_tien):'—';
    setSBState(true,'sẵn sàng');
    return true;
  }catch(e){
    setSBState(false,e.message||e);
  }
}

/* ===== Load chi tiết ===== */
async function loadOrderLines(){
  const supa=await getClient();
  const ma_hd=getParam('ma_hd').trim();
  const tb=document.getElementById('ctBody');

  if(!ma_hd){
    tb.innerHTML='<tr><td colspan="6" class="muted">thiếu mã hóa đơn.</td></tr>';
    return;
  }

  try{
    if(loadedOrderId==null) throw new Error('Không xác định được ID hóa đơn.');
    const {data,error}=await supa
      .from('sql_don_hang_chi_tiet')
      .select('ma_h,ten_h,don_gia,so_luong,so_luong_kiem,thanh_tien')
      .eq('id_hd',loadedOrderId)
      .order('ma_h',{ascending:true});

    if(error) throw error;

    if(!data || !data.length){
      tb.innerHTML='<tr><td colspan="6" class="muted">không có chi tiết.</td></tr>';
      return;
    }

    let sumQty=0, sumAmt=0, sumKiem=0;

    tb.innerHTML=data.map(r=>{
      const qty=Number(r.so_luong)||0;
      const kiem=Number(r.so_luong_kiem)||0;
      const amt=Number(r.thanh_tien)||0;

      sumQty+=qty;
      sumAmt+=amt;
      sumKiem+=kiem;

      return `
        <tr data-ma="${esc(r.ma_h||'')}" data-qty="${qty}">
          <td><span class="ma-copy-wrap"><span>${esc(r.ma_h||'')}</span><button type="button" class="clip-btn btn-copy-ma" title="Sao chép mã hàng" aria-label="Sao chép mã hàng"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button></span></td>
          <td>${esc(r.ten_h||'')}</td>
          <td class="right">${r.don_gia!=null?money(r.don_gia):''}</td>
          <td class="right">${qty}</td>
          <td class="right">
            <div class="kiem-wrap">
              <input class="kiem-input" type="number" min="0" inputmode="numeric" value="${kiem}" />
              <span class="kiem-tick"></span>
            </div>
          </td>
          <td class="right">${amt?money(amt):''}</td>
        </tr>`;
    }).join('');

    document.getElementById('sumSL').textContent=sumQty;
    document.getElementById('sumKiem').textContent=sumKiem;
    document.getElementById('sumTien').textContent=money(sumAmt);

    const rows=[...tb.querySelectorAll('tr[data-ma]')];

    function recalc(){
      let sK=0;

      rows.forEach(tr=>{
        const qty=Number(tr.dataset.qty)||0;
        const inp=tr.querySelector('.kiem-input');
        const v=Math.max(0, Number(inp.value || 0));

        inp.value=v;
        sK+=v;

        decorateRow(tr, qty, v);
        updateSpinByValue(tr);
      });

      document.getElementById('sumKiem').textContent=sK;
      updateButtonsState();
    }

    rows.forEach(tr=>{
      const qty=Number(tr.dataset.qty)||0;
      const inp=tr.querySelector('.kiem-input');

      decorateRow(tr, qty, Number(inp.value || 0));
      updateSpinByValue(tr);

      inp.addEventListener('input', recalc);

      inp.addEventListener('keydown', (e)=>{
        if(e.key === 'Enter'){
          e.preventDefault();
          const scan=document.getElementById('scanMH');
          scan.value='';
          scan.focus();
        }
      });
    });

    updateButtonsState();
  }catch(e){
    tb.innerHTML=`<tr><td colspan="6" class="muted">lỗi: ${esc(e.message||e)}</td></tr>`;
  }
}

/* ===== Gom kiểm tra ===== */
function collectStates(){
  const rows=[...document.querySelectorAll('#ctBody tr[data-ma]')];
  return rows.map(tr=>({
    ma:tr.dataset.ma,
    qty:Number(tr.dataset.qty)||0,
    kiem:Number(tr.querySelector('.kiem-input').value)||0,
    el:tr
  }));
}

function ensureAllMatched(states){
  const bad=states.filter(s=>s.kiem!==s.qty);
  const over=states.filter(s=>s.kiem>s.qty);
  return {
    badCount:bad.length,
    overCount:over.length,
    firstBadEl:bad[0]?.el
  };
}

/* ===== Ghi DB: sử dụng mã trạng thái và lịch sử quét ===== */
function nowVNHistory(){
  return new Date(Date.now()+7*3600000).toISOString().slice(0,-1);
}
async function getLoggedEmployee(supa){
  let ma='';
  for(const [storage,key] of [[sessionStorage,'nv_ctx'],[localStorage,'nv']]){
    try{ma=String(JSON.parse(storage.getItem(key)||'{}').ma_nv??'').trim();}catch(_){}
    if(ma) break;
  }
  if(!ma) throw new Error('Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.');
  const {data,error}=await supa.from(EMP_TABLE).select('id_nv,ten_nv')
    .eq('ma_nv',ma).eq('hoat_dong',true).limit(2);
  if(error) throw error;
  if(data?.length!==1 || data[0].id_nv==null || String(data[0].id_nv).trim()==='')
    throw new Error('Không xác định được id_nv của nhân viên đăng nhập.');
  return {id:String(data[0].id_nv),name:String(data[0].ten_nv||'')};
}
function describeCheckStatus(value){
  const code=value==null?'NULL':String(value).trim();
  const names={'1':'Chờ xử lý','2':'Đang giao hàng','3':'Giao thành công','4':'Đang chuyển hoàn','5':'Đã chuyển hoàn','6':'Đã hủy','7':'Đang lấy hàng','8':'Chờ lấy lại','9':'Đã lấy hàng','10':'Chờ giao lại','11':'Chờ chuyển hàng','12':'Chờ chuyển hoàn lại','15':'Đã kiểm tra','16':'Đã kiểm đơn','17':'Đang giao hàng','18':'Giao thành công','19':'Đã chuyển hoàn','20':'Đã hủy','21':'Đã đóng hàng','22':'Đã in'};
  return Object.hasOwn(names,code)?`${names[code]} (ID ${code})`:(code===''?'Giá trị rỗng':`ID ${code}`);
}
function rejectConfirmation(message){
  alert(message);
  throw new Error(message);
}
async function writeUpdates(states,nvConfirmName,nvShipName){
  const supa=await getClient();
  const ma_hd=getParam('ma_hd').trim();
  const employee=await getLoggedEmployee(supa);
  if(!ma_hd || !states.length || states.some(s=>s.qty!==s.kiem))
    throw new Error('Thông tin kiểm hàng chưa hợp lệ.');
  if(new Set(states.map(s=>s.ma)).size!==states.length)
    throw new Error('Có mã hàng trùng trong chi tiết. Cần kiểm tra trước khi lưu.');
  // Kiểm tra điều kiện nghiệp vụ trước khi ghi bất kỳ dữ liệu nào.
  const {data:order,error:orderError}=await supa.from('don_hang')
    .select('id,ma_vd,id_trang_thai').eq('ma_hd',ma_hd).or('status.is.null,status.neq.2').maybeSingle();
  if(orderError) throw orderError;
  if(!order) throw new Error('Hóa đơn không còn hợp lệ hoặc đã hủy.');
  if(loadedOrderId==null || String(order.id)!==String(loadedOrderId)) throw new Error('ID hóa đơn đã thay đổi. Vui lòng mở lại đơn.');
  const hasMaVD=String(order.ma_vd??'').trim()!=='';
  if(hasMaVD){
    // Sắp xếp toàn bộ lịch sử theo ngày giờ từ cũ nhất đến mới nhất.
    const {data:allHistory,error:allowedError,count:historyCount}=await supa.from('giao_hang')
      .select('id_trang_thai,ngay_trang_thai',{count:'exact'}).eq('ma_hd',ma_hd)
      .order('ngay_trang_thai',{ascending:true,nullsFirst:false});
    if(allowedError) rejectConfirmation('Không kiểm tra được lịch sử giao hàng: '+allowedError.message);
    const allowedStatuses=['NULL','1','7','8','22'];
    if(!Array.isArray(allHistory)) rejectConfirmation('Không đọc được dữ liệu lịch sử giao hàng. Vui lòng thử lại!');
    if(historyCount!==allHistory.length) rejectConfirmation('Chưa đọc đủ lịch sử giao hàng. Vui lòng kiểm tra lại!');
    if(allHistory.length===0){
      // Chưa có lịch sử: kiểm tra trạng thái hiện tại của đơn hàng.
      const currentStatus=order.id_trang_thai===null?'NULL':String(order.id_trang_thai).trim();
      if(!allowedStatuses.includes(currentStatus)){
        rejectConfirmation('Không được phép xác nhận kiểm đơn! Đơn chưa có lịch sử giao hàng và đang có trạng thái: '+describeCheckStatus(order.id_trang_thai)+'. Chỉ cho phép NULL, 1, 7, 8, 22.');
      }
    }else{
      const statusOf=h=>h.id_trang_thai==null?'NULL':String(h.id_trang_thai).trim();
      const first=allHistory[0];
      const later=allHistory.slice(1);
      // Chỉ bỏ qua đúng một trạng thái 6 nếu chính nó có ngày giờ nhỏ nhất,
      // không trùng thời điểm với dòng khác và có trạng thái 1/7/8 sau đó.
      // Không bỏ qua nếu thiếu ngày giờ hoặc xuất hiện bất kỳ trạng thái cấm nào khác.
      const ignoreFirstCancelled=
        statusOf(first)==='6' &&
        Boolean(first.ngay_trang_thai) &&
        later.every(h=>Boolean(h.ngay_trang_thai) && h.ngay_trang_thai!==first.ngay_trang_thai && allowedStatuses.includes(statusOf(h))) &&
        later.some(h=>['1','7','8'].includes(statusOf(h)));
      const historyToCheck=ignoreFirstCancelled?later:allHistory;
      const invalid=[...new Set(historyToCheck.map(statusOf).filter(id=>!allowedStatuses.includes(id)))];
      if(invalid.length) rejectConfirmation('Không được phép xác nhận kiểm đơn! Lịch sử giao hàng có trạng thái không hợp lệ: '+invalid.map(describeCheckStatus).join(', ')+'. Chỉ bỏ qua ID 6 nếu có ngày giờ nhỏ nhất và có trạng thái 1, 7 hoặc 8 sau đó; các trạng thái còn lại phải hợp lệ.');
    }
  }else if(order.id_trang_thai!==null && !['1','22'].includes(String(order.id_trang_thai).trim())){
    // Đơn không có mã vận đơn được kiểm khi trạng thái là NULL, 1 hoặc 22 (Đã in).
    rejectConfirmation('Không được phép xác nhận kiểm đơn! Đơn không có mã vận đơn đã có trạng thái: '+describeCheckStatus(order.id_trang_thai)+'. Chỉ cho phép khi id_trang_thai là NULL, 1 hoặc 22.');
  }
  // Kiểm tra đúng lịch sử 16, không dùng trạng thái giao hàng mới nhất.
  const {data:history,error:historyError}=await supa.from('giao_hang')
    .select('ma_hd').eq('ma_hd',ma_hd).eq('id_trang_thai',STATUS_CHECKED).limit(1);
  if(historyError) throw historyError;
  const lineResults=await Promise.all(states.map(s=>
    supa.from('don_hang_chitiet').update({so_luong_kiem:s.kiem})
      .eq('id_hd',order.id).eq('ma_h',s.ma).select('id_hd,ma_h')
  ));
  for(const r of lineResults){if(r.error) throw r.error; if(r.data?.length!==1) throw new Error('Không xác nhận được cập nhật đúng một dòng hàng.');}
  const upd={id_trang_thai:STATUS_CHECKED};
  // Giữ chức năng phân công giao hàng riêng, nếu đã chọn nhân viên.
  if(nvShipName) upd.nv_giao_hang=nvShipName;
  let updateOrder=supa.from('don_hang').update(upd).eq('id',order.id).or('status.is.null,status.neq.2');
  // Không ghi đè nếu trạng thái hoặc mã vận đơn thay đổi trong lúc xác nhận.
  updateOrder=order.id_trang_thai===null?updateOrder.is('id_trang_thai',null):updateOrder.eq('id_trang_thai',order.id_trang_thai);
  updateOrder=order.ma_vd===null?updateOrder.is('ma_vd',null):updateOrder.eq('ma_vd',order.ma_vd);
  const {data,error}=await updateOrder.select('ma_hd,id_trang_thai');
  if(error) throw error;
  if(data?.length!==1 || String(data[0].id_trang_thai)!==STATUS_CHECKED) throw new Error('Chưa xác nhận được cập nhật trạng thái 16. Đơn đã thay đổi hoặc không có quyền cập nhật.');
  // Ghi lịch sử mã 16 nếu chưa có, kể cả đơn lưu dở ở mã 01.
  if(!history?.length){
    const {error:logError}=await supa.from('giao_hang').insert({
      ma_hd,id_trang_thai:STATUS_CHECKED,ngay_trang_thai:nowVNHistory(),id_nhan_vien:employee.id
    });
    if(logError && logError.code!=='23505'){
      console.error('[giao_hang INSERT]',logError);
      throw new Error('Đã lưu trạng thái đơn nhưng chưa lưu lịch sử kiểm đơn. '+(logError.code==='42501'?'Kiểm tra RLS cho mã 16.':(logError.message||'Vui lòng kiểm tra lại và thử xác nhận.')));
    }
  }
  // Kiểm chứng lịch sử đã tồn tại trước khi báo thành công.
  const {data:verified,error:verifyError}=await supa.from('giao_hang')
    .select('ma_hd,id_trang_thai').eq('ma_hd',ma_hd).eq('id_trang_thai',STATUS_CHECKED).limit(1);
  if(verifyError) throw verifyError;
  if(!verified?.length) throw new Error('Chưa đọc được lịch sử kiểm đơn. Kiểm tra quyền SELECT của giao_hang.');
  return employee;
}

/* ===== Đóng form ===== */
function closeChildForm(){
  try { window.onbeforeunload = null; } catch(_){}
  try{ window.close(); }catch(_){}
  try{ window.open('','_self'); window.close(); }catch(_){}
  try{ location.replace('about:blank'); }catch(_){}
}

/* ===== Webhook ngầm ===== */
function callWebhookSilent(params){
  const base='https://dhsybbqoe.datadex.vn/webhook/xac-nhan-don-hang';
  const url = `${base}?` + new URLSearchParams(params).toString();

  try{
    fetch(url,{method:'GET',mode:'no-cors',keepalive:true}).catch(()=>{});
  }catch(_){}
}

/* ===== Bind UI ===== */
let IS_SUBMITTING = false;
let SHIP_REQUESTED = false;

/* ===== Clipboard ===== */
async function copyMaHang(code){
  if(navigator.clipboard && window.isSecureContext){
    try{await navigator.clipboard.writeText(code);return;}catch(_){}
  }
  // Fallback cho trình duyệt không hỗ trợ Clipboard API.
  const el=document.createElement('textarea');
  el.value=code;
  el.setAttribute('readonly','');
  el.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none';
  const previous=document.activeElement;
  document.body.appendChild(el);
  try{
    el.focus();el.select();el.setSelectionRange(0,el.value.length);
    if(!document.execCommand('copy')) throw new Error('Không sao chép được mã hàng.');
  }finally{
    el.remove();
    previous?.focus?.({preventScroll:true});
  }
}

function bindItemsUI(){
  const scan=document.getElementById('scanMH');
  const search=document.getElementById('searchMH');

  // Sao chép đúng mã của dòng được bấm, không thay đổi số lượng kiểm.
  document.getElementById('ctBody').addEventListener('click',async e=>{
    const btn=e.target.closest('.btn-copy-ma');
    if(!btn) return;
    const code=btn.closest('tr[data-ma]')?.dataset.ma||'';
    if(!code) return;
    try{
      await copyMaHang(code);
      btn.classList.add('copied');
      setSBState(true,`Đã sao chép mã hàng: ${code}`);
      setTimeout(()=>btn.classList.remove('copied'),900);
    }catch(_){setSBState(false,'Không sao chép được. Vui lòng sao chép mã hàng thủ công.');}
  });

  // Dán vào ô quét; giữ nguyên quy trình nhấn Enter để cộng kiểm hàng.
  document.getElementById('btnPasteMH').addEventListener('click',async ()=>{
    try{
      if(!navigator.clipboard?.readText || !window.isSecureContext) throw new Error('Clipboard không khả dụng');
      const code=(await navigator.clipboard.readText()).trim();
      if(!code){setSBState(false,'Bộ nhớ tạm đang trống.');scan.focus();return;}
      scan.value=code;
      scan.focus({preventScroll:true});
      scan.setSelectionRange(code.length,code.length);
      setSBState(true,'Đã dán mã hàng. Nhấn Enter để kiểm hàng.');
    }catch(_){
      scan.focus({preventScroll:true});scan.select();
      setSBState(false,'Trình duyệt không cho đọc bộ nhớ tạm. Hãy nhấn Ctrl+V hoặc giữ ô quét rồi chọn Dán.');
    }
  });

  scan.addEventListener('keydown',e=>{
    if(e.key!=='Enter') return;
    e.preventDefault();

    const code=(scan.value||'').trim();
    if(!code) return;

    const tr=document.querySelector(`#ctBody tr[data-ma="${CSS.escape(code)}"]`);
    if(!tr){
      setSBState(false,`không tìm thấy mã hàng: ${esc(code)}`);
      scan.value='';
      scan.focus();
      return;
    }

    const inp=tr.querySelector('.kiem-input');
    bumpInputValue(inp, 1);

    // Hiện và cuộn tới đúng sản phẩm vừa quét, kể cả khi đang lọc tên hàng.
    if(tr.style.display==='none'){
      search.value='';
      search.dispatchEvent(new Event('input'));
    }
    tr.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'});
    tr.getAnimations().filter(a=>a.id==='scan-highlight').forEach(a=>a.cancel());
    const highlight=tr.animate([
      {outline:'2px solid #38bdf8',outlineOffset:'-2px',backgroundColor:'rgba(56,189,248,.25)'},
      {outline:'2px solid transparent',outlineOffset:'-2px',backgroundColor:'transparent'}
    ],{duration:1600,easing:'ease-out'});
    highlight.id='scan-highlight';

    scan.value='';

    requestAnimationFrame(()=>{
      scan.focus({preventScroll:true});
      scan.select?.();
    });

    setSBState(true,`đã cộng kiểm hàng cho mã: ${esc(code)}`);
  });

  search.addEventListener('input',()=>{
    const kw=(search.value||'').trim().toLowerCase();
    const rows=[...document.querySelectorAll('#ctBody tr[data-ma]')];

    rows.forEach(tr=>{
      const text=(tr.children[1]?.textContent || '').toLowerCase();
      const matched=!kw || text.includes(kw);
      tr.style.display=matched?'':'none';
    });
  });

  document.getElementById('btnConfirm').addEventListener('click', async ()=>{
    if (IS_SUBMITTING) return;
    IS_SUBMITTING = true;

    const nvConfirm=(document.getElementById('nvConfirm').value||'').trim();
    const nvShip=SHIP_REQUESTED ? (document.getElementById('nvShip').value||'').trim() : '';
    SHIP_REQUESTED=false;

    if(!nvConfirm){
      setSBState(false,'vui lòng chọn nhân viên xác nhận');
      document.getElementById('nvConfirm').focus();
      IS_SUBMITTING=false;
      return;
    }

    const states=collectStates();
    if(!states.length){
      setSBState(false,'không có dòng chi tiết để xác nhận');
      IS_SUBMITTING=false;
      return;
    }

    const {badCount,overCount,firstBadEl}=ensureAllMatched(states);
    if(badCount){
      const msg=overCount
        ? `còn ${badCount} dòng chưa khớp (có ${overCount} dòng vượt quá). kiểm tra lại nhé.`
        : `còn ${badCount} dòng chưa khớp. kiểm tra lại nhé.`;

      setSBState(false,msg);
      firstBadEl?.scrollIntoView({behavior:'smooth',block:'center'});
      IS_SUBMITTING=false;
      return;
    }

    updateButtonsState();
    try{
      const employee=await writeUpdates(states,nvConfirm,nvShip||null);

      const params={
        ma_hd:getParam('ma_hd').trim(),
        id_xac_nhan:getEmpIdByName(employee.name||nvConfirm),
        ten_xac_nhan:employee.name||nvConfirm,
        id_giao_hang:getEmpIdByName(nvShip),
        ten_giao_hang:nvShip
      };
      callWebhookSilent(params);

      try {
        const target = window.opener || window.parent;
        if (target && target !== window) {
          // Chỉ yêu cầu form cha đóng form, không gửi sự kiện thông báo thành công.
          target.postMessage({ type: 'close-overlay' }, location.origin);
        }
      } catch (_) {}

      setTimeout(()=>{ try{ closeChildForm(); }catch(_){} }, 80);
    }catch(err){
      console.error('[CHECK_DON]',err);
      setSBState(false,err instanceof Error ? err.message : 'Chưa hoàn tất xác nhận. Kiểm tra quyền hoặc kết nối dữ liệu.');
    }finally{
      IS_SUBMITTING = false;
      updateButtonsState();
    }
  });

  document.getElementById('btnShip').addEventListener('click', ()=>{
    const nvShip=(document.getElementById('nvShip').value||'').trim();
    if(!nvShip){
      setSBState(false,'vui lòng chọn nhân viên giao hàng');
      document.getElementById('nvShip').focus();
      return;
    }

    const nvConfirm=(document.getElementById('nvConfirm').value||'').trim();
    if(!nvConfirm){
      setSBState(false,'vui lòng chọn nhân viên xác nhận');
      document.getElementById('nvConfirm').focus();
      return;
    }

    SHIP_REQUESTED=true;
    document.getElementById('btnConfirm').click();
    SHIP_REQUESTED=false;
  });
}

/* ===== Init ===== */
document.addEventListener('DOMContentLoaded', async ()=>{
  if(!await loadOrderInfo()) return;
  await fillEmployees();
  try {
    const employee=await getLoggedEmployee(await getClient());
    const ip=document.getElementById('nvConfirm');
    ip.value=employee.name;
    ip.readOnly=true;
    ip.removeAttribute('list');
    ip.classList.add('locked');
  } catch(e) {setSBState(false,e.message||e);return;}
  bindItemsUI();
  setupScanFocus();
  await loadOrderLines();
});
