
(async function(){
const $=id=>document.getElementById(id);const msg=(t,c='')=>{$('msg').textContent=t;$('msg').className=c};
$('close').onclick=()=>{window.close(); if(!window.closed) location.href='./map_tuyen_checkin_salon.html';};
if(typeof window.checkLogin!=='function'||!await window.checkLogin())throw new Error('Chưa đăng nhập');
const key = (new URLSearchParams(location.search).get('ma_kh') || '').trim();
$('title').textContent = key ? 'Form khách hàng — Mã KH: ' + key : 'Form khách hàng — thiếu mã KH';
if (!key) throw new Error('Thiếu ma_kh trên URL. Hãy mở lại từ bản đồ mới.');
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
  const {data,error} = await supabase.from(READ_VIEW)
    .select(columns).eq('ma_kh',key).single();
  if(error) throw error;
  if(!data || String(data.ma_kh)!==key) throw new Error('Không tìm thấy đúng mã khách hàng.');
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
  $('title').textContent='Form khách hàng — Mã KH: '+key;
  loaded=true;syncButtons();msg('Đã tải dữ liệu.','ok');
}
await load();
$('gps').onclick=()=>{
  if(saving||locating||!loaded)return;
  if(!navigator.geolocation){msg('Thiết bị không hỗ trợ GPS','err');return;}
  locating=true;syncButtons();msg('Đang lấy vị trí...');
  navigator.geolocation.getCurrentPosition(p=>{
    $('lat').value=String(p.coords.latitude);$('lng').value=String(p.coords.longitude);
    locating=false;syncButtons();msg('Đã lấy vị trí. Bấm Lưu cập nhật để lưu.','ok');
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
