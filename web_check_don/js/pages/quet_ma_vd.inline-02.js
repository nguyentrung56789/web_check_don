
/* ====== Helpers UI ====== */
const $ = (id)=>document.getElementById(id);
const st = $("st"), log = $("log");
function setStatus(msg, cls="muted"){ st.textContent = msg || ""; st.className = "status " + cls; }
const LOG_SUCCESS_ONLY = true;
function addLog(text, ok=false){ if(LOG_SUCCESS_ONLY && !ok) return; const li=document.createElement("li"); li.textContent=text; log.prepend(li); if(log.children.length>80) log.removeChild(log.lastChild); }
function refocus(){ setTimeout(()=>{ $("ma").focus(); $("ma").select(); },0); }
function online(){ return navigator.onLine; }

/* ====== Beep ====== */
let __audioCtx=null;
function beepOK(){ try{ __audioCtx=__audioCtx||(new (window.AudioContext||window.webkitAudioContext)()); const o=__audioCtx.createOscillator(), g=__audioCtx.createGain(); o.type="sine"; o.frequency.value=880; g.gain.setValueAtTime(0.0001,__audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.2,__audioCtx.currentTime+0.01); g.gain.exponentialRampToValueAtTime(0.0001,__audioCtx.currentTime+0.12); o.connect(g); g.connect(__audioCtx.destination); o.start(); o.stop(__audioCtx.currentTime+0.13);}catch(e){} }

/* ====== Config & cache ====== */
const CFG_CACHE="cod_cfg_cache_v1";
let cfg={ url:"", key:"", table:"don_hang_kiot_cod", keyCol:"ma_vd", dateCol:"ngay_dong_hang", manage_url:"" };
function loadCache(){ try{ const raw=localStorage.getItem(CFG_CACHE); if(raw){ Object.assign(cfg, JSON.parse(raw)); return true; } }catch{} return false; }
function saveCache(){ try{ localStorage.setItem(CFG_CACHE, JSON.stringify(cfg)); }catch{} }
function applyPills(){
  $("pillTable").textContent = cfg.table||"don_hang_kiot_cod";
  $("pillCols").textContent  = (cfg.keyCol||"ma_vd")+" / "+(cfg.dateCol||"ngay_dong_hang");
  const a=$("manageLink"); if(cfg.manage_url){ a.href=cfg.manage_url; a.classList.remove("hidden"); } else { a.href="#"; a.classList.add("hidden"); }
}

/* ====== Nạp cấu hình — ƯU TIÊN /api/getConfig ====== */
function getInternalKey(){ try{ return (typeof window.getInternalKey==='function') ? window.getInternalKey() : ''; }catch{ return ''; } }

async function tryLoadFromServerless(){
  try{
    const r = await fetch('/api/getConfig', { headers: { 'x-internal-key': getInternalKey() } });
    if(!r.ok) return false;
    const j = await r.json();
    if(j.url && (j.anon || j.key)){
      cfg.url = j.url; cfg.key = j.anon || j.key;
      saveCache(); applyPills(); setStatus("Đã nạp cấu hình từ /api/getConfig", "ok");
      return true;
    }
    return false;
  }catch{ return false; }
}
function tryLoadFromJS(){
  if(window.COD_CONFIG && window.COD_CONFIG.url && window.COD_CONFIG.key){
    Object.assign(cfg, window.COD_CONFIG); saveCache(); applyPills(); setStatus("Đã nạp cấu hình từ JS", "ok"); return true;
  }
  return false;
}
async function tryLoadJSON(timeoutMs=500){
  if(location.protocol==="file:") return false;
  const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),timeoutMs);
  try{
    const res=await fetch('./cod_config.json',{cache:'no-store',signal:ctl.signal});
    if(!res.ok) return false;
    Object.assign(cfg, await res.json()); saveCache(); applyPills(); setStatus("Đã nạp cấu hình từ JSON","ok"); return true;
  }catch{ return false; } finally{ clearTimeout(t); }
}

