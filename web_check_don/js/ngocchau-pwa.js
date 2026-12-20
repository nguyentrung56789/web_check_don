(() => {
  'use strict';
  // Every business page is in the same installed app. No extra per-page workers.
  if(window.top!==window)return;
  const params=new URLSearchParams(location.search);
  try {
    // Keep existing Check-in shortcuts usable, but never route the new app to Check-in.
    if(params.get('pwa')==='ngocchau')sessionStorage.removeItem('nc_checkin_pwa');
    else if(params.get('pwa')==='checkin' && location.pathname==='/checkin_khach_hang.html')sessionStorage.setItem('nc_checkin_pwa','1');
  } catch {}
  const button=document.getElementById('ncInstallApp');
  const standalone=window.matchMedia('(display-mode: standalone)');
  let installPrompt=null,guide=null;
  const installed=()=>navigator.standalone===true||standalone.matches;
  const sync=()=>{if(button)button.hidden=installed();};
  sync();
  standalone.addEventListener?.('change',sync);
  // On pages without an install link the browser's own menu/omnibox handles installation.
  window.addEventListener('beforeinstallprompt',e=>{
    if(!button)return;
    e.preventDefault();installPrompt=e;sync();
  });
  window.addEventListener('appinstalled',()=>{installPrompt=null;if(button)button.hidden=true;if(guide?.open)guide.close();});
  function showGuide(){
    if(!guide){
      guide=document.createElement('dialog');
      guide.id='ncAppInstallGuide';guide.setAttribute('aria-labelledby','ncAppInstallTitle');
      guide.innerHTML='<form method="dialog"><header><h2 id="ncAppInstallTitle">Cài ứng dụng Ngọc Châu</h2><button class="nc-guide-close" type="submit" aria-label="Đóng">×</button></header><p><strong>Máy tính – Chrome / Edge</strong><br>Chọn biểu tượng Cài đặt ứng dụng trên thanh địa chỉ hoặc mở menu trình duyệt → Cài đặt ứng dụng.</p><p><strong>iPhone – Safari</strong><br>Chia sẻ → Thêm vào màn hình chính → Thêm. Bật Mở dưới dạng ứng dụng nếu có.</p><p><strong>Android – Chrome</strong><br>Menu ⋮ → Cài đặt ứng dụng / Thêm vào màn hình chính.</p><button class="nc-guide-done" type="submit">Đóng</button></form>';
      document.body.appendChild(guide);
    }
    if(typeof guide.showModal==='function'){if(!guide.open)guide.showModal();}
    else alert('Máy tính/Android: menu Chrome hoặc Edge → Cài đặt ứng dụng. iPhone: Safari → Chia sẻ → Thêm vào màn hình chính.');
  }
  button?.addEventListener('click',async()=>{
    if(installed())return;
    if(installPrompt){
      const e=installPrompt;installPrompt=null;button.disabled=true;
      try{await e.prompt();const choice=await e.userChoice;if(choice.outcome==='accepted')button.hidden=true;return;}
      catch{/* Browser does not expose the native prompt; use the install guide. */}
      finally{button.disabled=false;}
    }
    showGuide();
  });
  if('serviceWorker' in navigator){
    // Restrict cache contents in sw.js; never cache a login response, token, order or GPS.
    navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'})
      .then(async()=>{
        // Retire only the previous narrow Check-in pilot registration.
        let regs=[];
        try{regs=await navigator.serviceWorker.getRegistrations();}catch{return;}
        for(const r of regs){
          const u=r.active?.scriptURL||r.waiting?.scriptURL||r.installing?.scriptURL;
          if(u&&new URL(u).pathname==='/checkin-sw.js'&&new URL(r.scope).pathname==='/checkin_khach_hang.html')await r.unregister();
        }
      }).catch(err=>console.warn('PWA Ngọc Châu:',err));
  }
})();
