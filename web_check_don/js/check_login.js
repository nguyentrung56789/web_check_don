// Kiểm tra phiên đăng nhập do máy chủ quản lý. Không lưu mật khẩu.
(() => {
let checkSupabase = null;
// Opt-in only: checkin_khach_hang.html uses the joined fast verification endpoint.
const sessionMode=document.currentScript?.dataset?.sessionMode==='checkin-pilot';
const heartbeatMs=sessionMode?10000:60000;
const checkAction=sessionMode?'check_fast':'check';
const client = import('/js/session_client.js?v=20261220-session');
let pending = null, lastUser = null, checkedAt = 0, heartbeat = null;
let redirecting = false;
async function goLogin(reason = '') {
  if(redirecting) return;
  redirecting = true;
  const {clearContext} = await client;
  clearContext();
  if(sessionMode){
    // A confirmed logout must not leave the previous employee's captured photo or pending shot in this tab.
    for(const key of ['CHECKIN_IMAGE_PAYLOAD','CHECKIN_BROWSER_DONE_V1','CHECKIN_DIRECT_PENDING_V1']){
      try{sessionStorage.removeItem(key);}catch{}
    }
  }
  if(reason) console.warn('[CHECK_LOGIN]',reason);
  if(!location.pathname.endsWith('/login.html')) {
    try { if(window.top !== window.self) window.top.location.replace('/login.html'); else location.replace('/login.html'); }
    catch { location.replace('/login.html'); }
  }
}
async function logoutSession() {
  try { const c=await client; await c.sessionApi('logout'); await goLogin(); }
  catch(e) { alert('Chưa đăng xuất được. Vui lòng kiểm tra kết nối và thử lại.'); }
}
async function getSupabase() {

  // Đã có client thì dùng lại
  if (checkSupabase) {
    return checkSupabase;
  }

  let url = '';
  let anon = '';


  /* =========================
     1. LẤY CONFIG TỪ API
  ========================= */
  try {

    const r = await fetch('/api/getConfig', {
      headers: {
        'x-internal-key':
          window.getInternalKey?.() ||
          window.INTERNAL_KEY ||
          window.COD_INTERNAL_KEY ||
          ''
      },
      cache: 'no-store'
    });


    if (r.ok) {

      const j = await r.json();

      url =
        j?.url ||
        j?.SUPABASE_URL ||
        j?.supabaseUrl ||
        j?.supabase_url ||
        '';

      anon =
        j?.anon ||
        j?.key ||
        j?.SUPABASE_ANON ||
        j?.SUPABASE_ANON_KEY ||
        j?.supabaseAnon ||
        j?.supabase_anon ||
        j?.supabase_anon_key ||
        '';

    } else {

      console.warn(
        '[CHECK_LOGIN] /api/getConfig HTTP:',
        r.status
      );

    }

  } catch (e) {

    console.warn(
      '[CHECK_LOGIN] Không lấy được /api/getConfig:',
      e
    );

  }


  /* =========================
     2. FALLBACK getConfig()
  ========================= */
  if (!url || !anon) {

    try {

      if (typeof window.getConfig === 'function') {

        // Kiểu:
        // getConfig('url')
        // getConfig('anon')

        const u = window.getConfig('url');
        const a = window.getConfig('anon');

        if (typeof u === 'string' && u.trim()) {
          url = u.trim();
        }

        if (typeof a === 'string' && a.trim()) {
          anon = a.trim();
        }

      }

    } catch (e) {

      console.warn(
        '[CHECK_LOGIN] getConfig(url/anon) lỗi:',
        e
      );

    }

  }


  /* =========================
     3. FALLBACK getConfig()
        TRẢ VỀ OBJECT
  ========================= */
  if (!url || !anon) {

    try {

      if (typeof window.getConfig === 'function') {

        const obj = window.getConfig();

        if (obj) {

          url =
            obj?.url ||
            obj?.SUPABASE_URL ||
            obj?.supabaseUrl ||
            obj?.supabase_url ||
            url;

          anon =
            obj?.anon ||
            obj?.key ||
            obj?.SUPABASE_ANON ||
            obj?.SUPABASE_ANON_KEY ||
            obj?.supabaseAnon ||
            obj?.supabase_anon ||
            obj?.supabase_anon_key ||
            anon;

        }

      }

    } catch (e) {

      console.warn(
        '[CHECK_LOGIN] getConfig() object lỗi:',
        e
      );

    }

  }


  /* =========================
     4. FALLBACK COD_BASE
  ========================= */
  if (!url || !anon) {

    url =
      window.COD_BASE?.url ||
      window.COD_BASE?.SUPABASE_URL ||
      url;

    anon =
      window.COD_BASE?.anon ||
      window.COD_BASE?.key ||
      window.COD_BASE?.SUPABASE_ANON ||
      anon;

  }


  /* =========================
     5. KIỂM TRA CONFIG
  ========================= */
  


  if (!url || !anon) {
    throw new Error(
      'Thiếu cấu hình Supabase url/anon'
    );
  }


  /* =========================
     6. KIỂM TRA LIB SUPABASE
  ========================= */
  if (!window.supabase?.createClient) {
    throw new Error(
      'Chưa load thư viện Supabase JS'
    );
  }


  /* =========================
     7. TẠO CLIENT
  ========================= */
  checkSupabase = window.supabase.createClient(
    url,
    anon
  );


  console.log(
    '[CHECK_LOGIN] Đã kết nối Supabase'
  );


  return checkSupabase;
}



async function checkLogin(force = false) {
  if(redirecting) return false;
  if(pending) return pending;
  if(!force && lastUser && Date.now()-checkedAt<5000) return lastUser;
  pending=(async()=>{
    try {
      const c=await client;
      const result=await c.sessionApi(checkAction);
      const previous=lastUser;
      lastUser=c.saveContext(result.user);
      checkedAt=Date.now();
      if(previous && String(previous.id)!==String(lastUser.id)) { location.reload(); return false; }
      return lastUser;
    } catch(e) {
      if(e.status===401) { await goLogin('Phiên đăng nhập đã kết thúc.'); return false; }
      console.warn('[CHECK_LOGIN] Chưa kiểm tra được phiên',e.name);
      // A network error is not a logout; retry and do not report a new valid session.
      if(!lastUser) {
        if(!document.getElementById('sessionConnectionError')) {
          const b=document.createElement('button'); b.id='sessionConnectionError'; b.textContent='Không kiểm tra được đăng nhập — Bấm thử lại';
          b.style.cssText='position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#b91c1c;color:#fff;padding:12px;border:0;border-radius:8px;cursor:pointer';
          b.onclick=()=>location.reload(); (document.body||document.documentElement).append(b);
        }
      }
      return false;
    }
  })();
  try { return await pending; } finally { pending=null; }
}
window.checkLogin=checkLogin;
window.logoutCheck=goLogin;
window.logoutSession=logoutSession;
window.getCheckSupabase=getSupabase;
window.sessionApi=async(action,data)=>(await client).sessionApi(action,data);
checkLogin();
heartbeat=setInterval(()=>{if(document.visibilityState==='visible')checkLogin(true);},heartbeatMs);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkLogin(true);});
if(sessionMode){
  window.addEventListener('focus',()=>{if(document.visibilityState==='visible'&&Date.now()-checkedAt>1500)checkLogin(true);});
  window.addEventListener('pageshow',e=>{if(e.persisted)checkLogin(true);});
}
window.addEventListener('storage',e=>{if(e.key==='nv' && !e.newValue && lastUser) checkLogin(true);});
})();