/* ====== Supabase ====== */
const sbBadge=$("sb-ready"); function sbSet(msg,cls="muted"){ sbBadge.textContent="Supabase: "+msg; sbBadge.className="status "+cls; }
let db=null;
async function ensureDB(){
  if(!cfg.url || !cfg.key) throw new Error("Chưa cấu hình URL/KEY");
  if(!window.supabase) throw new Error("Supabase chưa sẵn sàng");
  if(!db) db = window.supabase.createClient(cfg.url, cfg.key);
  sbSet("sẵn sàng ✅","ok");
  return db;
}

/* ====== Đếm còn chưa đóng ====== */
async function updateRemainAll(){
  try{
    await ensureDB();
    const { count, error } = await db
      .from(cfg.table)
      .select('id',{count:'exact', head:true})
      .or(`${cfg.dateCol}.is.null,${cfg.dateCol}.eq.%22%22`)
      .in('id_trang_thai',[1,"1",7,"7"]);
    if(error) throw error;
    const el=$("remainNum"); if(el) el.textContent = count ?? 0;
  }catch(e){ console.warn('updateRemainAll:', e?.message||e); const el=$("remainNum"); if(el) el.textContent='—'; }
}

/* ====== Khởi tạo cấu hình (thứ tự ưu tiên) ====== */
(async ()=>{
  if(await tryLoadFromServerless()){ await updateRemainAll(); }
  else if(tryLoadFromJS()){ await updateRemainAll(); }
  else if(await tryLoadJSON()){ await updateRemainAll(); }
  else if(loadCache()){ applyPills(); setStatus("Đã nạp cấu hình từ cache","ok"); await updateRemainAll(); }
  else { setStatus("Chưa cấu hình Supabase","err"); }
})();

/* ====== Queue + mạng ====== */
const QKEY="cod_queue_v1"; let queue=[]; try{ const raw=localStorage.getItem(QKEY); if(raw) queue=JSON.parse(raw)||[]; }catch{ queue=[]; }
function saveQ(){ try{ localStorage.setItem(QKEY, JSON.stringify(queue)); }catch{} updateQueueBadge(); }
function enqueue(code){ queue.unshift({code,ts:Date.now()}); saveQ(); $("btnSync").classList.remove("hidden"); }
function updateQueueBadge(){ $("qCount").textContent=queue.length; if(queue.length===0)$("btnSync").classList.add("hidden"); }
const netDot=$("netDot"), netText=$("netText");
function updateNetBadge(){ if(online()){ netDot.classList.remove("off"); netDot.classList.add("on"); netText.textContent="Online"; } else { netDot.classList.remove("on"); netDot.classList.add("off"); netText.textContent="Offline"; } }
updateNetBadge(); updateQueueBadge();
window.addEventListener("online", ()=>{ updateNetBadge(); setStatus("✅ Đã có mạng. Tự đồng bộ hàng đợi…","ok"); if(queue.length>0) syncQueue(); });
window.addEventListener("offline", ()=>{ updateNetBadge(); setStatus("⚠️ Mất mạng — mã quét sẽ đưa vào hàng đợi.","warn"); });

/* ====== Webhook helper ====== */
async function sendWebhook(code){
  const url='https://dhsybbqoe.datadex.vn/webhook/hoadon';
  const payload={ action:"themmavd", ma_vd:code, at:new Date().toISOString() };
  try{
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const text=await res.text().catch(()=> ""); return { ok:res.ok, status:res.status, text };
  }catch(_){}
  try{
    const body=new URLSearchParams(payload).toString();
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
    const text=await res.text().catch(()=> ""); return { ok:res.ok, status:res.status, text };
  }catch(e){ return { ok:false, status:0, text:e?.message||'network error' }; }
}

