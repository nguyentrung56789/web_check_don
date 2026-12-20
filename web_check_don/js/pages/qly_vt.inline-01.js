
(async()=>{
const $=id=>document.getElementById(id), msg=t=>$('msg').textContent=t;
const map=L.map('map').setView([20.85,106.68],12);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);const layer=L.layerGroup().addTo(map);
function el(tag,t,cls){const e=document.createElement(tag);e.textContent=t;if(cls)e.className=cls;return e;}
if(typeof window.checkLogin!=='function'||typeof window.getCheckSupabase!=='function')throw Error('Thiếu check_login.js');
const login=await window.checkLogin();
if(!login||!String(login.ma_nv||'').trim())throw Error('Chưa đăng nhập website');
const currentMaNV=String(login.ma_nv).trim();
const client=await window.getCheckSupabase();
let active=false,busy=false,version=0;
function clear(){layer.clearLayers();$('rows').replaceChildren();}
async function refresh(fit=false){if(!active||busy)return;busy=true;const v=version;try{
 const [a,b]=await Promise.all([client.from('gps_v2_tai_khoan').select('user_id,ma_nv,ten_nv').eq('vai_tro','nhan_vien').eq('hoat_dong',true).order('ten_nv'),client.from('vi_tri_nhan_vien').select('user_id,ma_nv,ten_nv,chia_se_den,lat,lng,sai_so,huong,do_luc,nhan_luc,trang_thai')]);
 if(v!==version||!active)return;if(a.error)throw a.error;if(b.error)throw b.error;
 const by=new Map(b.data.map(x=>[x.user_id,x]));clear();let got=0;const points=[];
 for(const nv of a.data){const p=by.get(nv.user_id),box=el('div','','person');box.append(el('strong',nv.ten_nv),el('div','Mã NV: '+nv.ma_nv,'muted'));
 if(p&&p.trang_thai==='da_gui'&&p.lat!==null&&p.lng!==null&&p.do_luc&&Date.parse(p.chia_se_den)>Date.now()&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)){
 const age=Math.max(0,Math.round((Date.now()-Date.parse(p.do_luc))/1000)),old=age>60,xy=[p.lat,p.lng];const label=el('div','','tag');label.append(el('strong',nv.ten_nv),el('small','Mã NV: '+nv.ma_nv));const m=L.circleMarker(xy,{radius:8,color:'#fff',weight:2,fillColor:old?'#9ca3af':'#2563eb',fillOpacity:1}).addTo(layer).bindTooltip(label,{permanent:true,direction:'top'});const popup=el('div',nv.ten_nv+' — '+nv.ma_nv);popup.append(el('div','Đo lúc: '+new Date(p.do_luc).toLocaleString('vi-VN')),el('div','Máy chủ nhận: '+(p.nhan_luc?new Date(p.nhan_luc).toLocaleString('vi-VN'):'Chưa nhận')),el('div','Sai số ±'+Math.round(p.sai_so)+' m'),el('div',p.huong===null?'Chưa có hướng GPS':'Hướng GPS: '+Math.round(p.huong)+'°'));m.bindPopup(popup);points.push(xy);got++;box.append(el('div',(old?'Vị trí cũ':'Đã nhận GPS')+' · '+age+' giây trước · ±'+Math.round(p.sai_so)+' m',old?'old':'ok'));const go=el('button','Xem');go.onclick=()=>{map.setView(xy,17);m.openPopup();};box.prepend(go);
 }else box.append(el('div',p?'Đã bật chia sẻ, chưa có GPS':'Chưa bật chia sẻ / hết ca','muted'));$('rows').append(box);}
 if(fit&&points.length)map.fitBounds(points,{padding:[50,50],maxZoom:17});msg('Cập nhật bản đồ: '+got+'/'+a.data.length+' nhân viên có GPS · '+new Date().toLocaleTimeString('vi-VN'));
 }catch(e){clear();msg('Không đọc được GPS: '+e.message);}finally{busy=false;}}
async function check(){active=false;version++;clear();$('request').disabled=true;try{
const {data:{user},error:authError}=await client.auth.getUser();if(authError||!user){msg('Đã nhận tài khoản website '+currentMaNV+'; chưa có phiên Supabase Auth chung. Chưa thể đọc GPS thật.');return;}
const {data:a,error}=await client.from('gps_v2_tai_khoan').select('ma_nv,vai_tro,hoat_dong').eq('user_id',user.id).maybeSingle();
if(error||!a||a.vai_tro!=='admin'||!a.hoat_dong||String(a.ma_nv)!==currentMaNV){msg('Tài khoản website chưa có quyền quản lý GPS tương ứng.');return;}
$('request').disabled=false;active=true;await refresh(true);
}catch(e){msg('Không kiểm tra được quyền quản lý: '+e.message);}}
$('check').onclick=check;$('request').onclick=()=>refresh(true);setInterval(()=>{if(document.visibilityState==='visible')refresh();},10000);
client.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){active=false;version++;clear();$('request').disabled=true;msg('Đã đăng xuất; không hiển thị GPS.');}});
await check();
})().catch(e=>document.getElementById('msg').textContent='Lỗi: '+e.message);
