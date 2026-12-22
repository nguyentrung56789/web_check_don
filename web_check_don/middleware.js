import { next } from '@vercel/functions';

// Restrict middleware to page paths; static JS/CSS and API calls continue normally.
export const config = { matcher: '/((?!api/|js/|css/).*)', runtime: 'edge' };
const noStore={'Cache-Control':'private, no-store'};
function redirectLogin(url){
  if(url.pathname==='/don_dong_hang.html')return new Response(null,{status:302,headers:{...noStore,Location:'/login.html?next=packing'}});
  const checkin = url.pathname.toLowerCase() === '/checkin_khach_hang.html' && url.searchParams.get('pwa') === 'checkin';
  const mainApp = url.pathname.toLowerCase() === '/main.html' && url.searchParams.get('pwa') === 'ngocchau';
  return new Response(null,{status:302,headers:{...noStore,Location:checkin ? '/login.html?pwa=checkin' : mainApp ? '/login.html?pwa=ngocchau' : '/login.html'}});
}
function unavailable(){
  return new Response('Không kiểm tra được phiên đăng nhập. Vui lòng tải lại trang.',{status:503,headers:{...noStore,'Content-Type':'text/plain;charset=utf-8'}});
}
export default async function middleware(request){
  const url=new URL(request.url);
  let path;
  try{path=decodeURIComponent(url.pathname).toLowerCase();}catch{return new Response('Invalid URL',{status:400});}
  if(!path.endsWith('.html')||path==='/login.html')return next();
  const item=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-ngocchau_session='));
  const token=item?.slice('__Host-ngocchau_session='.length)||'';
  if(!/^[0-9a-f]{64}$/.test(token))return redirectLogin(url);
  const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE||process.env.SUPABASE_ROLE;
  if(!base||!key)return unavailable();
  try{
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');
    const endpoint=new URL('/rest/v1/kv_nhan_vien_dang_nhap',base);
    endpoint.searchParams.set('select','nhan_vien_id,session_version,employee:kv_nhan_vien!kv_nhan_vien_dang_nhap_nhan_vien_id_fkey(id,hoat_dong,session_version)');
    endpoint.searchParams.set('token_hash','eq.'+hash);
    endpoint.searchParams.set('dang_xuat_luc','is.null');
    endpoint.searchParams.set('het_han_luc','gt.'+new Date().toISOString());
    endpoint.searchParams.set('limit','1');
    const headers={apikey:key};
    if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
    const response=await fetch(endpoint,{headers,cache:'no-store',signal:AbortSignal.timeout(8000)});
    if(!response.ok)return unavailable();
    const [session]=await response.json();
    const employee=session?.employee;
    if(!employee||employee.hoat_dong!==true||String(employee.id)!==String(session.nhan_vien_id)||Number(employee.session_version)!==Number(session.session_version))return redirectLogin(url);
    return next({headers:noStore});
  }catch{return unavailable();}
}
