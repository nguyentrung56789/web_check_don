// Shared Home / Back navigation; no database calls or background timers.
(()=>{
  'use strict';
  const closeIds={
    deliveryPageFrame:'closeDeliveryPage',
    customerMapFrame:'closeCustomerMap',
    detailFrame:'detailClose',
    deliveryEmbedFrame:'deliveryEmbedClose',
    __mapFrame:'__mapHeader',
    ciFrame:'ciHeader',
    scanFrame:'scanClose',
    mapFrame:'closeMap'
  };
  function localReferrer(){
    try{
      if(!document.referrer)return null;
      const ref=new URL(document.referrer);
      if(ref.origin!==location.origin||!ref.pathname.toLowerCase().endsWith('.html')||
        ref.pathname.toLowerCase().endsWith('/login.html')||ref.href===location.href)return null;
      return ref;
    }catch{return null;}
  }
  function closeEmbeddedPage(){
    if(window.parent===window)return false;
    try{
      const frame=window.frameElement;
      if(!frame)return false;
      const doc=frame.ownerDocument;
      const id=closeIds[frame.id];
      const exact=id&&doc.getElementById(id);
      if(exact){exact.click();return true;}
      const wrapper=frame.closest('dialog,[role="dialog"]');
      const close=wrapper?.querySelector('button[data-close],button.modal-close,button.order-popup-close,button[aria-label^="Đóng"],button[title^="Đóng"]');
      if(close){close.click();return true;}
      if(wrapper?.tagName==='DIALOG'&&wrapper.open){wrapper.close();return true;}
    }catch{}
    return false;
  }
  document.querySelectorAll('.nc-page-nav').forEach(nav=>{
    nav.addEventListener('click',event=>{
      const link=event.target.closest('.nc-nav-button');
      if(!link)return;
      // Do not trigger delegated clicking/closing on the enclosing header.
      event.stopPropagation();
      if(!link.classList.contains('nc-nav-back')||event.defaultPrevented||
        event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
      if(closeEmbeddedPage()){event.preventDefault();return;}
      const ref=localReferrer();
      if(window.parent===window&&ref&&history.length>1){
        event.preventDefault();
        history.back();
      }else if(ref){
        event.preventDefault();
        try{window.top.location.assign(ref.href);}
        catch{location.assign(ref.href);}
      }
      // With no same-origin previous page, the link's safe fallback is used.
    });
  });
})();
