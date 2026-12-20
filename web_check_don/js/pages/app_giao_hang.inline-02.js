
(function bindDeliveryPendingPopup(){
  const el=id=>document.getElementById(id);
  const dialog=el('deliveryPendingDialog'),table=el('deliveryPendingTable'),body=el('deliveryPendingBody'),notice=el('deliveryPendingMessage'),content=el('deliveryPendingContent'),closeButton=el('deliveryPendingClose');
  let request=null,seq=0,lastButton=null;
  // Chỉ tải khi bấm badge. Admin được xem toàn bộ đơn của khách;
  // nhân viên vẫn dùng phạm vi người quét hiện hành của danh sách giao hàng.
  async function readPendingCustomer(maKh,scope,signal){
    if(!scope||currentEmployee()!==scope.maNv)throw new Error('Tài khoản đã thay đổi, vui lòng mở lại danh sách.');
    const conditions=['or('+NON_COD_FILTER+')','or(id_trang_thai.is.null,id_trang_thai.not.in.(3,18))'];
    const scopedIds=[...statusCatalog.keys()].filter(id=>/^\d+$/.test(id)&&!['3','18'].includes(id));
    if(!scope.admin){
      if(!scope.ownId)throw new Error('Chưa xác định người quét.');
      if(!scopedIds.length)return [];
      conditions.push('or('+scopedIds.map(id=>'and(id_trang_thai.eq.'+id+',id_trang_thai_giao_hang.eq.'+id+')').join(',')+')');
    }
    const tableName=scope.admin?TABLE_DON:ORDERS_READ_VIEW;
    const columns='id,ma_hd,ma_kh,ten_kh,tong_tien,id_nv,ma_vd,id_trang_thai'+(scope.admin?'':',ten_nv,id_nhan_vien,id_trang_thai_giao_hang');
    const unique=new Map();
    for(let offset=0;;offset+=500){
      if(signal.aborted)throw new DOMException('Aborted','AbortError');
      if(currentEmployee()!==scope.maNv)throw new Error('Tài khoản đã thay đổi.');
      let q=supa.from(tableName).select(columns).eq('ma_kh',maKh);
      if(!scope.admin)q=q.eq('id_nhan_vien',scope.ownId);
      q=q.or('and('+conditions.join(',')+')').order('ma_hd',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499).abortSignal(signal);
      const {data,error}=await q;
      if(error)throw error;
      for(const row of data||[]){
        const ma=safeTrim(row.ma_hd);
        const allowed=scope.admin||(safeTrim(row.id_nhan_vien)===scope.ownId&&scopedIds.includes(safeTrim(row.id_trang_thai))&&safeTrim(row.id_trang_thai)===safeTrim(row.id_trang_thai_giao_hang));
        if(allowed&&ma&&safeTrim(row.ma_kh)===maKh&&isNonCodOrder(row)&&!isDeliveredOrder(row)&&!unique.has(ma))unique.set(ma,row);
      }
      if((data||[]).length<500)break;
    }
    return [...unique.values()];
  }
  function sellerNamesFromRows(rows){
    const names=new Map();
    for(const r of rows){const id=safeTrim(r.id_nv),name=safeTrim(r.ten_nv);if(id&&name&&!names.has(id))names.set(id,name);}
    return names;
  }
  async function loadPendingSellerNames(rows,names,signal){
    const missing=[...new Set(rows.map(r=>safeTrim(r.id_nv)).filter(id=>id&&!names.has(id)))];
    for(let i=0;i<missing.length;i+=100){
      if(signal.aborted)throw new DOMException('Aborted','AbortError');
      const {data,error}=await supa.from('kv_nhan_vien').select('id_nv,ten_nv').in('id_nv',missing.slice(i,i+100)).order('id_nv').order('ten_nv').abortSignal(signal);
      if(error)throw error;
      for(const r of data||[]){const id=safeTrim(r.id_nv),name=safeTrim(r.ten_nv);if(id&&name&&!names.has(id))names.set(id,name);}
    }
    return names;
  }
  function renderPendingRows(rows,names){
    const frag=document.createDocumentFragment();
    for(const r of rows){
      const tr=document.createElement('tr'),money=r.tong_tien==null?null:Number(r.tong_tien),id=safeTrim(r.id_nv);
      const fields=[r.ma_hd,r.ten_kh,Number.isFinite(money)?money.toLocaleString('vi-VN'):'—',names.get(id)||safeTrim(r.ten_nv)||id||'—'];
      for(const value of fields){const td=document.createElement('td');td.textContent=String(value??'');tr.appendChild(td);}
      frag.appendChild(tr);
    }
    body.replaceChildren(frag);table.hidden=rows.length===0;
  }
  async function showPendingCustomer(button){
    const maKh=safeTrim(button.dataset.maKh),scope=ordersScannerScope;
    if(!maKh||!scope||!supa)return;
    try{if(currentEmployee()!==scope.maNv)throw new Error('Tài khoản đã thay đổi. Vui lòng mở lại danh sách.');}
    catch(e){showSlide(e.message,'err');return;}
    const shownCount=Number(button.dataset.pendingCount)||0;
    lastButton=button;request?.abort();const controller=new AbortController();request=controller;
    const version=++seq,current=()=>version===seq&&!controller.signal.aborted&&dialog.open;
    body.replaceChildren();table.hidden=true;notice.textContent='Đang tải các đơn chưa giao…';content.setAttribute('aria-busy','true');
    el('deliveryPendingTitle').textContent='Đơn chưa giao của khách hàng';
    if(!dialog.open)dialog.showModal();
    closeButton.focus();
    try{
      await supabaseReady;
      const rows=await readPendingCustomer(maKh,scope,controller.signal);
      if(!current()||currentEmployee()!==scope.maNv)return;
      const name=safeTrim(rows[0]?.ten_kh);
      el('deliveryPendingTitle').textContent=(name?name+' — ':'')+rows.length+' đơn chưa giao';
      const scopeNote=!scope.admin&&shownCount>rows.length?'Hiển thị các đơn thuộc quyền xem của bạn.':'';
      notice.textContent=rows.length?scopeNote:(scopeNote||'Không còn đơn không COD chưa giao trong phạm vi được xem.');
      const names=sellerNamesFromRows(rows);renderPendingRows(rows,names);content.setAttribute('aria-busy','false');
      if(!rows.length)return;
      try{await loadPendingSellerNames(rows,names,controller.signal);if(current()&&currentEmployee()===scope.maNv)renderPendingRows(rows,names);}
      catch(error){if(current()){console.warn('Không đọc được người bán:',error);notice.textContent=[scopeNote,'Một số người bán đang hiển thị theo mã nhân viên.'].filter(Boolean).join(' ');}}
    }catch(error){
      if(!current())return;
      console.warn('Không tải được đơn chưa giao:',error);notice.textContent='Không tải được danh sách. Đóng popup rồi bấm lại để thử.';
    }finally{if(current())content.setAttribute('aria-busy','false');}
  }
  ordersList.addEventListener('click',e=>{
    const button=e.target.closest?.('button.order-pending-count');
    if(!button)return;
    e.preventDefault();e.stopImmediatePropagation();void showPendingCustomer(button);
  },true);
  closeButton.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    ++seq;request?.abort();request=null;body.replaceChildren();table.hidden=true;content.setAttribute('aria-busy','false');
    if(lastButton?.isConnected)lastButton.focus({preventScroll:true});lastButton=null;
  });
  window.addEventListener('pagehide',()=>{++seq;request?.abort();});
})();
