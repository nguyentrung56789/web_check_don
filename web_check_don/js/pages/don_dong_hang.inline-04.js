(function protectedInit(){
  const message=document.getElementById('packingBootMessage');
  let busy=false, started=false;
  function warn(text){message.textContent=text;}
  async function start(){
    if(started||busy)return;
    busy=true;
    try{
      if(typeof window.checkLogin!=='function'||typeof init!=='function'){
        warn('Chưa tải đủ tệp của trang. Kiểm tra kết nối rồi bấm Thử lại.');
        return;
      }
      // Reveal only the empty page shell; init and business data still require a valid session.
      try {
        const cached=JSON.parse(localStorage.getItem('nv')||'null');
        if(cached?.id && cached?.ma_nv) document.body.classList.add('ready');
      } catch {}
      const user=await window.checkLogin();
      if(!user){
        document.body.classList.remove('ready');
        warn(navigator.onLine===false?'Máy đang mất mạng. Trang sẽ tự thử lại khi có kết nối.':'Chưa xác minh được phiên. Bấm Thử lại hoặc đăng nhập lại.');
        return;
      }
      if(!window.supabase?.createClient){
        document.body.classList.remove('ready');
        warn('Không tải được thư viện Supabase. Kiểm tra mạng rồi bấm Thử lại.');
        return;
      }
      started=true;
      window.removeEventListener('online',start);
      window.removeEventListener('focus',start);
      document.body.classList.add('ready');
      await init();
    }catch(error){
      console.error('[DON_DONG_HANG] Khởi tạo thất bại',error?.name);
      if(!started){document.body.classList.remove('ready');warn('Không kiểm tra được phiên đăng nhập. Vui lòng thử lại.');}
      else{
        const label=document.getElementById('sbMsg');
        label.textContent='Không tải được đơn hàng. Hãy tải lại trang.';
        label.className='err';
      }
    }finally{busy=false;}
  }
  window.addEventListener('online',start);
  window.addEventListener('focus',start);
  void start();
})();
