
'use strict';
const VIEW='sql_giao_hang_đi_tuyen';
const $=id=>document.getElementById(id);
let client, rows=[], selected=new Set(), chosenRows=new Map(), onlySelected=false, busy=false;
const PAGE_SIZE=100; let page=1,total=0,requestId=0;
const key=r=>String(r.id??r.ma_hd??'');
const val=v=>v==null||String(v).trim()===''?'—':String(v);
const fold=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/đ/gi,'d').toLowerCase();
function coordinate(...values){for(const v of values){if(v!=null&&String(v).trim()!==''&&Number.isFinite(Number(v)))return Number(v);}return null;}
function coords(r){
  let c=r.thong_tin_checkin??{};
  if(typeof c==='string'){try{c=JSON.parse(c)||{};}catch{c={};}}
  if(Array.isArray(c))c=c[0]??{};
  if(!c||typeof c!=='object')c={};
  const lat=coordinate(c.lat,c.latitude,c.vi_do,r.lat,r.latitude,r.vi_do);
  const lng=coordinate(c.lng,c.lon,c.long,c.longitude,c.kinh_do,r.lng,r.lon,r.long,r.longitude,r.kinh_do);
  return lng!==null && Math.abs(lng)<=180 ? {lat:lat!==null&&Math.abs(lat)<=90?lat:null,lng} : null;
}
function message(t,error=false){$('msg').textContent=t;$('msg').className=error?'error':'muted';}
function filtered(){return rows;}
function selectRow(r,checked){const k=key(r);if(!k)return;if(checked){selected.add(k);chosenRows.set(k,r);}else{selected.delete(k);chosenRows.delete(k);}}
function pageCount(){return Math.max(1,Math.ceil(total/PAGE_SIZE));}
function updatePager(){ $('pageInput').value=page;$('pageInput').max=pageCount();$('pageTotal').textContent='/ '+pageCount();$('pageInput').disabled=busy;$('first').disabled=$('prev').disabled=busy||page<=1;$('last').disabled=$('next').disabled=busy||page>=pageCount();}
function td(tr,v){const e=document.createElement('td');e.textContent=val(v);tr.append(e);return e;}
function render(){
  const list=filtered(), body=$('rows');
  body.replaceChildren();
  const frag=document.createDocumentFragment();
  for(const r of list){
    const tr=document.createElement('tr');
    const k=key(r);
    tr.classList.toggle('selected',selected.has(k));

    const c0=document.createElement('td');
    const chk=document.createElement('input');
    chk.type='checkbox';
    chk.checked=selected.has(k);
    chk.disabled=!k||busy;
    chk.setAttribute('aria-label','Chọn '+val(r.ma_hd));
    chk.addEventListener('change',()=>{selectRow(r,chk.checked);if(onlySelected)load();else render();});
    c0.append(chk);
    tr.append(c0);

    td(tr,r.ma_hd).dataset.label='Mã đơn';
    td(tr,r.ten_kh).dataset.label='Khách hàng';
    td(tr,r.dien_thoai).dataset.label='Điện thoại';

    const locCell=td(tr,'');locCell.textContent='';
    locCell.dataset.label='Vị trí';
    if(r._loc){
      const a=document.createElement('a');
      a.href=customerCode(r)?'./map_tuyen.html?ids='+encodeURIComponent(customerCode(r)):'#';
      a.className='map-link';
      a.textContent='Xem vị trí';
      a.addEventListener('click',e=>{e.preventDefault();openMap(r);});
      locCell.append(a);
    }
    frag.append(tr);
  }
  if(!list.length){
    const tr=document.createElement('tr');
    const c=td(tr,busy?'Đang tải…':'Không có đơn hàng phù hợp.');
    c.colSpan=5;
    c.className='empty';
    frag.append(tr);
  }
  body.append(frag);

  const keys=[...new Set(list.map(key).filter(Boolean))];
  const n=keys.filter(k=>selected.has(k)).length;
  $('all').checked=keys.length>0&&n===keys.length;
  $('all').indeterminate=n>0&&n<keys.length;
  $('all').disabled=busy||!keys.length;
  $('count').textContent='Đã chọn: '+selected.size;
  $('visible').textContent='Hiển thị '+(list.length?(page-1)*PAGE_SIZE+1:0)+'–'+((list.length?(page-1)*PAGE_SIZE:0)+list.length)+' / '+total+' dòng';updatePager();
  $('filter').classList.toggle('active',onlySelected);
  $('filter').setAttribute('aria-pressed',String(onlySelected));
  $('filter').textContent=onlySelected?'Hiện tất cả':'Lọc đã chọn';
  $('clear').disabled=busy||!selected.size;
  $('viewMap').disabled=busy||!selected.size;
  $('scanQR').disabled=busy||!client;
  $('qrCount').textContent=selected.size;
}
async function load(){
  if(!client)return;
  const rid=++requestId;busy=true;$('filter').disabled=true;message('Đang tải dữ liệu…');
  rows=[];render();
  try{
    const search=$('q').value.trim();
    if(onlySelected){
      const all=[...chosenRows.values()].filter(r=>!search||r._search.includes(fold(search)));
      total=all.length;page=Math.min(page,pageCount());rows=all.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
    }else{
      let query=client.from(VIEW).select('*',{count:'exact'}).order('id',{ascending:false});
      if(search){const safe=search.replace(/["\\(),%_*]/g,' ').trim();if(safe){const pattern='"%'+safe+'%"';query=query.or('ma_hd.ilike.'+pattern+',ten_kh.ilike.'+pattern+',dien_thoai.ilike.'+pattern);}}
      const {data,error,count}=await query.range((page-1)*PAGE_SIZE,page*PAGE_SIZE-1);
      if(rid!==requestId)return;
      if(error)throw error;
      total=count??0;
      if(page>pageCount()){page=pageCount();return load();}
      rows=(data??[]).map(r=>({...r,_loc:coords(r),_search:fold([r.ma_hd,r.ten_kh,r.dien_thoai].join(' '))}));
    }
    if(!onlySelected){for(const r of rows){if(selected.has(key(r)))chosenRows.set(key(r),r);}}
    message('Đã tải '+rows.length+' dòng.');
  }catch(e){if(rid===requestId)message('Lỗi tải dữ liệu: '+(e.message||e),true);}
  finally{if(rid===requestId){busy=false;$('filter').disabled=false;$('q').disabled=false;render();}}
}
function goPage(n){page=Math.max(1,Math.min(pageCount(),Math.trunc(Number(n)||1)));load();}
$('first').onclick=()=>goPage(1);$('prev').onclick=()=>goPage(page-1);$('next').onclick=()=>goPage(page+1);$('last').onclick=()=>goPage(pageCount());$('pageInput').onchange=()=>goPage($('pageInput').value);
function customerCode(r){
  return String(r.ma_kh ?? '').trim();
}
function showMap(ids,title){
  const url=new URL('./map_tuyen.html',location.href);
  url.searchParams.set('ids',ids.join(','));
  url.searchParams.set('no_logo','1');
  $('mapTitle').textContent=title;
  $('mapFrame').src=url.href;
  $('mapDialog').showModal();
}
function openMap(r){
  const maKh=customerCode(r);
  if(!maKh){alert('Đơn hàng chưa có mã khách hàng (ma_kh).');return;}
  showMap([maKh],'Vị trí: '+val(r.ten_kh)+' ('+maKh+')');
}
function openSelectedMap(){
  const orders=[...selected].map(k=>chosenRows.get(k));
  if(!orders.length){alert('Vui lòng chọn hóa đơn trước khi xem bản đồ.');return;}
  const missing=orders.filter(r=>{const c=r&&coords(r);return !c||c.lat===null;});
  if(missing.length){
    alert('Không thể xem bản đồ vì có khách hàng chưa có vị trí GPS đầy đủ (lat/lng).\n\n'+missing.map(r=>r?val(r.ma_hd)+' - '+val(r.ten_kh):'Không tìm thấy thông tin hóa đơn đã chọn').join('\n'));
    return;
  }
  const noCode=orders.filter(r=>!customerCode(r));
  if(noCode.length){alert('Không thể xem bản đồ vì có hóa đơn thiếu ma_kh.\n\n'+noCode.map(r=>val(r.ma_hd)+' - '+val(r.ten_kh)).join('\n'));return;}
  const ids=[...new Set(orders.map(customerCode))];
  showMap(ids,'Bản đồ giao hàng: '+ids.length+' khách / '+orders.length+' hóa đơn');
}
/* Quét QR: tìm chính xác ma_hd, không tự cập nhật trạng thái đơn. */
let qrScanner=null, qrSession=0, qrTask=Promise.resolve(), qrLibrary=null;
let qrProcessing=false, qrLast='', qrLastAt=0;
let qrAudio=null;
function unlockQRAudio(){
  try{
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx)return;
    if(!qrAudio||qrAudio.state==='closed')qrAudio=new AudioCtx();
    if(qrAudio.state!=='running')qrAudio.resume().catch(()=>{});
  }catch(e){console.warn('QR audio:',e);}
}
function qrBeep(){
  try{
    if(!qrAudio||qrAudio.state!=='running')return;
    const t=qrAudio.currentTime, osc=qrAudio.createOscillator(), gain=qrAudio.createGain();
    osc.type='sine';osc.frequency.value=1250;
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(0.35,t+0.01);
    gain.gain.setValueAtTime(0.35,t+0.13);
    gain.gain.exponentialRampToValueAtTime(0.001,t+0.22);
    osc.connect(gain);gain.connect(qrAudio.destination);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
    osc.start(t);osc.stop(t+0.23);
  }catch(e){console.warn('QR beep:',e);}
}
function qrStatus(text,error=false){
  $('qrStatus').textContent=text;
  $('qrStatus').style.color=error?'#b00020':'#175ca8';
}
function invoiceCode(raw){
  const value=String(raw??'').trim();
  if(!value||value.length>4096)return '';
  try{
    const url=new URL(value,location.href);
    const code=url.searchParams.get('ma_hd');
    if(code)return code.trim();
  }catch{}
  // QR chứa URL nhưng không có ma_hd: không truy cập URL đó.
  if(/^(https?:\/\/|www\.)/i.test(value))return '';
  return value.length<=200?value:'';
}
function ensureQRLibrary(){
  if(window.Html5Qrcode)return Promise.resolve();
  if(!qrLibrary)qrLibrary=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js';
    script.onload=()=>window.Html5Qrcode?resolve():reject(new Error('Không tìm thấy thư viện QR.'));
    script.onerror=()=>{script.remove();reject(new Error('Không tải được thư viện QR.'));};
    document.head.append(script);
  }).catch(e=>{qrLibrary=null;throw e;});
  return qrLibrary;
}
async function acceptQR(raw){
  if(qrProcessing||!$('qrDialog').open)return;
  const code=invoiceCode(raw), session=qrSession;
  if(!code){qrStatus('QR không chứa mã hóa đơn hợp lệ.',true);return;}
  const now=Date.now();
  if(code===qrLast&&now-qrLastAt<3000)return;
  qrLast=code;qrLastAt=now;qrProcessing=true;
  qrStatus('Đang tìm hóa đơn '+code+'…');
  try{
    const {data,error}=await client.from(VIEW).select('*').eq('ma_hd',code).limit(2);
    if(session!==qrSession||!$('qrDialog').open)return;
    if(error)throw error;
    if(!data?.length){qrStatus('Không tìm thấy hóa đơn '+code,true);return;}
    const r=data[0];
    if(data.length>1&&data.some(x=>String(x.ma_kh??'')!==String(r.ma_kh??''))){qrStatus('Mã hóa đơn có nhiều khách hàng khác nhau: '+code,true);return;}
    if(!key(r)){qrStatus('Hóa đơn không có khóa hợp lệ.',true);return;}
    if(selected.has(key(r))||[...chosenRows.values()].some(x=>String(x.ma_hd)===String(r.ma_hd))){qrStatus('Hóa đơn '+code+' đã được chọn.');return;}
    const record={...r,_loc:coords(r),_search:fold([r.ma_hd,r.ten_kh,r.dien_thoai].join(' '))};
    selectRow(record,true);
    qrBeep();
    if(onlySelected)await load();else render();
    if(session!==qrSession||!$('qrDialog').open)return;
    qrStatus('Đã chọn: '+code+' - '+val(r.ten_kh)+'\nSẵn sàng quét hóa đơn tiếp theo.');
    $('qrManual').value='';
  }catch(e){if(session===qrSession)qrStatus('Lỗi tìm hóa đơn: '+(e.message||e),true);}
  finally{qrProcessing=false;}
}
async function stopQR(){
  const scanner=qrScanner;qrScanner=null;
  if(!scanner)return;
  try{if(scanner.isScanning)await scanner.stop();}catch(e){console.warn(e);}
  try{scanner.clear();}catch(e){console.warn(e);}
}
$('scanQR').addEventListener('click',()=>{
  unlockQRAudio();
  const session=++qrSession;
  qrLast='';qrLastAt=0;$('qrCount').textContent=selected.size;
  $('qrDialog').showModal();qrStatus('Đang mở camera…');
  qrTask=qrTask.catch(()=>{}).then(async()=>{
    try{
      await ensureQRLibrary();
      if(session!==qrSession||!$('qrDialog').open)return;
      if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera cần HTTPS và quyền truy cập camera.');
      qrScanner=new Html5Qrcode('qrReader',{formatsToSupport:[Html5QrcodeSupportedFormats.QR_CODE],verbose:false});
      await qrScanner.start({facingMode:'environment'},{fps:8,qrbox:{width:220,height:220}},acceptQR,()=>{});
      if(session!==qrSession||!$('qrDialog').open){await stopQR();return;}
      qrStatus('Đưa mã QR hóa đơn vào khung.');
    }catch(e){await stopQR();if(session===qrSession)qrStatus('Không mở được camera: '+(e.message||e)+'\nBạn có thể nhập mã hoặc dùng máy quét bên dưới.',true);}
  });
});
$('closeQR').addEventListener('click',()=>$('qrDialog').close());
$('qrDialog').addEventListener('close',()=>{++qrSession;qrTask=qrTask.catch(()=>{}).then(stopQR);});
$('qrManualForm').addEventListener('submit',e=>{e.preventDefault();unlockQRAudio();acceptQR($('qrManual').value);});
window.addEventListener('pagehide',()=>{++qrSession;qrTask=qrTask.catch(()=>{}).then(stopQR);});
$('viewMap').addEventListener('click',openSelectedMap);
$('closeMap').addEventListener('click',()=>$('mapDialog').close());
$('mapDialog').addEventListener('close',()=>{$('mapFrame').src='about:blank';});
let searchTimer;
$('q').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{page=1;load();},350);});
$('filter').addEventListener('click',()=>{onlySelected=!onlySelected;page=1;load();});
$('clear').addEventListener('click',()=>{selected.clear();chosenRows.clear();onlySelected=false;page=1;load();});
$('all').addEventListener('change',()=>{
  const checked=$('all').checked;
  for(const r of filtered()){
    const k=key(r);
    if(k)selectRow(r,checked);
  }
  if(onlySelected)load();else render();
});
(async()=>{
  try{
    if(typeof window.checkLogin!=='function')throw new Error('Không tìm thấy check_login.js.');
    if(!await window.checkLogin()){message('Chưa xác thực đăng nhập.');return;}
    if(window.parent!==window){try{client=window.parent.supa;}catch{}}
    if(!client){
      let base=location.origin;
      if(/localhost|127\.0\.0\.1/.test(location.hostname)&&location.port!=='3000')base='http://localhost:3000';
      const response=await fetch(base.replace(/\/+$/,'')+'/api/getConfig',{
        headers:{'x-internal-key':typeof window.getInternalKey==='function'?window.getInternalKey():''}
      });
      if(!response.ok)throw new Error('Không lấy được cấu hình ('+response.status+').');
      const {url,anon}=await response.json();
      if(!url||!anon)throw new Error('Thiếu url/anon trong cấu hình.');
      client=window.supabase.createClient(url,anon);
    }
    await load();
  }catch(e){
    message(e.message||String(e),true);
  }
})();
