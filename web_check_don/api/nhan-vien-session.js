import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

const COOKIE = '__Host-ngocchau_session';
const MAX_AGE = 30 * 86400;
const NV = 'id,ma_nv,ten_nv,id_nv,hoat_dong,vai_tro_id,session_version';
const T = 'kv_nhan_vien_dang_nhap';
const SESSION_LIST_SELECT = 'id,nhan_vien_id,trinh_duyet,he_dieu_hanh,ten_thiet_bi,dia_chi_ip,vi_tri_ip,lat,lng,do_chinh_xac_m,vi_tri_gps_luc,dang_nhap_luc,hoat_dong_cuoi_luc,het_han_luc,dang_xuat_luc,ly_do_dang_xuat,session_version,kv_nhan_vien!kv_nhan_vien_dang_nhap_nhan_vien_id_fkey(ma_nv,ten_nv,hoat_dong,session_version)';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = s => createHash('sha256').update(s).digest('hex');
const now = () => new Date().toISOString();
const eq = x => 'eq.' + x;
function employeeId(value) {
  const raw=String(value ?? '');
  if (!/^\d{1,19}$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw)<1) {
    throw statusError(400,'Mã nhân viên không hợp lệ');
  }
  return Number(raw);
}
const cookie = (token, age) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
function tokenFrom(req) {
  const part = String(req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
  const token = part?.slice(COOKIE.length + 1) || '';
  return /^[0-9a-f]{64}$/.test(token) ? token : '';
}
function statusError(status, message) { return Object.assign(new Error(message), { status }); }
function header(req, name) { return String(req.headers[name] || '').slice(0, 512); }
function decoded(s) { try { return decodeURIComponent(s); } catch { return s; } }
function metadata(req) {
  const ua = header(req, 'user-agent');
  const ip = header(req, 'x-vercel-forwarded-for').split(',')[0].trim() || header(req, 'x-forwarded-for').split(',')[0].trim();
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\/|CriOS\//.test(ua) ? 'Chrome' : /Firefox\/|FxiOS\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Khác';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS/iPadOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Khác';
  return { user_agent: ua, trinh_duyet: browser, he_dieu_hanh: os, ten_thiet_bi: `${browser} / ${os}`,
    dia_chi_ip: isIP(ip) ? ip : null,
    vi_tri_ip: [header(req,'x-vercel-ip-city'),header(req,'x-vercel-ip-country-region'),header(req,'x-vercel-ip-country')].filter(Boolean).map(decoded).join(', ') || null };
}

async function db(table, query = {}, method = 'GET', body) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_ROLE;
  if (!url || !key) throw new Error('Missing server database configuration');
  const endpoint = new URL('/rest/v1/' + table, url);
  Object.entries(query).forEach(([k, v]) => endpoint.searchParams.set(k, v));
  const headers = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key;
  const r = await fetch(endpoint, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Database request failed (${r.status})`);
  const value = await r.text();
  return value ? JSON.parse(value) : [];
}
async function role(nv) {
  if (!nv.vai_tro_id) return '';
  const [vt] = await db('kv_vai_tro', { select: 'ten_vai_tro', id: eq(nv.vai_tro_id), limit: 1 });
  return vt?.ten_vai_tro || '';
}
function userPayloadWithRole(nv,name) {
  const { mat_khau, employee_role, ...safe } = nv;
  return { ...safe, ten_vai_tro: name, can_manage_sessions: ['quản trị', 'admin'].includes(name.trim().toLowerCase()) };
}
async function userPayload(nv) {
  return userPayloadWithRole(nv,await role(nv));
}
async function current(req) {
  const token = tokenFrom(req);
  if (!token) throw statusError(401, 'Phiên đăng nhập không hợp lệ');
  const [session] = await db(T, { select: 'id,nhan_vien_id,session_version,hoat_dong_cuoi_luc', token_hash: eq(digest(token)), dang_xuat_luc: 'is.null', het_han_luc: 'gt.'+now(), limit: 1 });
  if (!session) throw statusError(401, 'Phiên đã hết hạn hoặc bị đăng xuất');
  const [nv] = await db('kv_nhan_vien', { select: NV, id: eq(session.nhan_vien_id), hoat_dong: 'is.true', limit: 1 });
  if (!nv || Number(nv.session_version) !== Number(session.session_version)) throw statusError(401, 'Tài khoản hoặc phiên đã thay đổi');
  return { session, nv };
}
// Joined session verification: fetch the live session, employee and role together.
// The cookie hash, expiry, revocation, employee activity and version checks are unchanged.
// Do not cache this result; every request revalidates authorization in the database.
async function currentJoinedRead(req,requireAdmin=false) {
  const token=tokenFrom(req);
  if(!token)throw statusError(401,'Phiên đăng nhập không hợp lệ');
  const select='id,nhan_vien_id,session_version,hoat_dong_cuoi_luc,employee:kv_nhan_vien!kv_nhan_vien_dang_nhap_nhan_vien_id_fkey('+NV+',employee_role:kv_vai_tro!kv_nhan_vien_vai_tro_id_fkey(ten_vai_tro))';
  const [record]=await db(T,{select,token_hash:eq(digest(token)),dang_xuat_luc:'is.null',het_han_luc:'gt.'+now(),limit:1});
  if(!record)throw statusError(401,'Phiên đã hết hạn hoặc bị đăng xuất');
  const {employee:nv,...session}=record;
  if(!nv||nv.hoat_dong!==true||Number(nv.id)!==Number(session.nhan_vien_id)||Number(nv.session_version)!==Number(session.session_version))throw statusError(401,'Tài khoản hoặc phiên đã thay đổi');
  const name=nv.employee_role?.ten_vai_tro||'';
  if(requireAdmin&&!['quản trị','admin'].includes(name.trim().toLowerCase()))throw statusError(403,'Chỉ quản trị viên được quản lý phiên đăng nhập');
  return {session,nv,roleName:name};
}
async function revoke(query, reason, by = null) {
  return db(T, { ...query, dang_xuat_luc: 'is.null' }, 'PATCH', { dang_xuat_luc: now(), ly_do_dang_xuat: reason, dang_xuat_boi: by });
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control', 'no-store, private');
  if (req.method !== 'POST') { res.setHeader('Allow','POST'); return res.status(405).json({error:'POST only'}); }
  const origin = header(req,'origin');
  const host = header(req,'host');
  if (origin && origin !== 'https://' + host && !(process.env.NODE_ENV === 'development' && origin === 'http://' + host)) return res.status(403).json({error:'Không được phép'});
  if (!header(req,'content-type').toLowerCase().startsWith('application/json')) return res.status(415).json({error:'JSON required'});
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { action } = body;
    if (action === 'login') {
      const ma = String(body.ma_nv || '').trim(), mk = String(body.mat_khau || '').trim();
      if (!ma || !mk || ma.length > 100 || mk.length > 256) throw statusError(400,'Nhập mã nhân viên và mật khẩu hợp lệ');
      const meta = metadata(req);
      const allowed = await db('rpc/kv_nv_session_login_limit', {}, 'POST', { p_key: digest((meta.dia_chi_ip || 'unknown') + ':' + ma.toLowerCase()) });
      if (allowed !== true) throw statusError(429,'Thử quá nhiều lần. Vui lòng thử lại sau 15 phút.');
      const matches = await db('kv_nhan_vien',{select: NV+',mat_khau,employee_role:kv_vai_tro!kv_nhan_vien_vai_tro_id_fkey(ten_vai_tro)',ma_nv:eq(ma),hoat_dong:'is.true',limit:2});
      const nv = matches.length === 1 ? matches[0] : null;
      const given = Buffer.from(digest(mk),'hex'), expected = Buffer.from(digest(String(nv?.mat_khau ?? randomUUID())),'hex');
      if (!timingSafeEqual(given,expected) || !nv || nv.mat_khau == null) throw statusError(401,'Sai mã nhân viên hoặc mật khẩu, hoặc tài khoản ngừng hoạt động');
      const user = userPayloadWithRole(nv,nv.employee_role?.ten_vai_tro||'');
      const device = UUID.test(String(body.thiet_bi_id)) ? body.thiet_bi_id : randomUUID();
      const old = tokenFrom(req);
      if (old) await revoke({ token_hash: eq(digest(old)) }, 'Đăng nhập lại');
      await revoke({ nhan_vien_id: eq(nv.id), thiet_bi_id: eq(device) }, 'Đăng nhập lại trên thiết bị');
      const token = randomBytes(32).toString('hex');
      const [session] = await db(T,{},'POST',{nhan_vien_id:nv.id,thiet_bi_id:device,token_hash:digest(token),session_version:nv.session_version,...meta,het_han_luc:new Date(Date.now()+MAX_AGE*1000).toISOString()});
      res.setHeader('Set-Cookie',cookie(token,MAX_AGE));
      return res.status(200).json({user,session_id:session.id,thiet_bi_id:device});
    }
    if (action === 'logout') {
      const token = tokenFrom(req);
      if (token) await revoke({token_hash:eq(digest(token))},'Tự đăng xuất');
      res.setHeader('Set-Cookie',cookie('',0));
      return res.status(200).json({ok:true});
    }
    if (action === 'salon_location') {
      const {lat,lng} = body;
      if (![lat,lng].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(lng)>180)
        throw statusError(400,'Tọa độ không hợp lệ');
      const {nv} = await currentJoinedRead(req);
      const code=String(nv.ma_nv??'').trim();
      if (!code || code !== body.employee) throw statusError(403,'Tài khoản đã thay đổi');
      const meta=metadata(req);
      const rows=await db('lay_vi_tri_nhan_vien',{select:'ngay_gio'},'POST',{
        ma_nv:code, kinh_do:lng, vi_do:lat, ngay_gio:now(),
        loai_may:meta.he_dieu_hanh+' - '+meta.trinh_duyet
      });
      if (!rows?.[0]?.ngay_gio) throw statusError(502,'Chưa lưu được vị trí');
      return res.status(200).json({ok:true});
    }
    if(action==='salon_owners' || action==='salon_transfer'){
      const {nv,roleName}=await currentJoinedRead(req,action==='salon_transfer');
      if(action==='salon_owners'){
        const rows=[];
        for(let offset=0;;offset+=500){
          const page=await db('salon_phan_cong',{select:'ma_kh,ma_nv',order:'ma_kh.asc',limit:500,offset});
          rows.push(...page);
          if(page.length<500)break;
        }
        return res.status(200).json({rows,canTransfer:['admin','quản trị'].includes(roleName.trim().toLowerCase())});
      }
      const {customer,to,previous}=body;
      if(![customer,to,previous].every(v=>typeof v==='string'&&v.length<=150)||!customer.trim()||!to.trim())throw statusError(400,'Mã không hợp lệ');
      const result=await db('rpc/salon_chuyen_phu_trach',{},'POST',{p_kh:customer,p_nv:to,p_old:previous,p_actor:nv.id});
      if(!result?.ok&&!result?.conflict)throw statusError(409,'Chưa chuyển được khách. Hãy tải lại dữ liệu.');
      return res.status(200).json(result);
    }
    const adminRead=action==='list'||action==='counts';
    const fastCheck=action==='check_fast';
    const { session,nv,roleName } = adminRead||fastCheck?await currentJoinedRead(req,adminRead):await current(req);
    if (action === 'check'||fastCheck) {
      if (Date.now()-new Date(session.hoat_dong_cuoi_luc).getTime() >= 55000) {
        const rows = await db(T,{id:eq(session.id),dang_xuat_luc:'is.null',het_han_luc:'gt.'+now()},'PATCH',{hoat_dong_cuoi_luc:now()});
        if (!rows.length) throw statusError(401,'Phiên đã bị đăng xuất');
      }
      // The opaque channel identifier contains no cookie/token or employee data.
      const logoutTopic=fastCheck?'nv-logout:'+digest('logout:'+digest(tokenFrom(req))):undefined;
      return res.status(200).json({user:fastCheck?userPayloadWithRole(nv,roleName):await userPayload(nv),session_id:session.id,...(fastCheck?{logout_topic:logoutTopic}:{})});
    }
    if (action === 'checkin_image' || action === 'delivery_image') {
      const file = String(body.telegram_file_id || '').trim();
      if (!/^[A-Za-z0-9_-]{10,512}$/.test(file)) throw statusError(400,'Mã ảnh không hợp lệ');
      let rows;
      if(action==='delivery_image'){
        const ma=String(body.ma_hd||'').trim();
        if(!ma||ma.length>150)throw statusError(400,'Mã hóa đơn không hợp lệ');
        const permissions=await db('sql_phan_quyen_nhan_vien',{select:'id_chucnang,duong_dan,duoc_xem,ten_vai_tro',ma_nv:eq(nv.ma_nv),id_chucnang:'in.(admin,checkdon)'});
        const admin=permissions.filter(p=>p.id_chucnang==='admin'&&p.duong_dan==='main.html');
        const cashier=permissions.filter(p=>p.id_chucnang==='checkdon'&&p.duong_dan==='kiemtradonhang.html');
        const all=(admin.length===1&&admin[0].duoc_xem===true)||(cashier.length===1&&cashier[0].duoc_xem===true&&String(cashier[0].ten_vai_tro||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase()==='thu ngan');
        const query={select:'ma_hd',ma_hd:eq(ma),limit:1};
        if(!all){if(!nv.id_nv)throw statusError(403,'Không có quyền xem ảnh');query.id_nv=eq(nv.id_nv);}
        if(!(await db('don_hang',query)).length)throw statusError(403,'Không có quyền xem ảnh');
        rows=await db('giao_hang',{select:'bot_token',ma_hd:eq(ma),telegram_file_id:eq(file),order:'id.desc',limit:1});
      }else{
        rows=await db('nv_checkin',{select:'bot_token',telegram_file_id:eq(file),limit:1});
      }
      if (!rows.length) throw statusError(404,'Không tìm thấy ảnh check-in');
      const token = String(rows[0].bot_token || '').trim();
      if (!/^\d{5,20}:[A-Za-z0-9_-]{20,}$/.test(token)) throw statusError(503,'Bot token không hợp lệ');
      const meta = await fetch('https://api.telegram.org/bot'+token+'/getFile?file_id='+encodeURIComponent(file),{signal:AbortSignal.timeout(10000)}).catch(()=>{throw statusError(502,'Không kết nối được Telegram để lấy đường dẫn ảnh.');});
      const j = await meta.json();
      if (!j.ok || !/^photos\/[A-Za-z0-9_.-]+$/.test(j.result?.file_path || '')) throw statusError(502,'Không lấy được ảnh Telegram');
      const image = await fetch('https://api.telegram.org/file/bot'+token+'/'+j.result.file_path,{signal:AbortSignal.timeout(15000)}).catch(()=>{throw statusError(502,'Telegram tải ảnh quá lâu. Vui lòng thử lại.');});
      if (!image.ok) throw statusError(502,'Không tải được ảnh Telegram');
      res.setHeader('Content-Type','image/jpeg');
      res.setHeader('Content-Disposition','inline');
      res.setHeader('Cache-Control','private, no-store');
      return res.status(200).send(Buffer.from(await image.arrayBuffer()));
    }
    if (action === 'gps') {
      const {lat,lng,accuracy} = body;
      if (![lat,lng,accuracy].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(lng)>180 || accuracy<0) throw statusError(400,'Vị trí không hợp lệ');
      const rows = await db(T,{id:eq(session.id),dang_xuat_luc:'is.null'},'PATCH',{lat,lng,do_chinh_xac_m:accuracy,vi_tri_gps_luc:now()});
      if (!rows.length) throw statusError(401,'Phiên đã bị đăng xuất');
      return res.status(200).json({ok:true});
    }
    const admin = adminRead || (await userPayload(nv)).can_manage_sessions;
    if (!admin) throw statusError(403,'Chỉ quản trị viên được quản lý phiên đăng nhập');
    if (action === 'counts') {
      if(!Array.isArray(body.nhan_vien_ids)||body.nhan_vien_ids.length>50)throw statusError(400,'Danh sách nhân viên không hợp lệ');
      const ids=[...new Set(body.nhan_vien_ids.map(employeeId))];
      const include=body.include_sessions===true;
      if(include&&ids.length>10)throw statusError(400,'Chỉ tải phiên đăng nhập của tối đa 10 nhân viên mỗi trang');
      const counts=Object.fromEntries(ids.map(id=>[id,0]));
      const pages=include?Object.fromEntries(ids.map(id=>[id,[]])):null;
      if(!ids.length)return res.status(200).json(include?{counts,active_pages:{},current_id:session.id}:{counts});
      // For the admin's visible page, fetch details and counts in the same authorized query.
      // Only valid sessions, no tokens or password fields, max 100 rows per employee in response.
      const cutoff=now(),pageSize=250;
      let lastId=null;
      for(;;){
        const rows=await db(T,{
          select:include?SESSION_LIST_SELECT:'id,nhan_vien_id,session_version,kv_nhan_vien!kv_nhan_vien_dang_nhap_nhan_vien_id_fkey(hoat_dong,session_version)',
          nhan_vien_id:'in.('+ids.join(',')+')',dang_xuat_luc:'is.null',het_han_luc:'gt.'+cutoff,
          order:'id.asc',limit:pageSize,...(lastId?{id:'gt.'+lastId}:{})
        });
        for(const item of rows){
          const employee=item.kv_nhan_vien;
          if(employee?.hoat_dong===true&&Number(item.session_version)===Number(employee.session_version)){
            counts[item.nhan_vien_id]++;
            if(include)pages[item.nhan_vien_id].push(item);
          }
        }
        if(include){
          for(const id of ids){
            pages[id].sort((a,b)=>Date.parse(b.hoat_dong_cuoi_luc)-Date.parse(a.hoat_dong_cuoi_luc)||String(b.id).localeCompare(String(a.id)));
            if(pages[id].length>100)pages[id].length=100;
          }
        }
        if(rows.length<pageSize)break;
        lastId=rows[rows.length-1].id;
      }
      if(include){
        const active_pages=Object.fromEntries(ids.map(id=>[id,{rows:pages[id],more:counts[id]>100,has_active:counts[id]>0,current_id:session.id}]));
        return res.status(200).json({counts,active_pages});
      }
      return res.status(200).json({counts});
    }
    if (action === 'list') {
      const limit = 100, offset = Math.max(0,Math.min(100000,Math.floor(Number(body.offset)||0)));
      const targetId = body.nhan_vien_id == null ? null : employeeId(body.nhan_vien_id);
      let target=null;
      if (targetId!==null) {
        [target]=await db('kv_nhan_vien',{select:'id,ma_nv,ten_nv,id_nv,hoat_dong,session_version',id:eq(targetId),limit:1});
        if(!target)throw statusError(404,'Không tìm thấy nhân viên');
      }
      const scope=target ? {nhan_vien_id:eq(target.id)} : {};
      const activeFilter={dang_xuat_luc:'is.null',het_han_luc:'gt.'+now(),...(target?{session_version:eq(target.session_version)}:{})};
      const filter=body.all===true?{}:activeFilter;
      const select=SESSION_LIST_SELECT;
      const list=target && target.hoat_dong!==true && body.all!==true ? [] :
        await db(T,{select,...scope,...filter,order:'hoat_dong_cuoi_luc.desc,id.desc',limit:limit+1,offset});
      const hasActive=target && target.hoat_dong===true
        ? (body.all!==true&&offset===0 ? list.length>0 :
          (await db(T,{select:'id',...scope,...activeFilter,limit:1})).length>0)
        : false;
      return res.status(200).json({rows:list.slice(0,limit),more:list.length>limit,current_id:session.id,target,has_active:hasActive});
    }
    if (action === 'revoke') {
      if (!UUID.test(String(body.id))) throw statusError(400,'Mã phiên không hợp lệ');
      const scope=body.nhan_vien_id==null?{}:{nhan_vien_id:eq(employeeId(body.nhan_vien_id))};
      const rows=await revoke({id:eq(body.id),...scope},'Quản trị viên thu hồi từng thiết bị',nv.id);
      const self=body.id===session.id && rows.length>0;
      if(self)res.setHeader('Set-Cookie',cookie('',0));
      return res.status(200).json({ok:true,changed:rows.length,self});
    }
    if(action==='revoke_all'){
      const targetId=employeeId(body.nhan_vien_id);
      const result=await db('rpc/kv_nv_revoke_all_sessions',{},'POST',{
        p_nhan_vien_id:targetId,p_admin_id:nv.id,p_admin_session_id:session.id
      });
      if(!result?.found)throw statusError(404,'Không tìm thấy nhân viên');
      const self=Number(nv.id)===targetId;
      if(self)res.setHeader('Set-Cookie',cookie('',0));
      return res.status(200).json({ok:true,changed:result.changed,self});
    }
    throw statusError(400,'Thao tác không hợp lệ');
  } catch(e) {
    if(e.status===401 && (!req.body || req.body.action!=='login')) res.setHeader('Set-Cookie',cookie('',0));
    if(!e.status) console.error('[nhan-vien-session]', e.name, e.message);
    return res.status(e.status || 503).json({error:e.status ? e.message : 'Không kết nối được hệ thống đăng nhập. Vui lòng thử lại.'});
  }
}
