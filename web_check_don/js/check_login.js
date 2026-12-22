// Shared cookie-session authorization and event-driven remote logout.
(() => {
if(window.__ncSessionGuard) return;
window.__ncSessionGuard=true;
let checkSupabase=null;
const client=import('/js/session_client.js?v=fast22');
let pending=null,lastUser=null,checkedAt=0,redirecting=false;
let logoutRealtime=null,logoutChannel=null,logoutTopic='',wantedTopic='',setupPending=null;
let signalCheckPending=false,signalQueued=false,libraryPromise=null;
function stopLogoutListener(){
  wantedTopic='';
  const channel=logoutChannel;
  logoutChannel=null;logoutTopic='';
  if(channel&&logoutRealtime)void logoutRealtime.removeChannel(channel).catch(()=>{});
}
function recheckAfterSignal(){
  if(redirecting)return;
  signalQueued=true;
  if(signalCheckPending)return;
  signalCheckPending=true;
  void (async()=>{
    try{
      while(signalQueued&&!redirecting){
        signalQueued=false;
        if(pending)await pending;
        if(!redirecting)await checkLogin(true);
      }
    }finally{signalCheckPending=false;}
  })();
}
async function realtimeLibrary(){
  if(window.supabase?.createClient)return window.supabase;
  if(!libraryPromise){
    libraryPromise=import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm').catch(error=>{
      libraryPromise=null;throw error;
    });
  }
  return libraryPromise;
}
async function listenForSessionRevocation(topic){
  if(redirecting||!/^nv-logout:[0-9a-f]{64}$/.test(String(topic||'')))return;
  if(topic===logoutTopic&&logoutChannel)return;
  wantedTopic=topic;
  if(setupPending)return setupPending;
  setupPending=(async()=>{
    try{
      if(!logoutRealtime){
        const library=await realtimeLibrary();
        if(redirecting)return;
        logoutRealtime=library.createClient("https://cywtgdtsxajczljspwxe.supabase.co","sb_publishable_7JQgLYYV4lInX4HLl7JSNw_6Ou9ghPZ",{
          auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
        });
      }
      if(redirecting||!wantedTopic)return;
      const target=wantedTopic;
      if(logoutChannel){const oldChannel=logoutChannel;logoutChannel=null;void logoutRealtime.removeChannel(oldChannel).catch(()=>{});}
      const channel=logoutRealtime.channel(target,{config:{private:false,broadcast:{self:false}}});
      logoutChannel=channel;logoutTopic=target;
      channel.on('broadcast',{event:'session_revoked'},()=>{
        if(logoutChannel===channel)recheckAfterSignal();
      }).subscribe(status=>{
        // On initial join and reconnect, verify again to catch missed broadcasts.
        if(logoutChannel===channel&&status==='SUBSCRIBED')recheckAfterSignal();
      });
    }catch(error){
      stopLogoutListener();
      console.warn('[CHECK_LOGIN] Chưa kết nối được Realtime:',error.name);
    }
  })();
  try{await setupPending;}finally{setupPending=null;}
  if(!redirecting&&wantedTopic&&wantedTopic!==logoutTopic)void listenForSessionRevocation(wantedTopic);
}
async function goLogin(reason=''){
  if(redirecting)return;
  redirecting=true;
  stopLogoutListener();
  try{const {clearContext}=await client;clearContext();}catch{}
  for(const key of ['CHECKIN_IMAGE_PAYLOAD','CHECKIN_BROWSER_DONE_V1','CHECKIN_DIRECT_PENDING_V1','APP_ACCESS']){
    try{sessionStorage.removeItem(key);}catch{}
  }
  if(reason)console.warn('[CHECK_LOGIN]',reason);
  if(!location.pathname.endsWith('/login.html')){
    const loginPage=location.pathname==='/don_dong_hang.html'?'/login.html?next=packing':'/login.html';
    try{if(window.top!==window.self)window.top.location.replace(loginPage);else location.replace(loginPage);}
    catch{location.replace(loginPage);}
  }
}
let loggingOut=false;
async function logoutSession(){
  if(loggingOut||redirecting)return;
  loggingOut=true;
  try{const c=await client;await c.sessionApi('logout');await goLogin();}
  catch(e){alert('Chưa đăng xuất được. Vui lòng kiểm tra kết nối và thử lại.');}
  finally{loggingOut=false;}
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




function showConnectionError(){
  if(document.getElementById('sessionConnectionError'))return;
  const b=document.createElement('button');
  b.id='sessionConnectionError';
  b.textContent='Không kiểm tra được đăng nhập — Bấm thử lại';
  b.style.cssText='visibility:visible;position:fixed;inset:0;z-index:2147483647;background:#fff;color:#b91c1c;padding:12px;border:0;cursor:pointer;font:600 16px system-ui';
  b.onclick=()=>location.reload();
  (document.body||document.documentElement).append(b);
}
async function checkLogin(force=false){
  if(redirecting)return false;
  if(pending)return pending;
  if(!force&&lastUser&&Date.now()-checkedAt<5000)return lastUser;
  pending=(async()=>{
    try{
      const c=await client;
      const result=await c.sessionApi('check_fast');
      if(redirecting)return false;
      const previous=lastUser;
      lastUser=c.saveContext(result.user);
      checkedAt=Date.now();
      document.getElementById('sessionConnectionError')?.remove();
      if(previous&&String(previous.id)!==String(lastUser.id)){
        stopLogoutListener();location.reload();return false;
      }
      void listenForSessionRevocation(result.logout_topic);
      return lastUser;
    }catch(e){
      if(e.status===401){await goLogin('Phiên đăng nhập đã kết thúc.');return false;}
      console.warn('[CHECK_LOGIN] Chưa kiểm tra được phiên',e.name);
      if(!lastUser)showConnectionError();
      return false;
    }
  })();
  try{return await pending;}finally{pending=null;}
}
window.checkLogin=checkLogin;
window.logoutCheck=goLogin;
window.logoutSession=logoutSession;
window.getCheckSupabase=getSupabase;
window.sessionApi=async(action,data)=>(await client).sessionApi(action,data);
void checkLogin();
// No periodic database polling: broadcast, reconnect and browser lifecycle only.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void checkLogin(true);});
window.addEventListener('focus',()=>{if(document.visibilityState==='visible'&&Date.now()-checkedAt>1500)void checkLogin(true);});
window.addEventListener('pageshow',e=>{if(e.persisted)void checkLogin(true);});
window.addEventListener('online',()=>{if(document.visibilityState==='visible')void checkLogin(true);});
window.addEventListener('storage',e=>{
  if(e.key==='nv'&&lastUser){
    if(!e.newValue)void checkLogin(true);
    else{
      try{if(String(JSON.parse(e.newValue).id)!==String(lastUser.id))void checkLogin(true);}catch{}
    }
  }
});
})();
