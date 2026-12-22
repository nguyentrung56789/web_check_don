const endpoint = '/api/nhan-vien-session';

export async function sessionApi(action, data = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint, {method:'POST', credentials:'same-origin', cache:'no-store', headers:{'Content-Type':'application/json'},body:JSON.stringify({ ...data, action }),signal:controller.signal});
    const body = await response.json().catch(()=>({}));
    if (!response.ok) throw Object.assign(new Error(body.error || 'Không kết nối được hệ thống đăng nhập'),{status:response.status});
    return body;
  } finally { clearTimeout(timer); }
}
export function clearContext() {
  for (const key of ['nv','chatwoot_crm_user']) localStorage.removeItem(key);
  for (const key of ['nv_ctx','APP_ACCESS']) sessionStorage.removeItem(key);
}
export function saveContext(user) {
  if (!user?.ma_nv) throw new Error('Thiếu thông tin nhân viên');
  // Do not store credentials, cookie or token hash in Web Storage.
  const {mat_khau, token_hash, ...safe} = user;
  localStorage.setItem('nv',JSON.stringify(safe));
  sessionStorage.setItem('nv_ctx',JSON.stringify({...safe,ts:Date.now()}));
  return safe;
}
export function deviceId() {
  let id = localStorage.getItem('nc_device_id');
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) {
    if(!crypto.randomUUID)return null;
    id = crypto.randomUUID(); localStorage.setItem('nc_device_id',id);
  }
  return id;
}
export async function logoutSession() {
  // The server must revoke the session before navigation; fail visibly on network error.
  await sessionApi('logout');
  clearContext();
  location.replace('/login.html');
}
