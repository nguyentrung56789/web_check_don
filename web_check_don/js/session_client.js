const endpoint = '/api/nhan-vien-session';
const local = localStorage;
export async function sessionApi(action, data = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(endpoint, {method:'POST', credentials:'same-origin', cache:'no-store', headers:{'Content-Type':'application/json'},body:JSON.stringify({ ...data, action }),signal:controller.signal});
    const body = await response.json().catch(()=>({}));
    if (!response.ok) throw Object.assign(new Error(body.error || 'Không kết nối được hệ thống đăng nhập'),{status:response.status});
    return body;
  } finally { clearTimeout(timer); }
}
export function clearContext() {
  for (const key of ['nv','chatwoot_crm_user']) local.removeItem(key);
  for (const key of ['nv_ctx','APP_ACCESS']) sessionStorage.removeItem(key);
}
export function saveContext(user) {
  if (!user?.ma_nv) throw new Error('Thiếu thông tin nhân viên');
  // Do not store credentials, cookie or token hash in Web Storage.
  const {mat_khau, token_hash, ...safe} = user;
  local.setItem('nv',JSON.stringify(safe));
  sessionStorage.setItem('nv_ctx',JSON.stringify({...safe,ts:Date.now()}));
  return safe;
}
export function deviceId() {
  let id = local.getItem('nc_device_id');
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) {
    id = crypto.randomUUID(); local.setItem('nc_device_id',id);
  }
  return id;
}
export async function logoutSession() {
  // The server must revoke the session before navigation; fail visibly on network error.
  await sessionApi('logout');
  clearContext();
  location.replace('/login.html');
}
