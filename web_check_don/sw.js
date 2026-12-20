'use strict';
// Shared app worker. Never cache authenticated HTML, API responses, JavaScript,
// customer data, session data, barcodes, images uploaded by users or GPS.
const CACHE_PREFIX='nc-app-static-';
const CACHE=CACHE_PREFIX+'20261220-app-pwa2';
const OFFLINE_URL='/main.html?pwa=ngocchau';
const HTML=new Set(["/","/quan_ly_cod.html","/baocao_checkin_salon.html","/chamsockhachhang_auto.html","/admin.html","/app_checkin.html","/bando_checkin.html","/app_giao_hang.html","/chamsockhachhang.html","/check_don_giao_hang.html","/chamsockhachhang_guitin.html","/check_don.html","/checkin_nhanvien.html","/checkin_khach_hang_form.html","/checkin.html","/checkin_khach_hang.html","/check_giao_hang.html","/hanghoa_theokhachhang.html","/danh_sach_quyen.html","/kho.html","/giao_hang_theo_tuyen.html","/checkin_nhanvien1.html","/don_dong_hang.html","/giao_van.html","/doanh_so_nhan_vien.html","/phan_quyen_vai_tro.html","/kinh_doanh.html","/map_tuyen%20-%20copy.html","/map_tuyen_checkin_salon.html","/kiemtradonhang.html","/lich_su_giao_hang.html","/map_tuyen.html","/main.html","/phantichnhanviencheckin_khachhang.html","/qly_nhanvien.html","/test_phan_quyen.html","/xem_don_cod.html","/qly_vt.html","/tinhdoanhsonhanvien.html","/quet_ma_vd.html","/login.html"]);
const ASSETS=new Set(["/css/app_checkin.css?v=20261220-split","/css/app_giao_hang.css?v=20261220-pending-nav1","/css/checkin_khach_hang.css?v=20261219-ui-v2","/css/ngocchau-pwa.css?v=20261220-app-pwa2","/css/page_nav.css?v=20261220-app-pwa2","/css/pages/admin.inline-01.css?v=20261220-all","/css/pages/app_giao_hang.inline-01.css?v=20261220-all","/css/pages/app_giao_hang.inline-02.css?v=20261220-all","/css/pages/bando_checkin.inline-01.css?v=20261220-all","/css/pages/baocao_checkin_salon.inline-01.css?v=20261220-all","/css/pages/chamsockhachhang.inline-01.css?v=20261220-all","/css/pages/chamsockhachhang_auto.inline-01.css?v=20261220-all","/css/pages/chamsockhachhang_guitin.inline-01.css?v=20261220-all","/css/pages/chamsockhachhang_guitin.inline-02.css?v=20261220-all","/css/pages/check_don.inline-01.css?v=20261220-all","/css/pages/check_don.inline-02.css?v=20261220-all","/css/pages/check_don.inline-03.css?v=20261220-all","/css/pages/check_don.inline-04.css?v=20261220-all","/css/pages/check_don.inline-05.css?v=20261220-all","/css/pages/check_don.inline-06.css?v=20261220-all","/css/pages/check_don.inline-07.css?v=20261220-all","/css/pages/check_don.inline-08.css?v=20261220-all","/css/pages/check_don.inline-09.css?v=20261220-all","/css/pages/check_don.inline-10.css?v=20261220-all","/css/pages/check_don.inline-11.css?v=20261220-all","/css/pages/check_don.inline-12.css?v=20261220-all","/css/pages/check_don.inline-13.css?v=20261220-all","/css/pages/check_don.inline-14.css?v=20261220-all","/css/pages/check_don.inline-15.css?v=20261220-all","/css/pages/check_don.inline-16.css?v=20261220-all","/css/pages/check_don.inline-17.css?v=20261220-all","/css/pages/check_don.inline-18.css?v=20261220-all","/css/pages/check_don.inline-19.css?v=20261220-all","/css/pages/check_don_giao_hang.inline-01.css?v=20261220-all","/css/pages/check_don_giao_hang.inline-02.css?v=20261220-all","/css/pages/check_giao_hang.inline-01.css?v=20261220-all","/css/pages/check_giao_hang.inline-02.css?v=20261220-all","/css/pages/checkin.inline-01.css?v=20261220-all","/css/pages/checkin.inline-02.css?v=20261220-all","/css/pages/checkin_khach_hang_form.inline-01.css?v=20261220-all","/css/pages/checkin_nhanvien.inline-01.css?v=20261220-all","/css/pages/checkin_nhanvien1.inline-01.css?v=20261220-all","/css/pages/danh_sach_quyen.inline-01.css?v=20261220-all","/css/pages/doanh_so_nhan_vien.inline-01.css?v=20261220-all","/css/pages/don_dong_hang.inline-01.css?v=20261220-all","/css/pages/don_dong_hang.inline-02.css?v=20261220-all","/css/pages/don_dong_hang.inline-03.css?v=20261220-all","/css/pages/don_dong_hang.inline-04.css?v=20261220-all","/css/pages/don_dong_hang.inline-05.css?v=20261220-all","/css/pages/don_dong_hang.inline-06.css?v=20261220-all","/css/pages/don_dong_hang.inline-07.css?v=20261220-all","/css/pages/don_dong_hang.inline-08.css?v=20261220-all","/css/pages/don_dong_hang.inline-09.css?v=20261220-all","/css/pages/don_dong_hang.inline-10.css?v=20261220-all","/css/pages/don_dong_hang.inline-11.css?v=20261220-all","/css/pages/don_dong_hang.inline-12.css?v=20261220-all","/css/pages/don_dong_hang.inline-13.css?v=20261220-all","/css/pages/giao_hang_theo_tuyen.inline-01.css?v=20261220-all","/css/pages/giao_van.inline-01.css?v=20261220-all","/css/pages/giao_van.inline-02.css?v=20261220-all","/css/pages/kho.inline-01.css?v=20261220-all","/css/pages/kiemtradonhang.inline-01.css?v=20261220-all","/css/pages/kinh_doanh.inline-01.css?v=20261220-all","/css/pages/lich_su_giao_hang.inline-01.css?v=20261220-all","/css/pages/login.inline-01.css?v=20261220-all","/css/pages/main.inline-01.css?v=20261220-all","/css/pages/map_tuyen.inline-01.css?v=20261220-all","/css/pages/map_tuyen_checkin_salon.inline-01.css?v=20261220-all","/css/pages/phan_quyen_vai_tro.inline-01.css?v=20261220-all","/css/pages/phantichnhanviencheckin_khachhang.inline-01.css?v=20261220-all","/css/pages/qly_vt.inline-01.css?v=20261220-all","/css/pages/quan_ly_cod.inline-01.css?v=20261220-all","/css/pages/quet_ma_vd.inline-01.css?v=20261220-all","/css/pages/test_phan_quyen.inline-01.css?v=20261220-all","/css/pages/tinhdoanhsonhanvien.inline-01.css?v=20261220-all","/css/pages/xem_don_cod.inline-01.css?v=20261220-all","/css/qly_nhanvien.css?v=20261220-session-v6","/icons/ngocchau-180.png","/icons/ngocchau-192.png","/icons/ngocchau-512.png","/icons/ngocchau-maskable-512.png"]);
const PRECACHE=['/css/page_nav.css?v=20261220-app-pwa2','/css/ngocchau-pwa.css?v=20261220-app-pwa2','/icons/ngocchau-180.png','/icons/ngocchau-192.png','/icons/ngocchau-512.png','/icons/ngocchau-maskable-512.png'];
function expectedType(path){return path.includes('.css?')?'text/css':'image/png';}
function isAsset(response,path){return response.ok&&!response.redirected&&(response.headers.get('content-type')||'').toLowerCase().startsWith(expectedType(path));}
async function staticFetch(path,cache){
  const url=new URL(path,self.location.origin).href;
  const response=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-cache'});
  if(isAsset(response,path)){try{await cache.put(url,response.clone());}catch{}}
  return response;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  try{const cache=await caches.open(CACHE);await Promise.allSettled(PRECACHE.map(p=>staticFetch(p,cache)));}catch{}
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  try{
    const names=await caches.keys();
    await Promise.all(names.filter(k=>(k.startsWith(CACHE_PREFIX)&&k!==CACHE)||k.startsWith('nc-checkin-pwa-static-')).map(k=>caches.delete(k)));
  }catch{}
  try{if(self.registration.navigationPreload)await self.registration.navigationPreload.enable();}catch{}
  await self.clients.claim();
})()));
function offline(){
  return new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ngọc Châu — Mất kết nối</title><body style="background:#10213a;color:#eef4ff;font:16px system-ui;margin:0;padding:32px 20px"><main style="max-width:430px;margin:10vh auto"><h1>Chưa có kết nối mạng</h1><p>Kết nối Internet để đăng nhập và tiếp tục sử dụng. Đơn hàng, khách hàng và phiên đăng nhập không được lưu ngoại tuyến.</p><a style="color:#74e7d2" href="'+OFFLINE_URL+'">Thử lại</a></main></body></html>',{status:503,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
}
self.addEventListener('fetch',event=>{
  const req=event.request;if(req.method!=='GET')return;
  const url=new URL(req.url);if(url.origin!==self.location.origin)return;
  if(req.mode==='navigate'&&HTML.has(url.pathname.toLowerCase())){
    event.respondWith((async()=>{try{const preloaded=await event.preloadResponse;return preloaded||await fetch(req,{cache:'no-store'});}catch{return offline();}})());
    return;
  }
  const path=url.pathname+url.search;if(!ASSETS.has(path))return;
  event.respondWith((async()=>{
    let cache;
    try{cache=await caches.open(CACHE);const hit=await cache.match(url.href);if(hit&&isAsset(hit,path))return hit;}catch{}
    if(!cache)return fetch(req);
    return staticFetch(path,cache);
  })());
});