/* ====== Submit chính ====== */
$("f").addEventListener("submit", async (e)=>{
  e.preventDefault();
  const code=($("ma").value||"").trim(); if(!code) return;
  const action=document.querySelector('input[name="actionType"]:checked')?.value||'dong';
  const inputEl=$("ma"); inputEl.readOnly=true;

  try{
    await ensureDB();
    if(action==='dong'){
      if(!online()){ enqueue(code); setStatus(`📦 Offline → đã đưa "${code}" vào hàng đợi.`,"warn"); addLog("QUEUE: "+code); inputEl.value=""; return; }
      setStatus("⏳ Đang xử lý…","muted");

      const { data:row, error:e1 } = await db.from(cfg.table).select('*').eq(cfg.keyCol,code).maybeSingle();
      if(e1) throw e1;
      if(!row){ setStatus("❌ Không tìm thấy mã này","err"); addLog("MISS: "+code); inputEl.select(); }
      else if(Number(row.id_trang_thai)===6){ setStatus(`❌ ${code} mã vận đơn này ĐÃ HỦY hỏi người ra đơn`,"err"); addLog("CANCELLED: "+code); }
      else if(row[cfg.dateCol] && String(row[cfg.dateCol]).trim()!==""){ setStatus(`⚠️ ${code} đã đóng: ${row[cfg.dateCol]}`,"warn"); addLog("ALREADY: "+code); }
      else{
        const stamp = (function(){ const now=new Date(); return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().replace('Z','+07:00'); })();
        const { error:e2 } = await db.from(cfg.table).update({ [cfg.dateCol]:stamp }).eq(cfg.keyCol,code);
        if(e2) throw e2;
        setStatus(`✅ Đã cập nhật ${code} — ${stamp}`,"ok"); addLog("UPDATED: "+code+" ("+stamp+")",true);
        inputEl.value=""; beepOK(); await updateRemainAll();
      }
    }else{
      if(!online()){ setStatus("❌ Offline — không thể gửi webhook.","err"); return; }
      const { data:row, error:e1 } = await db.from(cfg.table).select(cfg.keyCol).eq(cfg.keyCol,code).maybeSingle();
      if(e1) throw e1;
      if(row){ setStatus(`❌ Mã ${code} đã tồn tại — không gửi webhook.`,"err"); addLog("DUPLICATE: "+code); return; }

      setStatus("⏳ Gửi webhook thêm mã…","muted");
      const out=await sendWebhook(code);
      if(!out.ok){ setStatus(`❌ Webhook lỗi: ${out.status} ${out.text||""}`,"err"); addLog("WEBHOOK_FAIL: "+code); return; }
      setStatus(`✅ Webhook OK — mã: ${code}`,"ok"); addLog("WEBHOOK: "+code,true);
      inputEl.value=""; beepOK();
    }
  }catch(err){
    if(action==='dong'){ enqueue(code); setStatus(`⚠️ Lỗi/Timeout → đã đưa "${code}" vào hàng đợi. ${err?.message||err}`,"warn"); addLog("QUEUE(err): "+code); }
    else{ setStatus(`❌ Lỗi khi xử lý Thêm mới: ${err?.message||err}`,"err"); }
  }finally{
    inputEl.readOnly=false; refocus();
    if(online() && queue.length>0){ setTimeout(syncQueue,200); }
  }
});

