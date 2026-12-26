
(function bindDeliveryAndPendingPopups(){
  const el=id=>document.getElementById(id);
  const deliveryDialog=el('deliveryPageDialog'),deliveryFrame=el('deliveryPageFrame'),deliveryButton=el('btnOpenDeliveryPage');
  deliveryButton.addEventListener('click',()=>{
    if(deliveryDialog.open)return;
    deliveryFrame.src='./check_giao_hang.html?embed=1';
    deliveryDialog.showModal();
    el('closeDeliveryPage').focus();
  });
  el('closeDeliveryPage').addEventListener('click',()=>deliveryDialog.close());
  deliveryDialog.addEventListener('close',()=>{
    deliveryFrame.src='about:blank';
    deliveryButton.focus({preventScroll:true});
    // Thao tác giao hàng có thể vừa được cập nhật trong iframe.
    if(supa&&STAFF_PERMISSION_READY)window.requestOrderListRefresh?.();
  });
  window.addEventListener('message',e=>{
    if(e.origin===location.origin&&e.source===deliveryFrame.contentWindow&&e.data?.type==='close-delivery-page'&&deliveryDialog.open)deliveryDialog.close();
  });

  // Chỉ tải chi tiết lúc nhân viên bấm số đơn. Điều kiện y hệt số đếm,
  // nhưng giới hạn các dòng được xem theo quyền xem đơn hàng hiện có.
  const dialog=el('customerPendingDialog'),body=el('customerPendingBody'),table=el('customerPendingTable'),notice=el('customerPendingMessage'),content=el('customerPendingContent');
  let request=null,seq=0,lastButton=null;
  async function readPendingCustomer(maKh,signal){
    const unique=new Map();
    for(let offset=0;;offset+=500){
      if(signal.aborted)throw new DOMException('Aborted','AbortError');
      const q=restrictStaff(supa.from(READ_VIEW).select('id,ma_hd,ngay,ma_kh,ten_kh,tong_tien,id_nv,ma_vd,id_trang_thai,id_trang_thai_don_hang'))
        .eq('ma_kh',maKh)
        .or('and(or('+NON_COD_FILTER+'),or(id_trang_thai_don_hang.is.null,id_trang_thai_don_hang.not.in.(3,18)),or(id_trang_thai.is.null,id_trang_thai.not.in.(3,18)))')
        .order('ma_hd',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499).abortSignal(signal);
      const {data,error}=await q;
      if(error)throw error;
      for(const row of data||[]){
        const ma=String(row.ma_hd??'').trim();
        if(ma&&String(row.ma_kh??'').trim()===maKh&&isPendingNonCodOrder(row)&&!unique.has(ma))unique.set(ma,row);
      }
      if((data||[]).length<500)break;
    }
    return [...unique.values()];
  }
  async function readPendingSellerNames(rows,signal){
    const names=new Map(SELLER_NAMES);
    if(STAFF_OWN_ID&&STAFF_OWN_NAME)names.set(STAFF_OWN_ID,STAFF_OWN_NAME);
    const missing=[...new Set(rows.map(r=>String(r.id_nv??'').trim()).filter(k=>k&&!names.has(k)))];
    for(let i=0;i<missing.length;i+=100){
      if(signal.aborted)throw new DOMException('Aborted','AbortError');
      const {data,error}=await supa.from('kv_nhan_vien').select('id_nv,ten_nv')
        .in('id_nv',missing.slice(i,i+100)).order('id_nv').order('ten_nv').abortSignal(signal);
      if(error)throw error;
      for(const r of data||[]){
        const k=String(r.id_nv??'').trim(),name=String(r.ten_nv??'').trim();
        if(k&&name&&!names.has(k))names.set(k,name);
      }
    }
    return names;
  }
  const pendingInvoiceDateFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'});
  function pendingInvoiceDate(value){
    if(!value)return '—';
    const date=new Date(value);
    return Number.isNaN(date.getTime())?'—':pendingInvoiceDateFormatter.format(date).replace(/\//g,'-');
  }
  function renderPendingRows(rows,names){
    const frag=document.createDocumentFragment();
    for(const r of rows){
      const tr=document.createElement('tr'),money=r.tong_tien==null?null:Number(r.tong_tien);
      const nv=String(r.id_nv??'').trim();
      const fields=[r.ma_hd,pendingInvoiceDate(r.ngay),r.ten_kh,Number.isFinite(money)?money.toLocaleString('vi-VN'):'—',names.get(nv)||sellerName(r)];
      for(const value of fields){const td=document.createElement('td');td.textContent=String(value??'');tr.appendChild(td);}
      frag.appendChild(tr);
    }
    body.replaceChildren(frag);
    table.hidden=rows.length===0;
  }
  async function showPendingCustomer(button){
    const maKh=String(button.dataset.maKh||button.closest('tr')?.dataset.kh||'').trim();
    if(!maKh||!STAFF_PERMISSION_READY||!supa)return;
    const shownCount=Number(button.dataset.pendingCount)||0;
    lastButton=button;request?.abort();const controller=new AbortController();request=controller;
    const version=++seq;
    const current=()=>version===seq&&!controller.signal.aborted&&dialog.open;
    body.replaceChildren();table.hidden=true;notice.textContent='Đang tải các đơn chưa giao…';
    content.setAttribute('aria-busy','true');
    el('customerPendingTitle').textContent='Đơn chưa giao của khách hàng';
    if(!dialog.open)dialog.showModal();
    el('closeCustomerPending').focus();
    try{
      const rows=await readPendingCustomer(maKh,controller.signal);
      if(!current())return;
      const name=String(rows[0]?.ten_kh??'').trim();
      el('customerPendingTitle').textContent=(name?name+' — ':'')+rows.length+' đơn chưa giao';
      const scopeNote=!STAFF_CAN_MANAGE_ORDERS&&shownCount>rows.length?'Hiển thị các đơn thuộc quyền xem của bạn.':'';
      notice.textContent=rows.length?scopeNote:(scopeNote||'Không còn đơn không COD chưa giao trong phạm vi được xem.');
      // Hiện danh sách ngay cả khi danh mục người bán chưa tải xong.
      let names=new Map(SELLER_NAMES);
      if(STAFF_OWN_ID&&STAFF_OWN_NAME)names.set(STAFF_OWN_ID,STAFF_OWN_NAME);
      renderPendingRows(rows,names);
      content.setAttribute('aria-busy','false');
      if(!rows.length)return;
      try{names=await readPendingSellerNames(rows,controller.signal);if(current())renderPendingRows(rows,names);}
      catch(error){if(current()){console.warn('Không đọc được tên người bán:',error);notice.textContent=[scopeNote,'Một số người bán đang hiển thị theo mã nhân viên.'].filter(Boolean).join(' ');}}
    }catch(error){
      if(!current())return;
      console.error('Không tải được đơn chưa giao:',error);
      notice.textContent='Không tải được danh sách đơn. Đóng popup rồi bấm lại để thử.';
    }finally{if(current())content.setAttribute('aria-busy','false');}
  }
  el('tbody').addEventListener('click',e=>{
    const button=e.target.closest?.('button.customer-pending-count');
    if(!button)return;
    e.preventDefault();e.stopImmediatePropagation();void showPendingCustomer(button);
  },true);
  el('closeCustomerPending').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{
    ++seq;request?.abort();request=null;body.replaceChildren();table.hidden=true;content.setAttribute('aria-busy','false');
    if(lastButton?.isConnected)lastButton.focus({preventScroll:true});
    lastButton=null;
  });
})();
