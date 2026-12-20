
(function bindPackingScanner(){
  const el=id=>document.getElementById(id);
  const dialog=el('packingScanDialog'), input=el('packingScanInput');
  let reader=null, running=false, cameraBusy=false, busy=false, count=0, lastCameraCode='', lastCameraAt=0;
  const say=(text,state='')=>{el('packingScanMsg').textContent=text;el('packingScanMsg').dataset.state=state;};
  const cameraSay=text=>{el('packingCameraMsg').textContent=text;};
  // Mở khóa âm thanh từ thao tác người dùng (Safari/iPhone, Chrome).
  let packingAudio=null;
  function unlockPackingAudio(){
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return;
      if(!packingAudio||packingAudio.state==='closed')packingAudio=new Audio();
      if(packingAudio.state!=='running')void packingAudio.resume().catch(()=>{});
    }catch(e){console.warn('Không mở được âm thanh:',e);}
  }
  async function packingSuccessBeep(){
    try{
      if(!packingAudio)return;
      if(packingAudio.state!=='running')await packingAudio.resume();
      const ctx=packingAudio,t=ctx.currentTime;
      // Hai tiếng bíp rõ, âm lượng tối đa của tín hiệu, không chồng âm.
      for(const offset of [0,0.45]){
        const start=t+offset;
        const osc=ctx.createOscillator(),gain=ctx.createGain();
        osc.type='square';osc.frequency.setValueAtTime(2500,start);
        gain.gain.setValueAtTime(0,start);
        gain.gain.linearRampToValueAtTime(1,start+0.008);
        gain.gain.setValueAtTime(1,start+0.33);
        gain.gain.linearRampToValueAtTime(0,start+0.35);
        osc.connect(gain);gain.connect(ctx.destination);
        osc.onended=()=>{osc.disconnect();gain.disconnect();};
        osc.start(start);osc.stop(start+0.35);
      }
    }catch(e){console.warn('Không phát được tiếng bíp:',e);}
  }

  function controls(){
    el('packingCameraStart').disabled=cameraBusy||running;
    el('packingCameraStop').disabled=cameraBusy||!running;
    el('packingScanSubmit').disabled=busy;
    el('packingScanClose').disabled=busy||cameraBusy;
  }
  function normalizeCode(raw){
    let code=String(raw||'').trim();
    const match=code.match(/[?&]ma_hd=([^&#]+)/i);
    if(match)code=decodeURIComponent(match[1]).trim();
    return code;
  }
  async function submit(raw,fromCamera=false){
    if(busy||!dialog.open||!supa)return;
    let code;
    try{code=normalizeCode(raw);}catch{say('Mã QR không hợp lệ.','err');return;}
    if(!code){say('Vui lòng nhập mã hóa đơn.','err');return;}
    if(fromCamera){
      const now=Date.now();
      if(code===lastCameraCode&&now-lastCameraAt<5000)return;
      lastCameraCode=code;lastCameraAt=now;
    }
    busy=true;manualStatusSaving++;controls();say('Đang kiểm tra '+code+'…');
    let refreshNeeded=false;
    try{
      // Quét đóng hàng CHỈ tìm theo ma_hd, không fallback sang ma_vd.
      const result=await restrictStaff(supa.from(TABLE).select('id,ma_hd,don_dong_hang,id_trang_thai').eq('ma_hd',code)).limit(2);
      if(result.error)throw result.error;
      if(!result.data?.length)throw new Error('Không tìm thấy mã hóa đơn: '+code+'. Chỉ chấp nhận mã hóa đơn (ma_hd).');
      if(result.data.length!==1)throw new Error('Mã trùng nhiều hóa đơn. Vui lòng nhập đúng mã hóa đơn.');
      const row=result.data[0],ma=String(row.ma_hd);
      const printed=statusId(INTERNAL_STATUS.PRINTED);
      const hasPrintedHistory=async()=>{
        const {data,error}=await supa.from('giao_hang').select('ma_hd,id_trang_thai')
          .eq('ma_hd',ma).eq('id_trang_thai',printed).limit(1);
        if(error)throw new Error('Không kiểm tra được lịch sử Đã in: '+(error.message||error));
        return !!data?.length;
      };
      const wasPacked=row.don_dong_hang===true;
      const alreadyPrinted=await hasPrintedHistory();
      if(wasPacked&&alreadyPrinted){say('Đơn '+ma+' đã đóng hàng và có lịch sử Đã in trước đó.','ok');return;}
      const idNv=String(STAFF_OWN_ID??'').trim();
      if(!alreadyPrinted&&(!idNv||!getCurrentNVID()))throw new Error('Không xác định được mã người quét. Vui lòng đăng nhập lại.');
      if(!wasPacked||String(row.id_trang_thai??'').trim()!==printed){
        // Cập nhật cùng lúc cờ đóng hàng và trạng thái Đã in (22) trong don_hang.
        // So sánh trạng thái/cờ cũ để không ghi đè một thao tác vừa được thiết bị khác cập nhật.
        let q=restrictStaff(supa.from(TABLE).update({don_dong_hang:true,id_trang_thai:printed}).eq('id',row.id).eq('ma_hd',ma));
        q=wasPacked?q.eq('don_dong_hang',true):q.or('don_dong_hang.eq.false,don_dong_hang.is.null');
        q=row.id_trang_thai===null?q.is('id_trang_thai',null):q.eq('id_trang_thai',row.id_trang_thai);
        refreshNeeded=true;
        const {data,error}=await q.select('id,ma_hd,don_dong_hang,id_trang_thai');
        if(error)throw error;
        if(data?.length!==1||data[0].don_dong_hang!==true||String(data[0].id_trang_thai??'').trim()!==printed)
          throw new Error('Chưa xác nhận cập nhật đóng hàng và Đã in. Đơn có thể vừa thay đổi, vui lòng kiểm tra và quét lại.');
      }
      // Chỉ INSERT lịch sử 22 nếu chưa có; quét lại có thể bổ sung lịch sử còn thiếu.
      if(!alreadyPrinted){
        refreshNeeded=true;
        try{
          if(!await hasPrintedHistory()){
            const timestamp=new Date(Date.now()+7*3600000).toISOString().slice(0,-1);
            const {error}=await supa.from('giao_hang').insert({
              ma_hd:ma,id_trang_thai:printed,id_nhan_vien:idNv,ngay_trang_thai:timestamp
            });
            if(error&&!(error.code==='23505'&&await hasPrintedHistory()))throw error;
          }
          if(!await hasPrintedHistory())throw new Error('Chưa đọc được bản ghi lịch sử Đã in (22).');
        }catch(e){
          throw new Error('Đơn '+ma+' đã cập nhật đóng hàng và trạng thái Đã in nhưng chưa xác nhận được lịch sử Đã in. Quét lại mã hóa đơn để bổ sung. '+(e.message||e));
        }
      }
      selectedPacking.set(ma,true);
      const tr=document.querySelector(`#tbody tr[data-ma="${CSS.escape(ma)}"]`);
      if(tr){
        const check=tr.querySelector('.order-check');if(check)check.dataset.packed='true';
        const cell=tr.querySelector('[data-cell="don_hang"]');if(cell)cell.innerHTML=renderPacking({don_dong_hang:true});
        refreshSelectionUI();
      }
      void packingSuccessBeep(); // Chỉ thành công khi đã xác nhận đóng hàng, trạng thái và lịch sử 22.
      if(!wasPacked){count++;el('packingScanCount').textContent='Đã đóng: '+count;}
      say(wasPacked?'✓ '+ma+' — Đã bổ sung lịch sử Đã in':'✓ '+ma+' — Đã đóng hàng và có lịch sử Đã in','ok');
    }catch(e){say(e.message||String(e),'err');}
    finally{
      busy=false;manualStatusSaving=Math.max(0,manualStatusSaving-1);controls();
      if(refreshNeeded)window.requestOrderListRefresh?.();
      if(dialog.open&&!fromCamera){input.value='';input.focus();}
    }
  }
  async function startCamera(){
    if(cameraBusy||running||!dialog.open)return;
    cameraBusy=true;controls();
    try{
      if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Camera cần HTTPS và trình duyệt hỗ trợ.');
      if(!window.Html5Qrcode)throw new Error('Chưa tải được thư viện QR. Bấm Bật camera để thử lại.');
      reader=new Html5Qrcode('packingReader',{formatsToSupport:[Html5QrcodeSupportedFormats.QR_CODE,Html5QrcodeSupportedFormats.CODE_128,Html5QrcodeSupportedFormats.CODE_39,Html5QrcodeSupportedFormats.EAN_13],verbose:false});
      await reader.start({facingMode:'environment'},{fps:10,qrbox:(w,h)=>{const size=Math.floor(Math.min(w,h)*0.75);return {width:size,height:size};}},decoded=>{void submit(decoded,true);},()=>{});
      running=true;cameraSay('Camera đang quét — đưa mã QR vào khung.');
    }catch(e){cameraSay('Không bật được camera: '+(e.message||e)+'. Bạn vẫn có thể nhập mã bằng tay.');try{reader?.clear();}catch{}reader=null;}
    finally{cameraBusy=false;controls();}
  }
  async function stopCamera(){
    if(cameraBusy||!running)return;
    cameraBusy=true;controls();
    try{await reader.stop();running=false;reader.clear();reader=null;cameraSay('Camera đã tắt.');}
    catch(e){cameraSay('Không tắt được camera: '+(e.message||e));}
    finally{cameraBusy=false;controls();}
  }

  el('btnPackingScan').addEventListener('click',()=>{
    if(!supa){alert('Supabase chưa sẵn sàng.');return;}
    if(selectionBusy)return;
    unlockPackingAudio();
    count=0;lastCameraCode='';lastCameraAt=0;input.value='';el('packingScanCount').textContent='Đã đóng: 0';say('Sẵn sàng quét mã.');
    dialog.showModal();input.focus();void startCamera();
  });
  el('packingScanForm').addEventListener('submit',e=>{e.preventDefault();unlockPackingAudio();void submit(input.value);});
  el('packingCameraStart').addEventListener('click',()=>{unlockPackingAudio();void startCamera();});
  el('packingCameraStop').addEventListener('click',stopCamera);
  async function close(){if(busy||cameraBusy)return;await stopCamera();if(!running)dialog.close();}
  el('packingScanClose').addEventListener('click',close);
  dialog.addEventListener('cancel',e=>{e.preventDefault();void close();});
  window.addEventListener('pagehide',()=>{if(running&&!cameraBusy)void stopCamera();});
  controls();
})();