/* ====== Đồng bộ hàng đợi ====== */
$("btnSync").addEventListener("click", syncQueue);
async function syncQueue(){
  if(queue.length===0){ setStatus("Hàng đợi trống.","ok"); $("btnSync").classList.add("hidden"); return; }
  if(!online()){ setStatus("Đang offline, không thể đồng bộ.","warn"); return; }
  try{ await ensureDB(); }catch(e){ setStatus("Chưa cấu hình hoặc lỗi Supabase: "+e.message,"err"); return; }

  setStatus(`⏳ Đồng bộ ${queue.length} mục…`,"muted");
  const remain=[];
  for(const item of queue){
    try{
      const code=item.code;
      const { data:row, error:e1 } = await db.from(cfg.table).select('*').eq(cfg.keyCol,code).maybeSingle();
      if(e1){ remain.push(item); continue; }
      if(!row){ addLog("MISS(sync): "+code); continue; }
      if(row[cfg.dateCol] && String(row[cfg.dateCol]).trim()!==""){ addLog("SKIP(sync already): "+code); continue; }
      const stamp = (function(){ const now=new Date(); return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().replace('Z','+07:00'); })();
      const { error:e2 } = await db.from(cfg.table).update({ [cfg.dateCol]:stamp }).eq(cfg.keyCol,code);
      if(e2){ remain.push(item); continue; }
      addLog("SYNCED: "+code+" ("+stamp+")",true);
    }catch{ remain.push(item); }
  }
  queue=remain; saveQ();
  setStatus(remain.length===0?"✅ Đồng bộ xong.":"⚠️ Một số mục chưa đồng bộ, thử lại.", remain.length===0?"ok":"warn");
  if(queue.length===0) $("btnSync").classList.add("hidden");
  await updateRemainAll();
}

/* ====== Khóa/Mở cấu hình (tuỳ chọn) ====== */
const PIN="131732";
const cfgForm=$("cfgForm"), btnUnlock=$("btnUnlock"), btnSaveLock=$("btnSaveLock"), btnForget=$("btnForget"), cfgState=$("cfgState"), cfgHint=$("cfgHint");
function fillCfgInputs(){ $("cfgUrl").value=cfg.url||""; $("cfgKey").value=cfg.key||""; $("cfgTable").value=cfg.table||""; $("cfgKeyCol").value=cfg.keyCol||""; $("cfgDateCol").value=cfg.dateCol||""; $("cfgManageUrl").value=cfg.manage_url||""; }
function applyFromInputs(){ cfg.url=$("cfgUrl").value.trim(); cfg.key=$("cfgKey").value.trim(); cfg.table=($("cfgTable").value.trim()||"don_hang_kiot_cod"); cfg.keyCol=($("cfgKeyCol").value.trim()||"ma_vd"); cfg.dateCol=($("cfgDateCol").value.trim()||"ngay_dong_hang"); cfg.manage_url=$("cfgManageUrl").value.trim(); }
function lockUI(){ cfgForm.classList.add("hidden"); btnSaveLock.classList.add("hidden"); btnForget.classList.add("hidden"); cfgHint.classList.add("hidden"); btnUnlock.classList.remove("hidden"); cfgState.textContent="Đang khóa"; }
function unlockUI(){ fillCfgInputs(); cfgForm.classList.remove("hidden"); btnSaveLock.classList.remove("hidden"); btnForget.classList.remove("hidden"); cfgHint.classList.remove("hidden"); btnUnlock.classList.add("hidden"); cfgState.textContent="Đang mở khóa"; }
btnUnlock.addEventListener("click",()=>{ const pin=prompt("Nhập PIN để mở khóa:"); if(pin===PIN){ unlockUI(); } else { alert("PIN không đúng."); } });
btnSaveLock.addEventListener("click",()=>{ applyFromInputs(); saveCache(); applyPills(); lockUI(); setStatus("Đã lưu cấu hình & khóa lại.","ok"); });
btnForget.addEventListener("click",()=>{ if(confirm("Xóa cấu hình đã lưu trong trình duyệt?")){ localStorage.removeItem(CFG_CACHE); setStatus("Đã quên cấu hình lưu cache.","warn"); }});

/* Khởi động */
lockUI(); refocus();
['radDong','radThem'].forEach(id=>{ const el=$(id); if(!el) return; el.addEventListener('click',()=>setTimeout(refocus,0)); el.addEventListener('change',()=>setTimeout(refocus,0)); });
