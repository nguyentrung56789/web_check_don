
(function bindCustomerMap(){
  const dialog=document.getElementById('customerMapDialog');
  const frame=document.getElementById('customerMapFrame');
  const title=document.getElementById('customerMapTitle');
  document.getElementById('tbody').addEventListener('click',e=>{
    const link=e.target.closest('.location-link');
    if(!link)return;
    e.preventDefault();e.stopImmediatePropagation();
    const maKh=String(link.dataset.maKh||'').trim();
    if(!maKh)return;
    const url=new URL('./map_tuyen.html',location.href);
    url.searchParams.set('ids',maKh);
    url.searchParams.set('no_logo','1');
    title.textContent='Vị trí: '+(link.dataset.tenKh||'Khách hàng')+' ('+maKh+')';
    frame.src=url.href;
    if(!dialog.open)dialog.showModal();
  },true);
  document.getElementById('closeCustomerMap').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{frame.src='about:blank';});
})();
