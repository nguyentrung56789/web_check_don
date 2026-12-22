import {sessionApi,saveContext,clearContext,deviceId} from './session_client.js?v=fast22';
const $ = id=>document.getElementById(id);
let busy = false;
function loading(v) { busy=v; $('btnLogin').disabled=v; $('btnLogin').textContent=v?'Đang xử lý…':'Đăng nhập'; }
function goIndex() {
  if(new URLSearchParams(location.search).get('next')==='packing'){
    location.replace('/don_dong_hang.html');
    return;
  }
  const pwa = new URLSearchParams(location.search).get('pwa');
  let checkin = pwa === 'checkin';
  try {
    if(pwa === 'ngocchau')sessionStorage.removeItem('nc_checkin_pwa');
    else checkin = checkin || sessionStorage.getItem('nc_checkin_pwa') === '1';
  } catch {}
  if (checkin) {
    try { sessionStorage.setItem('nc_checkin_pwa', '1'); } catch {}
    location.replace('/checkin_khach_hang.html?pwa=checkin');
    return;
  }
  const token=window.makeAccess?.();
  location.replace('/main.html'+(token?'?token='+encodeURIComponent(token):''));
}
async function captureGPS() {
  if (!$('saveLoginGps')?.checked || !navigator.geolocation) return;
  $('msg').textContent='Đang chờ quyền vị trí…';
  const p=await new Promise(resolve=>{
    const timer=setTimeout(()=>resolve(null),5500);
    const done=value=>{clearTimeout(timer);resolve(value);};
    navigator.geolocation.getCurrentPosition(done,()=>done(null),{enableHighAccuracy:true,timeout:5000,maximumAge:0});
  });
  if (p) await sessionApi('gps',{lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy},4000);
}
async function login() {
  if (busy) return;
  const ma=$('ma_nv').value.trim(), mk=$('mat_khau').value.trim();
  if (!ma || !mk) { $('msg').textContent='Vui lòng nhập mã nhân viên và mật khẩu'; return; }
  loading(true); $('msg').textContent='';
  try{localStorage.setItem('nc_storage_test','1');localStorage.removeItem('nc_storage_test');sessionStorage.setItem('nc_storage_test','1');sessionStorage.removeItem('nc_storage_test');}
  catch{loading(false);$('msg').textContent='Trình duyệt đang chặn lưu dữ liệu. Hãy cho phép cookie và dữ liệu trang rồi thử lại.';return;}
  try {
    const result=await sessionApi('login',{ma_nv:ma,mat_khau:mk,thiet_bi_id:deviceId()});
    saveContext(result.user); localStorage.setItem('last_ma_nv',ma);
    if(result.thiet_bi_id) localStorage.setItem('nc_device_id',result.thiet_bi_id);
    $('mat_khau').value='';
    try { await captureGPS(); } catch { /* GPS is optional; do not block a successful login. */ }
    goIndex();
  } catch(e) { $('msg').textContent=e.name==='AbortError'?'Kết nối chậm, vui lòng thử lại.':e.message; }
  finally { loading(false); }
}
try { $('ma_nv').value = localStorage.getItem('last_ma_nv') || ''; } catch {}
$('btnLogin').addEventListener('click',login);
for(const id of ['ma_nv','mat_khau']) $(id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();login();}});
(async()=>{
  loading(true);
  $('btnLogin').textContent='Kiểm tra phiên…';
  $('cfgNote').textContent='Có thể nhập mã nhân viên trong lúc chờ.';
  try {
    const result=await sessionApi('check_fast',{},4000); saveContext(result.user); goIndex();
  } catch(e) {
    if(e.status===401){try{clearContext();}catch{}}
    else $('msg').textContent='Chưa kiểm tra được phiên. Anh có thể thử đăng nhập lại.';
  } finally { loading(false); $('cfgNote').textContent='Mỗi trình duyệt có một phiên đăng nhập riêng.'; }
})();
