
    // Adapter: nếu có getConfig('cod') thì chuyển thành window.COD_CONFIG
    (function(){
      try{
        if(!window.COD_CONFIG && typeof window.getConfig==='function'){
          const c = window.getConfig('cod')||{};
          window.COD_CONFIG = {
            url: c.url, key: c.key,
            table: c.table || 'don_hang_kiot_cod',
            keyCol: 'ma_vd', dateCol: 'ngay_dong_hang', manage_url: ''
          };
        }
      }catch(_){}
    })();
  