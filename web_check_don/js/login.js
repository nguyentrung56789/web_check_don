import {sessionApi,saveContext,clearContext,deviceId} from './session_client.js?v=20261220-session';
const $ = id=>document.getElementById(id);
let busy = false;
function loading(v) { busy=v; $('btnLogin').disabled=v; $('btnLogin').textContent=v?'Đang xử lý…':'Đăng nhập'; }
function goIndex() {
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
  const p=await new Promise(resolve=>navigator.geolocation.getCurrentPosition(resolve,()=>resolve(null),{enableHighAccuracy:true,timeout:5000,maximumAge:0}));
  if (p) await sessionApi('gps',{lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy});
}
async function login() {
  if (busy) return;
  const ma=$('ma_nv').value.trim(), mk=$('mat_khau').value.trim();
  if (!ma || !mk) { $('msg').textContent='Vui lòng nhập mã nhân viên và mật khẩu'; return; }
  loading(true); $('msg').textContent='';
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
$('ma_nv').value = localStorage.getItem('last_ma_nv') || '';
$('btnLogin').addEventListener('click',login);
for(const id of ['ma_nv','mat_khau']) $(id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();login();}});
(async()=>{
  loading(true);
  try {
    const result=await sessionApi('check_fast'); saveContext(result.user); goIndex();
  } catch(e) {
    if(e.status===401) clearContext();
    else $('msg').textContent='Chưa kiểm tra được phiên. Anh có thể thử đăng nhập lại.';
  } finally { loading(false); $('cfgNote').textContent='Mỗi trình duyệt có một phiên đăng nhập riêng.'; }
})();
