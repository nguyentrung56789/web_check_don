
'use strict';
const ma = (new URLSearchParams(location.search).get('ma_hd') || '').trim();
const $ = id => document.getElementById(id);
$('ma').textContent = ma || '—';
let client;
function message(text, error=false){$('msg').textContent=text;$('msg').className=error?'error':'muted';}
function formatDate(value){
  if(!value) return '—';
  const d=new Date(value); if(Number.isNaN(d.getTime())) return String(value);
  const parts=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d);
  const get=k=>parts.find(p=>p.type===k)?.value||'';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`;
}
// Mỗi ô có duy nhất một khối nội dung, tránh giờ rơi xuống cột nhãn trên điện thoại.
function cell(tr,value,label,cls){
  const td=document.createElement('td');td.dataset.label=label;
  const span=document.createElement('span');span.className='cell-value'+(cls?' '+cls:'');
  span.textContent=value==null||value===''?'—':String(value);
  td.append(span);tr.append(td);
}
function dateCell(tr,value){
  const td=document.createElement('td');td.dataset.label='Ngày';
  const text=formatDate(value);
  const match=text.match(/^(\d{2}-\d{2}-\d{4}) (\d{2}:\d{2}:\d{2})$/);
  const group=document.createElement('span');group.className='cell-value';
  if(match){
    group.classList.add('datetime');
    const date=document.createElement('span');date.textContent=match[1];
    const time=document.createElement('span');time.className='time';time.textContent=match[2];
    group.append(date,time);
  }else{group.textContent=text;}
  td.append(group);tr.append(td);
}
function statusClass(value){
  const label=String(value??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
  if(label==='đa huy'||label==='đa chuyen hoan') return 'st-return';
  if(label==='đa đong hang'||label==='đa kiem đon') return 'st-checked';
  if(label==='đang giao hang') return 'st-shipping';
  if(label==='giao thanh cong') return 'st-success';
  return 'st-empty';
}
async function load(){
  $('reload').disabled=true;$('rows').replaceChildren();message('Đang tải lịch sử…');
  try{
    const {data,error}=await client.from('sql_lich_su_giao_hang').select('*').eq('ma_hd',ma).order('ngay_trang_thai',{ascending:false,nullsFirst:false});
    if(error)throw error;
    for(const r of data||[]){
      const tr=document.createElement('tr');
      const status=r.trang_thai||r.thong_tin_trang_thai?.trang_thai||r.id_trang_thai;
      cell(tr,status,'Trạng thái','status '+statusClass(status));
      dateCell(tr,r.ngay_trang_thai);
      cell(tr,r.nv_quet||r.ten_nv||r['nv_quét'],'NV quét');
      $('rows').append(tr);
    }
    message(data?.length?`${data.length} bản ghi`:'Chưa có lịch sử giao hàng cho hóa đơn này.');
  }catch(e){message('Không tải được lịch sử: '+(e.message||e),true);}finally{$('reload').disabled=false;}
}
(async()=>{
  try{
    if(!ma)throw new Error('Thiếu mã hóa đơn (ma_hd).');
    if(typeof window.checkLogin!=='function')throw new Error('Không tìm thấy check_login.js.');
    if(!await window.checkLogin())return;
    // Dùng client của trang kiểm đơn nếu mở cùng nguồn trong popup.
    if(window.parent!==window){try{client=window.parent.supa;}catch{}}
    if(!client){
      const q=new URLSearchParams(location.search);
      let base=q.get('apiBase')||location.origin;
      if(!q.get('apiBase')&&/localhost|127\.0\.0\.1/.test(location.hostname)&&location.port!=='3000')base='http://localhost:3000';
      const response=await fetch(base.replace(/\/+$/,'')+'/api/getConfig',{headers:{'x-internal-key':typeof window.getInternalKey==='function'?window.getInternalKey():''}});
      if(!response.ok)throw new Error('Không lấy được cấu hình ('+response.status+').');
      const {url,anon}=await response.json();if(!url||!anon)throw new Error('Thiếu url/anon trong cấu hình.');
      client=window.supabase.createClient(url,anon);
    }
    $('reload').addEventListener('click',load);await load();
  }catch(e){message(e.message||String(e),true);}
})();
