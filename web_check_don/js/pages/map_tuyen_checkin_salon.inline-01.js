
const formParams = new URLSearchParams(location.search);
if (formParams.has("ma_kh") || formParams.get("add") === "1") {
  const template = document.getElementById("customerFormTemplate");
  const content = template.content.cloneNode(true);
  document.body.replaceChildren(content);
  const formStyle = document.createElement("style");
  formStyle.textContent = "\n*{box-sizing:border-box}body{margin:0;background:#f1f2f4;color:#172033;font:15px system-ui,sans-serif}main{max-width:540px;margin:12px auto;background:white;border:1px solid #e1e5eb;border-radius:12px;box-shadow:0 12px 30px #0002}header{padding:12px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #ddd;font-weight:800;font-size:17px}form{padding:12px}label{display:block;font-weight:750;font-size:12px;margin-bottom:4px}input,select,textarea{width:100%;min-width:0;border:1px solid #cbd2dc;border-radius:8px;padding:9px;font:inherit;background:white;color:#111827}textarea{min-height:62px;resize:vertical}.row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.three{grid-template-columns:repeat(3,minmax(0,1fr))}.field,.row{margin-bottom:9px}.row .field{margin:0}button{border:0;border-radius:8px;cursor:pointer;font:inherit;font-weight:800;padding:11px}button:disabled{opacity:.5;cursor:default}#save{background:#16a34a;color:white}#gps{background:#2563eb;color:white}#close{background:#f3f4f6}#msg{padding:10px;border-radius:8px;background:#e5e7eb;margin-top:10px;overflow-wrap:anywhere}.ok{background:#dcfce7!important;color:#166534}.err{background:#fee2e2!important;color:#991b1b}small{color:#64748b}hr{border:0;border-top:1px solid #ddd;margin:12px 0}\n\nhtml,body{height:auto;min-height:100%;overflow:auto} body{visibility:visible} @media(max-width:560px){main{margin:10px}}";
  document.head.appendChild(formStyle);
  document.title = "Form khách hàng";
(async function(){
const $=id=>document.getElementById(id);const msg=(t,c='')=>{$('msg').textContent=t;$('msg').className=c};
$('close').onclick=()=>{window.close(); if(!window.closed) location.href='./map_tuyen_checkin_salon.html';};
if(typeof window.checkLogin!=='function'||!await window.checkLogin())throw new Error('Chưa đăng nhập');
let key = (formParams.get('ma_kh') || '').trim();
let adding = formParams.get('add') === '1' && !key;
$('title').textContent = adding ? 'Form khách hàng — Thêm vị trí' : (key ? 'Form khách hàng — Mã KH: ' + key : 'Form khách hàng — thiếu mã KH');
if (!adding && !key) throw new Error('Thiếu ma_kh trên URL. Hãy mở lại từ bản đồ mới.');
if (adding) {
  $('ma_kh').readOnly=false;
  $('ma_kh').placeholder='Để trống: tự sinh mã';
  $('save').textContent='Lưu thêm';
  $('Da_mua_hang').value='';
}
  const internalKey = typeof window.getInternalKey === "function"
    ? String(window.getInternalKey() ?? "").trim()
    : "";

  async function loadSupabaseConfigSafe() {
    let cfg = null;

    // 1) Ưu tiên API trực tiếp
    try {
      const resp = await fetch("/api/getConfig", {
        method: "GET",
        headers: internalKey
          ? { "x-internal-key": internalKey }
          : {},
        cache: "no-store"
      });

      if (resp.ok) {
        cfg = await resp.json();
      } else {
        console.warn("[MAP_CHECKIN] /api/getConfig HTTP:", resp.status);
      }
    } catch (err) {
      console.warn("[MAP_CHECKIN] Không gọi được /api/getConfig:", err);
    }

    // 2) Lấy URL từ API
    let rawUrl =
      cfg?.url ??
      cfg?.SUPABASE_URL ??
      cfg?.supabaseUrl ??
      cfg?.supabase_url ??
      "";

    // 3) Lấy ANON từ API
    let rawAnon =
      cfg?.anon ??
      cfg?.key ??
      cfg?.SUPABASE_ANON ??
      cfg?.SUPABASE_ANON_KEY ??
      cfg?.supabaseAnon ??
      cfg?.supabase_anon ??
      cfg?.supabase_anon_key ??
      "";

    // 4) Fallback sang window.getConfig()
    if (!rawUrl && typeof window.getConfig === "function") {
      try {
        rawUrl = window.getConfig("url") ?? "";
      } catch (e) {}
    }

    if (!rawAnon && typeof window.getConfig === "function") {
      try {
        rawAnon = window.getConfig("anon") ?? "";
      } catch (e) {}
    }

    const url = String(rawUrl ?? "").trim();
    const anon = String(rawAnon ?? "").trim();

    console.log("[MAP_CHECKIN] CONFIG NHẬN ĐƯỢC:", {
      url,
      co_anon: !!anon,
      anon_length: anon.length
    });

    if (!url) {
      throw new Error(
        "Không lấy được Supabase URL từ /api/getConfig"
      );
    }

    if (!/^https:\/\//i.test(url)) {
      throw new Error(
        "Supabase URL không hợp lệ: " + url
      );
    }

    if (!anon) {
      throw new Error(
        "Không lấy được SUPABASE_ANON_KEY từ /api/getConfig"
      );
    }

    return { url, anon };
  }

  const supabaseConfig = await loadSupabaseConfigSafe();

  if (!window.supabase?.createClient) {
    throw new Error("Chưa load thư viện Supabase JS");
  }

  const supabase = window.supabase.createClient(
    supabaseConfig.url,
    supabaseConfig.anon,
    {
      global: {
        headers: internalKey
          ? { "x-internal-key": internalKey }
          : {}
      }
    }
  );


const fields = ['ma_kh','dien_thoai','ten_kh','dia_chi','phuong_xa','lng','lat','so_luong_guong_ghe','mo_ta'];
const READ_VIEW = 'sql_nv_checkin_khach_hang';
const WRITE_TABLE = 'nv_checkin_khach_hang';
const columns = [...fields, 'ma_nv','ten_nhan_vien','Da_mua_hang'].join(',');
let saving = false, locating = false, loaded = false;
function syncButtons(){
  $('save').disabled = !loaded || saving || locating;
  $('gps').disabled = !loaded || saving || locating;
}
async function load(){
  let data = {};
  if (!adding) {
    const result = await supabase.from(READ_VIEW).select(columns).eq('ma_kh',key).single();
    if(result.error) throw result.error;
    data = result.data;
    if(!data || String(data.ma_kh)!==key) throw new Error('Không tìm thấy đúng mã khách hàng.');
  }
  const {data:staff,error:staffError} = await supabase.from('kv_nhan_vien')
    .select('ma_nv,ten_nv').eq('hoat_dong',true).order('ten_nv');
  if(staffError) throw staffError;
  fields.forEach(f=>$(f).value=data[f]??'');
  $('Da_mua_hang').value=data.Da_mua_hang==null?'':String(data.Da_mua_hang);
  const sel=$('ma_nv');
  sel.replaceChildren(new Option('Nhân viên',''));
  for(const n of staff||[]){
    const code=String(n.ma_nv??'').trim();
    if(code && ![...sel.options].some(o=>o.value===code))
      sel.add(new Option(String(n.ten_nv??'').trim() || 'Chưa có tên ('+code+')',code));
  }
  const current=String(data.ma_nv??'');
  if(current){
    let opt=[...sel.options].find(o=>o.value===current);
    const name=String(data.ten_nhan_vien??'').trim();
    if(opt){if(name) opt.textContent=name;}
    else sel.add(new Option(name || 'Chưa tìm thấy tên ('+current+')',current));
  }
  sel.value=current;
  $('title').textContent=adding?'Form khách hàng — Thêm vị trí':'Form khách hàng — Mã KH: '+key;
  loaded=true;syncButtons();msg(adding?'Nhập thông tin khách hàng mới, lấy vị trí rồi bấm Lưu thêm.':'Đã tải dữ liệu.',adding?'':'ok');
}
await load();
$('gps').onclick=()=>{
  if(saving||locating||!loaded)return;
  if(!navigator.geolocation){msg('Thiết bị không hỗ trợ GPS','err');return;}
  locating=true;syncButtons();msg('Đang lấy vị trí...');
  navigator.geolocation.getCurrentPosition(p=>{
    $('lat').value=String(p.coords.latitude);$('lng').value=String(p.coords.longitude);
    locating=false;syncButtons();msg('Đã lấy vị trí. Bấm '+(adding?'Lưu thêm':'Lưu cập nhật')+' để lưu.','ok');
  },e=>{locating=false;syncButtons();msg(e.message,'err');},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
};
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(!loaded||saving||locating)return;
  saving=true;syncButtons();let saved=false;
  try{
    const payload={};
    for(const f of fields)if(f!=='ma_kh')payload[f]=$(f).value.trim();
    const count=payload.so_luong_guong_ghe;
    if(count!=='' && (!Number.isInteger(Number(count))||Number(count)<0||Number(count)>2147483647))
      throw new Error('Số gương/ghế phải là số nguyên không âm hợp lệ.');
    payload.so_luong_guong_ghe=count===''?null:Number(count);
    payload.ma_nv=$('ma_nv').value||null;
    payload.Da_mua_hang=$('Da_mua_hang').value===''?null:$('Da_mua_hang').value==='true';
    for(const [f,max] of [['lat',90],['lng',180]])
      if(payload[f]!==''&&(!Number.isFinite(Number(payload[f]))||Math.abs(Number(payload[f]))>max))
        throw new Error('Tọa độ không hợp lệ: '+f);
    if (adding) {
      if(!payload.ten_kh) throw new Error('Vui lòng nhập tên khách hàng.');
      if(!payload.ma_nv) throw new Error('Vui lòng chọn nhân viên.');
      if(!payload.lat || !payload.lng || Number(payload.lat)===0 || Number(payload.lng)===0)
        throw new Error('Vui lòng nhập hoặc lấy tọa độ hợp lệ.');
      // Mã theo mẫu hiện có: ma_nv_yyyyMMddHHmmss (giờ Việt Nam).
      const stamp = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()).replace(/\D/g,'');
      const newKey = $('ma_kh').value.trim() || payload.ma_nv+'_'+stamp;
      const {data:matches,error:checkError}=await supabase.from(WRITE_TABLE).select('ma_kh').eq('ma_kh',newKey).limit(1);
      if(checkError) throw checkError;
      if(matches?.length) throw new Error('Mã khách hàng đã tồn tại. Hãy nhập mã khác hoặc để trống để tự sinh mã mới.');
      const {data:created,error}=await supabase.from(WRITE_TABLE).insert({...payload,ma_kh:newKey,con_hoat_dong:true}).select('ma_kh');
      if(error) throw new Error(error.code==='23505'?'Mã khách hàng đã tồn tại. Hãy thử mã khác.':error.message);
      if(created?.length!==1 || String(created[0].ma_kh)!==newKey) throw new Error('Không xác nhận được bản ghi mới. Kiểm tra lại trước khi lưu thêm.');
      saved=true;
      // Chuyển sang chế độ sửa sau khi tạo, tránh INSERT lần thứ hai.
      key=newKey; adding=false;
      $('ma_kh').value=key; $('ma_kh').readOnly=true;
      $('ma_kh').placeholder=''; $('save').textContent='Lưu cập nhật';
      $('title').textContent='Form khách hàng — Mã KH: '+key;
      try {
        const url=new URL(location.href);
        url.searchParams.delete('add');url.searchParams.set('ma_kh',key);
        history.replaceState(null,'',url.href);
      }catch{}
      try{window.opener?.postMessage({type:'SALON_LOCATION_ADDED',ma_kh:key},location.origin);}catch{}
      msg('Đã lưu thêm vị trí khách hàng thành công.','ok');
      return;
    }
    // Kiểm tra mã khách hàng trước khi UPDATE; không sử dụng cột id.
    const {data:matches,error:checkError}=await supabase.from(WRITE_TABLE)
      .select('ma_kh').eq('ma_kh',key).limit(2);
    if(checkError)throw checkError;
    if(matches?.length!==1)throw new Error('Mã khách hàng không tồn tại hoặc bị trùng. Dừng cập nhật.');
    const {data:changed,error}=await supabase.from(WRITE_TABLE)
      .update(payload).eq('ma_kh',key).select('ma_kh');
    if(error)throw error;
    if(changed?.length!==1)throw new Error('Không xác nhận được cập nhật đúng một khách hàng.');
    saved=true;
    await load();msg('Đã lưu cập nhật.','ok');
  }catch(e){
    msg((saved?'Đã lưu nhưng không tải lại được dữ liệu: ':'Lỗi cập nhật: ')+(e.message||e),'err');
  }finally{saving=false;syncButtons();}
};
})().catch(e=>{const m=document.getElementById('msg');m.textContent='Lỗi: '+(e.message||e);m.className='err';});

} else {
(async function(){

  /* =========================
     CHECK ĐĂNG NHẬP
     Chỉ đối chiếu:
     - ma_nv
     - mat_khau
  ========================= */
  if (typeof window.checkLogin !== "function") {
    throw new Error("Không tìm thấy check_login.js");
  }

  const loginOk = await window.checkLogin();

  if (!loginOk) {
    throw new Error("Not logged in");
  }

  const currentMaNV = String(loginOk.ma_nv || "").trim();
  const currentTenNV = String(loginOk.ten_nv || "").trim();

  if (!currentMaNV) {
    throw new Error("Missing ma_nv");
  }

  console.log(
    "[MAP_CHECKIN] LOGIN OK:",
    currentMaNV,
    currentTenNV
  );

  /* Chỉ hiện trang sau khi xác thực hợp lệ */
  document.body.classList.add("ready");

  /* =========================
     LẤY CẤU HÌNH SUPABASE AN TOÀN
     - Ưu tiên gọi thẳng /api/getConfig
     - Hỗ trợ nhiều tên field
     - Fallback sang window.getConfig()
     - Chỉ dùng anon key
  ========================= */

  const internalKey = typeof window.getInternalKey === "function"
    ? String(window.getInternalKey() ?? "").trim()
    : "";

  async function loadSupabaseConfigSafe() {
    let cfg = null;

    // 1) Ưu tiên API trực tiếp
    try {
      const resp = await fetch("/api/getConfig", {
        method: "GET",
        headers: internalKey
          ? { "x-internal-key": internalKey }
          : {},
        cache: "no-store"
      });

      if (resp.ok) {
        cfg = await resp.json();
      } else {
        console.warn("[MAP_CHECKIN] /api/getConfig HTTP:", resp.status);
      }
    } catch (err) {
      console.warn("[MAP_CHECKIN] Không gọi được /api/getConfig:", err);
    }

    // 2) Lấy URL từ API
    let rawUrl =
      cfg?.url ??
      cfg?.SUPABASE_URL ??
      cfg?.supabaseUrl ??
      cfg?.supabase_url ??
      "";

    // 3) Lấy ANON từ API
    let rawAnon =
      cfg?.anon ??
      cfg?.key ??
      cfg?.SUPABASE_ANON ??
      cfg?.SUPABASE_ANON_KEY ??
      cfg?.supabaseAnon ??
      cfg?.supabase_anon ??
      cfg?.supabase_anon_key ??
      "";

    // 4) Fallback sang window.getConfig()
    if (!rawUrl && typeof window.getConfig === "function") {
      try {
        rawUrl = window.getConfig("url") ?? "";
      } catch (e) {}
    }

    if (!rawAnon && typeof window.getConfig === "function") {
      try {
        rawAnon = window.getConfig("anon") ?? "";
      } catch (e) {}
    }

    const url = String(rawUrl ?? "").trim();
    const anon = String(rawAnon ?? "").trim();

    console.log("[MAP_CHECKIN] CONFIG NHẬN ĐƯỢC:", {
      url,
      co_anon: !!anon,
      anon_length: anon.length
    });

    if (!url) {
      throw new Error(
        "Không lấy được Supabase URL từ /api/getConfig"
      );
    }

    if (!/^https?:\/\//i.test(url)) {
      throw new Error(
        "Supabase URL không hợp lệ: " + url
      );
    }

    if (!anon) {
      throw new Error(
        "Không lấy được SUPABASE_ANON_KEY từ /api/getConfig"
      );
    }

    return { url, anon };
  }

  const supabaseConfig = await loadSupabaseConfigSafe();

  if (!window.supabase?.createClient) {
    throw new Error("Chưa load thư viện Supabase JS");
  }

  const supabase = window.supabase.createClient(
    supabaseConfig.url,
    supabaseConfig.anon,
    {
      global: {
        headers: internalKey
          ? { "x-internal-key": internalKey }
          : {}
      }
    }
  );

  // Only the visible salon map should prevent automatic screen sleep.
  function keepMapAwake(){
    if(!navigator.wakeLock?.request) return;
    let lock=null, pending=false, active=true, retry;
    const visible=()=>active && document.visibilityState==='visible';
    async function acquire(){
      if(!visible() || pending || lock) return;
      pending=true;
      try {
        const next=await navigator.wakeLock.request('screen');
        if(!visible()){ await next.release(); return; }
        lock=next;
        next.addEventListener('release',()=>{
          if(lock!==next) return;
          lock=null;
          if(visible()) retry=setTimeout(acquire,3000);
        },{once:true});
      } catch { /* Retry on the next interaction if power settings allow. */ }
      finally { pending=false; }
    }
    function sync(){
      clearTimeout(retry);
      if(visible()){ void acquire(); return; }
      const prev=lock;
      lock=null;
      if(prev) void prev.release().catch(()=>{});
    }
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('pagehide',()=>{active=false;sync();});
    window.addEventListener('pageshow',()=>{active=true;sync();});
    window.addEventListener('pointerup',acquire,{passive:true});
    sync();
  }
  keepMapAwake();

  const map = L.map("map", { zoomControl:false, rotate:true, bearing:0, rotateControl:false, touchRotate:false, shiftKeyRotate:false, compassBearing:false }).setView([20.85,106.68], 12);

  // Nền bản đồ OpenStreetMap phổ biến, không cần API key.
  // Giữ attribution để tuân thủ điều khoản sử dụng của OpenStreetMap.
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  function esc(v){
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;",
      "<":"&lt;",
      ">":"&gt;",
      '"':"&quot;",
      "'":"&#039;"
    }[c]));
  }

  function toNumber(v, fallback = 0){
    if (v === null || v === undefined || v === "") return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function normalizePhone(v){
    return String(v || "").replace(/\D/g, "").trim();
  }

  function normalizeText(v){
    return String(v || "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/\s+/g, " ");
  }

  function getWardCityLabel(row){
    const ward = String(row.phuong_xa || "").trim();
    const city = String(row.thanh_pho || "").trim();
    if (ward && city) return `${ward} - ${city}`;
    if (ward) return ward;
    if (city) return city;
    return "";
  }

  function isBought(v){
    if (v === true) return true;
    if (v === false) return false;
    const s = String(v || "").trim().toLowerCase();
    return s === "true" || s === "1" || s === "yes" || s === "đã mua hàng" || s === "da mua hang";
  }

  function getLevel(row){
    const hasPhone = normalizePhone(row.dien_thoai) !== "";
    const checkinMonth = toNumber(row.checkin_thang, 0);

    if (checkinMonth > 0) return "3";
    if (hasPhone) return "2";
    return "1";
  }

  function getColor(row){
    const level = getLevel(row);
    if (level === "3") return "purple";
    if (level === "2") return "orange";
    return "red";
  }

  function getMarkerClass(color){
    if (color === "purple") return "mk-purple";
    if (color === "orange") return "mk-orange";
    return "mk-red";
  }

  function getMarkerLabel(row, index){
    const n = toNumber(row.checkin_thang, 0);
    if (n > 0) return n;
    return index + 1;
  }

  async function fetchAllRows() {
    const pageSize = 1000;
    let from = 0;
    let allRows = [];

    while (true) {
      const { data, error } = await supabase
        .from("sql_nv_checkin_khach_hang")
        .select("lat,lng,ten_kh,ma_kh,dia_chi,phuong_xa,thanh_pho,dien_thoai,ma_nv,ten_nhan_vien,Da_mua_hang,checkin_thang,con_hoat_dong")
        .eq("con_hoat_dong", true)
        .order("ma_kh", {ascending:true})
        .range(from, from + pageSize - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      allRows.push(...data);

      if (data.length < pageSize) break;
      from += pageSize;
    }

    return allRows;
  }

  async function fetchAllCheckinRows() {
    const pageSize = 1000;
    let from = 0;
    let allRows = [];

    while (true) {
      const { data, error } = await supabase
        .from("nv_checkin")
        .select("ma_kh")
        .range(from, from + pageSize - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      allRows.push(...data);

      if (data.length < pageSize) break;
      from += pageSize;
    }

    return allRows;
  }

  const [data,checkinHistory] = await Promise.all([fetchAllRows(),fetchAllCheckinRows()]);
  const tongCheckinTheoKH = new Map();

  checkinHistory.forEach(r => {
    const khKey = String(r.ma_kh || "").trim();
    if (!khKey) return;
    const current = tongCheckinTheoKH.get(khKey) || 0;
    tongCheckinTheoKH.set(khKey, current + 1);
  });

  let points = [];

  const pointByMaKh = new Map();

  data.forEach((r,i)=>{
    const lat = parseFloat(String(r.lat ?? "").trim());
    const lng = parseFloat(String(r.lng ?? "").trim());
    if(!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const stt = getMarkerLabel(r, i);
    const level = getLevel(r);
    const color = getColor(r);
    const markerClass = getMarkerClass(color);
    const bought = isBought(r.Da_mua_hang);

    const icon = L.divIcon({
      html:`<div class="${markerClass}">${esc(stt)}</div>`,
      iconSize:[26,26],
      iconAnchor:[13,13],
      className:""
    });

    const rowMaKh = String(r.ma_kh || "").trim();
    const wardCityLabel = getWardCityLabel(r);
    const mk = L.marker([lat,lng],{icon}).bindPopup(()=>{
    const googleMapLink = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
    const formURL = new URL(window.location.pathname, window.location.origin);
    formURL.searchParams.set("ma_kh", String(r.ma_kh));
    formURL.searchParams.set("v", "5");
    const formLink = formURL.href;
    const tongCheckinKH = tongCheckinTheoKH.get(rowMaKh) || 0;
    return `
      <b>${esc(r.ten_kh || "Không tên")}</b><br>
      Mã KH: ${esc(r.ma_kh || "")}<br>
      Địa chỉ: ${esc(r.dia_chi || "")}<br>
      Phường/TP: ${esc(wardCityLabel)}<br>
      ĐT: ${esc(r.dien_thoai || "")}<br>
      NV: ${esc(r.ten_nhan_vien || r.ma_nv || "")}<br>
      Tổng check-in KH: <b>${esc(tongCheckinKH)}</b><br>
      Checkin tháng: <b>${esc(toNumber(r.checkin_thang, 0))}</b><br>
      Cấp độ: <b>${esc(level)}</b><br>
      Màu: <b>${
        color === "purple" ? "Tím" :
        color === "orange" ? "Cam" :
        "Đỏ"
      }</b><br>
      Mua hàng: <b>${bought ? "Đã mua" : "Chưa mua"}</b><br>
      Còn hoạt động: <b>${r.con_hoat_dong === false ? "Không" : "Có"}</b>

      <br><br>
      <button type="button"
         data-form-link="${esc(formLink)}"
         style="display:block;width:100%;padding:10px 12px;background:#16a34a;color:white;text-align:center;border:0;border-radius:8px;text-decoration:none;font-weight:700;cursor:pointer;">
         Mở form khách hàng
      </button>

      ${rowMaKh ? `<button type="button"
         data-stop-id="${esc(rowMaKh)}"
         style="display:block;width:100%;margin-top:8px;padding:10px 12px;background:#dc2626;color:white;text-align:center;border:0;border-radius:8px;text-decoration:none;font-weight:700;cursor:pointer;">
         Ngừng hoạt động
      </button>` : ""}

      <a href="${googleMapLink}"
         target="_blank"
         rel="noopener"
         style="display:block;margin-top:8px;padding:10px 12px;background:#2563eb;color:white;text-align:center;border-radius:8px;text-decoration:none;font-weight:700;">
         📍 Chỉ đường Google Map
      </a>
    `;
    });

    const point = {
      stt,
      lat,
      lng,
      marker: mk,
      matched:true,
      color,
      level,
      bought,
      nvCode: String(r.ma_nv || "").trim(),
      nvName: String(r.ten_nhan_vien || "").trim(),
      nvPhone: String(r.dien_thoai || "").trim(),
      wardKey: normalizeText(wardCityLabel),
      wardLabel: wardCityLabel,
      row: r
    };

    points.push(point);
    if (rowMaKh) pointByMaKh.set(rowMaKh, point);


  });

  async function stopActiveByMaKh(maKh){
    const stopId = String(maKh || "").trim();
    if (!stopId) return;

    const point = pointByMaKh.get(stopId);
    const tenKh = point?.row?.ten_kh || "khách hàng này";

    const ok = confirm(`Bạn muốn ${tenKh} ngừng hoạt động địa chỉ này?`);
    if (!ok) return;

    const { data: changed, error } = await supabase
      .from("nv_checkin_khach_hang")
      .update({
        con_hoat_dong: false,
        ngay_huy_hoat_dong: new Date().toLocaleString('sv-SE', {
          timeZone: 'Asia/Ho_Chi_Minh'
        }).replace(' ', 'T'),
        ma_nv_huy_hoat_dong: currentMaNV
      })
      .eq("ma_kh", stopId)
      .select("ma_kh");

    if (error) {
      alert("Lỗi cập nhật: " + error.message);
      return;
    }

    if (changed?.length !== 1) { alert("Không xác nhận được cập nhật khách hàng."); return; }
    if (point) {
      point.row.con_hoat_dong = false;
      if (map.hasLayer(point.marker)) map.removeLayer(point.marker);
      point.marker.closePopup();
    }
  }

  let customerFormWindow = null;
  window.addEventListener('message', e=>{
    if(e.origin!==location.origin || !customerFormWindow || e.source!==customerFormWindow) return;
    if(e.data?.type==='SALON_LOCATION_ADDED' && e.data.ma_kh) location.reload();
  });
  function openCustomerForm(url){
    const sw = window.screen.availWidth || window.screen.width || window.innerWidth || 430;
    const sh = window.screen.availHeight || window.screen.height || window.innerHeight || 760;
    const w = Math.min(520, Math.max(320, sw - 24));
    const h = Math.min(820, Math.max(520, sh - 48));
    const left = Math.max(0, Math.round((sw - w) / 2));
    const top = Math.max(0, Math.round((sh - h) / 2));

    customerFormWindow = window.open(
      url,
      "formKhachHang",
      `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
    if(!customerFormWindow) location.assign(url);
  }
  const addLocationButton = document.getElementById('btnAddLocation');
  addLocationButton.addEventListener('click', ()=>{
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('add','1');
    openCustomerForm(url.href);
  });
  addLocationButton.disabled=false;

  document.addEventListener("click", e => {
    const formBtn = e.target.closest("[data-form-link]");
    if (formBtn) {
      e.preventDefault();
      openCustomerForm(formBtn.dataset.formLink);
      return;
    }

    const btn = e.target.closest("[data-stop-id]");
    if (!btn) return;

    e.preventDefault();
    stopActiveByMaKh(btn.dataset.stopId);
  });

  // Limit Leaflet layers to the viewport plus a margin for panning.
  let drawFrame=0;
  function refreshMarkers(){
    cancelAnimationFrame(drawFrame);
    const bounds=map.getBounds().pad(0.25);
    const add=[];
    for(const p of points){
      const show=p.matched && p.row.con_hoat_dong!==false && bounds.contains([p.lat,p.lng]);
      if(show){
        if(!map.hasLayer(p.marker)) add.push(p);
      } else if(map.hasLayer(p.marker)) map.removeLayer(p.marker);
    }
    let i=0;
    function batch(){
      const end=performance.now()+6;
      while(i<add.length){
        const p=add[i++];
        if(p.row.con_hoat_dong!==false) p.marker.addTo(map);
        if(performance.now()>=end) break;
      }
      if(i<add.length) drawFrame=requestAnimationFrame(batch);
    }
    if(add.length) drawFrame=requestAnimationFrame(batch);
  }
  if(points.length) map.fitBounds(points.map(p=>[p.lat,p.lng]),{padding:[50,50],maxZoom:18,animate:false});
  map.on('moveend resize',refreshMarkers);
  refreshMarkers();


  // GPS + la bàn + heading-up. Các marker khách hàng giữ nguyên.
  let userMarker = null, userCircle = null;
  let lastLat = null, lastLng = null;
  let following = true, centered = false;
  let heading = null, compassAt = 0, gpsHeading = null;
  let compassStarted = false, watchId = null;
  let lastDraw = 0;
  const gpsBtn = document.getElementById("gpsBtn");
  const canRotate = typeof map.setBearing === "function";
  const norm = v => ((v % 360) + 360) % 360;
  const delta = (a,b) => ((b-a+540)%360)-180;
  function updateButton(){
    gpsBtn.classList.toggle("following", following);
    gpsBtn.title = following ? "Đang bám GPS — chạm để về vị trí và cấp quyền la bàn" : "Bật lại bám GPS và la bàn";
    gpsBtn.setAttribute("aria-pressed", String(following));
  }
  function drawHeading(){
    if (following && canRotate && heading !== null) map.setBearing(norm(-heading));
    const el = userMarker?.getElement()?.querySelector(".gps-arrow");
    if (!el) return;
    el.classList.toggle("has-heading", heading !== null);
    const bearing = canRotate ? map.getBearing() : 0;
    el.style.transform = `rotate(${heading === null ? 0 : norm(heading + bearing)}deg)`;
  }
  function acceptHeading(value){
    if (!Number.isFinite(value)) return;
    value = norm(value);
    const now = performance.now();
    if (heading !== null && now-lastDraw < 80) return;
    if (heading !== null && Math.abs(delta(heading,value)) < 2) return;
    heading = heading === null ? value : norm(heading + delta(heading,value)*0.45);
    lastDraw = now;
    drawHeading();
  }
  function onOrientation(e){
    let h = null;
    if (Number.isFinite(e.webkitCompassHeading) && e.webkitCompassHeading >= 0 && !(e.webkitCompassAccuracy < 0)) {
      h = e.webkitCompassHeading;
    } else if ((e.absolute === true || e.type === "deviceorientationabsolute") && Number.isFinite(e.alpha)) {
      h = 360-e.alpha;
    }
    if (h === null) return; // Không dùng alpha tương đối như hướng Bắc thật.
    const screenAngle = screen.orientation?.angle ?? window.orientation ?? 0;
    compassAt = Date.now();
    acceptHeading(h + screenAngle);
  }
  async function startCompass(fromClick = false){
    if (compassStarted || !window.DeviceOrientationEvent) return;
    try {
      if (typeof DeviceOrientationEvent.requestPermission === "function") {
        if (!fromClick) return;
        if (await DeviceOrientationEvent.requestPermission() !== "granted") {
          alert("Chưa được cấp quyền la bàn. GPS vẫn hoạt động; hướng di chuyển sẽ dùng GPS khi có dữ liệu.");
          return;
        }
      }
      window.addEventListener("deviceorientationabsolute", onOrientation, true);
      window.addEventListener("deviceorientation", onOrientation, true);
      compassStarted = true;
    } catch (err) { console.warn("[GPS] La bàn:", err); }
  }
  // Chỉ ghi tọa độ thiết bị, không sử dụng điểm được chọn trên bản đồ.
  const sharing=document.getElementById('shareGPS');
  let sharingOn=!!currentMaNV, tickId, latestFix, generation=0, sending=false;
  function showSharing(label,state=''){
    sharing.hidden=false;
    sharing.dataset.state=state;
    if(sharing.textContent!==label) sharing.textContent=label;
  }
  async function sendLocation(){
    if(!sharingOn || document.hidden || sending) return;
    const run=generation;
    sending=true;
    try {
      const fix=latestFix && Date.now()-latestFix.timestamp<5000 ? latestFix :
        await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,
          {enableHighAccuracy:true,maximumAge:0,timeout:8500}));
      const {sessionApi}=await import('/js/session_client.js?v=20261220-session');
      if(run!==generation || document.hidden || !sharingOn) return;
      if(Math.abs(Date.now()-fix.timestamp)>10000) throw new Error('GPS cũ');
      const result=await sessionApi('salon_location',{employee:currentMaNV,lat:fix.coords.latitude,lng:fix.coords.longitude});
      if(!result.ok) throw new Error('GPS');
      if(run===generation) showSharing('Chia sẻ GPS · 10 giây','ok');
    } catch(err) {
      if(run!==generation) return;
      if(err.status===401 || err.status===403 || err.code===1){
        if(err.code!==1){sharingOn=false;pauseSending();}
        showSharing(err.code===1?'Chưa cấp quyền GPS':'Kiểm tra đăng nhập','error');
      } else showSharing('Chưa gửi được GPS','error');
    } finally { sending=false; }
  }
  function pauseSending(){
    generation++;
    clearInterval(tickId);
    latestFix=null;
  }
  function resumeSending(){
    pauseSending();
    if(!sharingOn || document.hidden || !navigator.geolocation) return;
    showSharing('Đang lấy GPS để chia sẻ');
    tickId=setInterval(sendLocation,10000);
    void sendLocation();
  }
  document.addEventListener('visibilitychange',()=>document.hidden?pauseSending():resumeSending());
  window.addEventListener('pagehide',pauseSending);
  window.addEventListener('pageshow',e=>{if(e.persisted && !document.hidden)resumeSending();});
  function showGPS(pos){
    if(sharingOn && !document.hidden)latestFix=pos;
    const c = pos.coords;
    lastLat = c.latitude; lastLng = c.longitude;
    const latlng = [lastLat,lastLng];
    if (!userMarker) {
      userMarker = L.marker(latlng, {
        interactive:false, keyboard:false, zIndexOffset:1000, rotateWithView:false,
        icon:L.divIcon({className:"gps-direction",iconSize:[36,36],iconAnchor:[18,18],
          html:`<div class="gps-arrow"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="dot-shape" cx="18" cy="18" r="9" fill="#2563eb" stroke="white" stroke-width="3"/><path class="arrow-shape" d="M18 3 L30 31 L18 24 L6 31 Z" fill="#2563eb" stroke="white" stroke-width="2.5" stroke-linejoin="round"/></svg></div>`})
      }).addTo(map);
    } else userMarker.setLatLng(latlng);
    const accuracy = Number.isFinite(c.accuracy) ? Math.max(1,c.accuracy) : 100;
    if (!userCircle) userCircle = L.circle(latlng,{radius:accuracy,color:"#60a5fa",fillColor:"#93c5fd",fillOpacity:0.18,weight:1,interactive:false}).addTo(map);
    else userCircle.setLatLng(latlng).setRadius(accuracy);
    gpsHeading = Number.isFinite(c.heading) && (c.speed === null || c.speed > 0.5) ? c.heading : null;
    if (Date.now()-compassAt > 2500 && gpsHeading !== null) acceptHeading(gpsHeading);
    if (following) {
      if (!centered) { map.setView(latlng,18,{animate:false}); centered = true; }
      else if(map.latLngToLayerPoint(latlng).distanceTo(map.latLngToLayerPoint(map.getCenter()))>5) map.panTo(latlng,{animate:false});
    }
    drawHeading();
  }
  function startGPS(){
    if (!navigator.geolocation || watchId !== null) return;
    watchId = navigator.geolocation.watchPosition(showGPS, err => {
      console.warn("[GPS]",err.message);
      gpsBtn.title = "GPS: " + err.message;
      if (err.code === 1) {
        navigator.geolocation.clearWatch(watchId); watchId = null;
        alert("Hãy cho phép truy cập vị trí trong trình duyệt để sử dụng GPS.");
      }
    }, {enableHighAccuracy:true,timeout:15000,maximumAge:0});
  }
  function pauseFollowing(){ following = false; updateButton(); }
  map.on("dragstart", pauseFollowing);
  map.on("rotate", () => {
    const el = userMarker?.getElement()?.querySelector(".gps-arrow");
    if (el && heading !== null) el.style.transform = `rotate(${norm(heading+map.getBearing())}deg)`;
  });
  gpsBtn.onclick = () => {
    startCompass(true); // Phải gọi ngay trong thao tác chạm trên iOS.
    following = true; updateButton(); startGPS();
    if (lastLat !== null && lastLng !== null) {
      map.setView([lastLat,lastLng],18,{animate:false}); centered = true;
      drawHeading();
    }
  };
  updateButton();
  startCompass();
  startGPS();
  resumeSending();
  if (!canRotate) console.warn("[GPS] Không tải được leaflet-rotate; GPS và mũi tên vẫn hoạt động.");

  const nvMulti = document.getElementById("nvMulti");
  const nvToggle = document.getElementById("nvToggle");
  const nvAll = document.getElementById("nvAll");
  const nvOptions = document.getElementById("nvOptions");
  const selectedNvCodes = new Set();
  const nvMap = new Map();

  points.forEach(p => {
    if (!p.nvCode) return;
    if (!nvMap.has(p.nvCode)) {
      const label = p.nvName || p.nvCode;
      nvMap.set(p.nvCode, label);
    }
  });

  [...nvMap.entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "vi"))
    .forEach(([code, label]) => {
      const item = document.createElement("label");
      item.className = "ward-item";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = code;
      checkbox.dataset.label = label;
      checkbox.className = "nv-check";

      const text = document.createElement("span");
      text.textContent = label;

      item.appendChild(checkbox);
      item.appendChild(text);
      nvOptions.appendChild(item);
    });

  const levelFilter = document.getElementById("levelFilter");
  const searchBox = document.getElementById("searchBox");
  const wardMulti = document.getElementById("wardMulti");
  const wardToggle = document.getElementById("wardToggle");
  const wardAll = document.getElementById("wardAll");
  const wardOptions = document.getElementById("wardOptions");
  const selectedWardKeys = new Set();

  function getSelectedNvLabels(){
    return [...nvOptions.querySelectorAll(".nv-check:checked")]
      .map(cb => cb.dataset.label || cb.value);
  }

  function updateNvToggleText(){
    const labels = getSelectedNvLabels();
    if (!labels.length) {
      nvToggle.textContent = "Nhân viên";
      return;
    }
    if (labels.length === 1) {
      nvToggle.textContent = labels[0];
      return;
    }
    nvToggle.textContent = `Đã chọn ${labels.length} nhân viên`;
  }

  nvToggle.addEventListener("click", e => {
    e.stopPropagation();
    nvMulti.classList.toggle("open");
    wardMulti.classList.remove("open");
  });

  nvAll.addEventListener("change", () => {
    if (nvAll.checked) {
      selectedNvCodes.clear();
      nvOptions.querySelectorAll(".nv-check").forEach(cb => { cb.checked = false; });
      updateNvToggleText();
      applyFilter();
    } else if (!selectedNvCodes.size) {
      nvAll.checked = true;
    }
  });

  nvOptions.addEventListener("change", e => {
    const cb = e.target.closest(".nv-check");
    if (!cb) return;

    if (cb.checked) {
      selectedNvCodes.add(cb.value);
      nvAll.checked = false;
    } else {
      selectedNvCodes.delete(cb.value);
      if (!selectedNvCodes.size) nvAll.checked = true;
    }

    updateNvToggleText();
    applyFilter();
  });

  const wardMap = new Map();
  points.forEach(p => {
    if (!p.wardKey || !p.wardLabel) return;
    if (!wardMap.has(p.wardKey)) wardMap.set(p.wardKey, p.wardLabel);
  });

  [...wardMap.entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "vi"))
    .forEach(([key, label]) => {
      const item = document.createElement("label");
      item.className = "ward-item";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = key;
      checkbox.dataset.label = label;
      checkbox.className = "ward-check";

      const text = document.createElement("span");
      text.textContent = label;

      item.appendChild(checkbox);
      item.appendChild(text);
      wardOptions.appendChild(item);
    });

  function getSelectedWardLabels(){
    return [...wardOptions.querySelectorAll(".ward-check:checked")]
      .map(cb => cb.dataset.label || cb.value);
  }

  function updateWardToggleText(){
    const labels = getSelectedWardLabels();
    if (!labels.length) {
      wardToggle.textContent = "Phường - thành phố";
      return;
    }
    if (labels.length === 1) {
      wardToggle.textContent = labels[0];
      return;
    }
    wardToggle.textContent = `Đã chọn ${labels.length} phường`;
  }

  wardToggle.addEventListener("click", e => {
    e.stopPropagation();
    wardMulti.classList.toggle("open");
    nvMulti.classList.remove("open");
  });

  document.addEventListener("click", e => {
    if (!wardMulti.contains(e.target)) wardMulti.classList.remove("open");
    if (!nvMulti.contains(e.target)) nvMulti.classList.remove("open");
  });

  wardAll.addEventListener("change", () => {
    if (wardAll.checked) {
      selectedWardKeys.clear();
      wardOptions.querySelectorAll(".ward-check").forEach(cb => { cb.checked = false; });
      updateWardToggleText();
      applyFilter();
    } else if (!selectedWardKeys.size) {
      wardAll.checked = true;
    }
  });

  wardOptions.addEventListener("change", e => {
    const cb = e.target.closest(".ward-check");
    if (!cb) return;

    if (cb.checked) {
      selectedWardKeys.add(cb.value);
      wardAll.checked = false;
    } else {
      selectedWardKeys.delete(cb.value);
      if (!selectedWardKeys.size) wardAll.checked = true;
    }

    updateWardToggleText();
    applyFilter();
  });

  function applyFilter(){
    pauseFollowing(); // Cho phép xem kết quả lọc mà không bị GPS kéo về.
    const fLevel = levelFilter.value;
    const q = searchBox.value.trim().toLowerCase();

    points.forEach(p=>{
      const r = p.row;
      let ok = r.con_hoat_dong !== false;

      if (fLevel === "1" || fLevel === "2" || fLevel === "3") {
        if (p.level !== fLevel) ok = false;
      }

      if (fLevel === "buy" && !p.bought) ok = false;
      if (fLevel === "nobuy" && p.bought) ok = false;
      if (selectedNvCodes.size && !selectedNvCodes.has(p.nvCode)) ok = false;
      if (selectedWardKeys.size && !selectedWardKeys.has(p.wardKey)) ok = false;

      if(q){
        const text = p.searchText ??= `
          ${r.ma_kh || ""}
          ${r.ten_kh || ""}
          ${r.dia_chi || ""}
          ${r.phuong_xa || ""}
          ${r.thanh_pho || ""}
          ${r.dien_thoai || ""}
          ${r.ghi_chu || ""}
          ${r.ma_nv || ""}
          ${r.ten_nhan_vien || ""}
          ${r.checkin_thang || ""}
          ${p.bought ? "da mua hang" : "chua mua hang"}
        `.toLowerCase();

        if(!text.includes(q)) ok = false;
      }

      p.matched=ok;
    });

    const remain = points.filter(p => p.matched);

    // Tự động gom/thu bản đồ theo đúng các chấm còn đang hiển thị.
    if (remain.length === 1) {

      map.setView(
        [remain[0].lat, remain[0].lng],
        18
      );

    } else if (remain.length > 1) {

      map.fitBounds(
        remain.map(p=>[p.lat,p.lng]),
        {
          padding: [50, 50],
          maxZoom: 17, animate:false
        }
      );
    }
    refreshMarkers();
  }

  levelFilter.onchange = applyFilter;
  let searchTimer;
  searchBox.oninput = ()=>{
    clearTimeout(searchTimer);
    searchTimer=setTimeout(applyFilter,160);
  };

})().catch(err => {
  const msg = String(
    err && err.message ? err.message : err || ""
  );

  if (msg === "Missing ma_nv" || msg === "Not logged in") {
    return;
  }

  document.body.classList.add("ready");

  console.error("[MAP_CHECKIN] ERROR:", err);
  console.error("[MAP_CHECKIN] STACK:", err?.stack || "");

  alert("Lỗi tải bản đồ: " + msg);
});
}
