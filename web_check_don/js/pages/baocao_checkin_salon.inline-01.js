
    const CFG_CACHE_KEY    = 'nv_checkin_cfg_v5';
    const FILTER_CACHE_KEY = 'nv_checkin_filters_v2';
    const ROW_CACHE_KEY    = 'nv_checkin_last_rows';
    try { localStorage.removeItem(ROW_CACHE_KEY); } catch (_) {}

    const PAGE_SIZE = 100;

    let supa = null;
    let nhanVienOptions = [];
    let selectedMaNvList = [];

    let currentPage = 1;
    let totalRows = 0;
    let totalPages = 1;

    const $ = s => document.querySelector(s);

    const maNvMulti      = $('#maNvMulti');
    const maNvMultiBtn   = $('#maNvMultiBtn');
    const maNvMultiMenu  = $('#maNvMultiMenu');
    const maNvAllCheck   = $('#maNvAllCheck');
    const maNvOptionList = $('#maNvOptionList');

    const btnFilter  = $('#btnFilter');
    const btnMap     = $('#btnMap');
    const tbody      = $('#tbodyKh');
    const fromDateEl = $('#fromDate');
    const toDateEl   = $('#toDate');
    const presetBtns = document.querySelectorAll('.range-pill');

    const btnPrevPage = $('#btnPrevPage');
    const btnNextPage = $('#btnNextPage');
    const pageInfo    = $('#pageInfo');

    let currentMaNV = '';
    let currentTenNV = '';

    async function checkCurrentLogin(){
      if(typeof window.checkLogin !== 'function'){
        throw new Error('Không tìm thấy check_login.js');
      }

      const loginOk = await window.checkLogin();

      if(!loginOk){
        throw new Error('Not logged in');
      }

      currentMaNV = String(loginOk.ma_nv || '').trim();
      currentTenNV = String(loginOk.ten_nv || '').trim();

      if(!currentMaNV){
        throw new Error('Missing ma_nv');
      }

      console.log(
        '[BAO_CAO_CHECKIN] LOGIN OK:',
        currentMaNV,
        currentTenNV
      );

      return loginOk;
    }

    function setStatus(text, mode){
      const box = document.getElementById('status');
      if(!box) return;

      const dot = box.querySelector('.status-dot');
      const spans = box.querySelectorAll('span');
      const msgSpan = spans[spans.length - 1];

      if(msgSpan) msgSpan.textContent = text;

      box.classList.remove('ok','warn','err');
      if(mode) box.classList.add(mode);

      if(dot){
        if(mode === 'ok') dot.style.background = '#22c55e';
        else if(mode === 'warn') dot.style.background = '#f59e0b';
        else if(mode === 'err') dot.style.background = '#ef4444';
        else dot.style.background = '#9ca3af';
      }
    }

    async function getSbConfig(){
      try{
        const raw = localStorage.getItem(CFG_CACHE_KEY);

        if(raw){
          const c = JSON.parse(raw);

          if(c && c.url && (c.anon || c.role)){
            return c;
          }
        }
      }catch(_){}

      const keyHeader = (typeof window.getInternalKey === 'function')
        ? window.getInternalKey()
        : '';

      const resp = await fetch('/api/getConfig', {
        headers: {
          'x-internal-key': keyHeader
        }
      });

      if(!resp.ok){
        throw new Error('Không lấy được config hệ thống');
      }

      const cfg = await resp.json();

      const result = {
        url: cfg.url,
        anon: cfg.anon,
        role: cfg.role || null
      };

      if(!result.url || !(result.anon || result.role)){
        throw new Error('Config thiếu url / apiKey');
      }

      try{
        localStorage.setItem(CFG_CACHE_KEY, JSON.stringify(result));
      }catch(_){}

      return result;
    }

    async function ensureSupa(){
      if(supa) return supa;

      const cfg = await getSbConfig();
      const apiKey = cfg.role || cfg.anon;

      supa = window.supabase.createClient(cfg.url, apiKey, {
        auth: {
          persistSession:false
        }
      });

      return supa;
    }

    function getActivePresetKey(){
      const btn = document.querySelector('.range-pill.active');
      return btn ? btn.dataset.range : '';
    }

    function saveFilters(presetOverride){
      try{
        const activePreset = presetOverride || getActivePresetKey() || '';

        const state = {
          ma_nv_list: selectedMaNvList || [],
          from: fromDateEl.value || '',
          to: toDateEl.value || '',
          preset: activePreset
        };

        localStorage.setItem(FILTER_CACHE_KEY, JSON.stringify(state));
      }catch(_){}
    }

    function restoreFilters(){
      try{
        const raw = localStorage.getItem(FILTER_CACHE_KEY);
        if(!raw) return false;

        const s = JSON.parse(raw);
        if(!s) return false;

        if(Array.isArray(s.ma_nv_list)){
          selectedMaNvList = s.ma_nv_list
            .map(x => String(x || '').trim())
            .filter(Boolean);
        }else if(typeof s.ma_nv === 'string' && s.ma_nv){
          selectedMaNvList = [s.ma_nv];
        }else{
          selectedMaNvList = [];
        }

        if(typeof s.from === 'string'){
          fromDateEl.value = s.from || '';
        }

        if(typeof s.to === 'string'){
          toDateEl.value = s.to || '';
        }

        presetBtns.forEach(b => b.classList.remove('active'));

        if(s.preset){
          const btn = document.querySelector(`.range-pill[data-range="${s.preset}"]`);
          if(btn) btn.classList.add('active');
        }

        renderNhanVienChecks();
        updateNhanVienButtonText();

        return true;
      }catch(_){
        return false;
      }
    }

    function ymdToDmy(ymd){
      if(!ymd || !ymd.includes('-')) return '';

      const [y,m,d] = ymd.split('-');
      return `${d}/${m}/${y}`;
    }

    function listDates(fromYmd, toYmd){
      const res = [];

      if(!fromYmd || !toYmd) return res;

      let d = new Date(fromYmd);
      const end = new Date(toYmd);

      if(isNaN(d) || isNaN(end)) return res;

      while(d <= end){
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2,'0');
        const dd = String(d.getDate()).padStart(2,'0');

        res.push(`${yyyy}-${mm}-${dd}`);

        d.setDate(d.getDate() + 1);
      }

      return res;
    }

    function applyPreset(key){
      const today = new Date();

      let start = new Date(today);
      let end = new Date(today);

      start.setHours(0,0,0,0);
      end.setHours(0,0,0,0);

      if(key === 'today'){
        // Hôm nay
      }else if(key === 'yesterday'){
        start.setDate(start.getDate() - 1);
        end.setDate(end.getDate() - 1);

      }else if(key === 'thisWeek'){
        // Tuần hiện tại: Thứ 2 -> Chủ nhật
        const day = today.getDay(); // CN=0, T2=1...
        const diffToMonday = day === 0 ? -6 : 1 - day;

        start = new Date(today);
        start.setHours(0,0,0,0);
        start.setDate(today.getDate() + diffToMonday);

        end = new Date(start);
        end.setDate(start.getDate() + 6);

      }else if(key === 'lastWeek'){
        // Tuần trước: Thứ 2 -> Chủ nhật
        const day = today.getDay();
        const diffToMonday = day === 0 ? -6 : 1 - day;

        start = new Date(today);
        start.setHours(0,0,0,0);
        start.setDate(today.getDate() + diffToMonday - 7);

        end = new Date(start);
        end.setDate(start.getDate() + 6);

      }else if(key === 'thisMonth'){
        // Từ ngày 01 đến ngày cuối tháng hiện tại
        start = new Date(today.getFullYear(), today.getMonth(), 1);
        end = new Date(today.getFullYear(), today.getMonth() + 1, 0);

      }else if(key === 'lastMonth'){
        // Từ ngày 01 đến ngày cuối tháng trước
        start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        end = new Date(today.getFullYear(), today.getMonth(), 0);

      }else if(key === '7d'){
        start.setDate(start.getDate() - 6);

      }else if(key === '30d'){
        start.setDate(start.getDate() - 29);

      }else if(key === 'custom'){
        // Giữ nguyên ngày người dùng đang chọn
        return;
      }

      const fmtYmd = d => {
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2,'0');
        const dd = String(d.getDate()).padStart(2,'0');

        return `${yyyy}-${mm}-${dd}`;
      };

      fromDateEl.value = fmtYmd(start);
      toDateEl.value = fmtYmd(end);
    }

    function setActivePreset(btn){
      presetBtns.forEach(b => b.classList.remove('active'));

      if(btn){
        btn.classList.add('active');
      }
    }

    async function loadMaNvOptions(){
      const sb = await ensureSupa();

      setStatus('Đang tải danh sách nhân viên từ kv_nhan_vien...', 'warn');

      const { data, error } = await sb
        .from('kv_nhan_vien')
        .select('ma_nv,ten_nv')
        .not('ma_nv','is',null)
        .order('ten_nv', { ascending:true });

      if(error){
        console.error(error);
        setStatus('⚠️ Lỗi lấy danh sách nhân viên: ' + error.message, 'err');
        return;
      }

      const map = new Map();

      (data || []).forEach(r => {
        const ma = String(r.ma_nv || '').trim();
        const ten = String(r.ten_nv || '').trim();

        if(!ma) return;

        if(!map.has(ma)){
          map.set(ma, ten);
        }
      });

      nhanVienOptions = Array.from(map.entries()).map(([ma_nv, ten_nv]) => ({
        ma_nv,
        ten_nv
      }));

      renderNhanVienChecks();
      updateNhanVienButtonText();

      setStatus('Supabase sẵn sàng. Mời chọn thời gian / nhân viên.', 'ok');
    }

    function renderNhanVienChecks(){
      maNvOptionList.innerHTML = '';

      nhanVienOptions.forEach(nv => {
        const label = document.createElement('label');
        label.className = 'multi-option';

        const checked = selectedMaNvList.includes(nv.ma_nv) ? 'checked' : '';
        const tenHienThi = nv.ten_nv || 'Chưa có tên';

        label.innerHTML = `
          <input type="checkbox" class="ma-nv-check" value="${escapeHtml(nv.ma_nv)}" ${checked} />
          <span>${escapeHtml(tenHienThi)}</span>
        `;

        maNvOptionList.appendChild(label);
      });

      updateAllCheckState();
    }

    function updateNhanVienButtonText(){
      if(!selectedMaNvList.length){
        maNvMultiBtn.textContent = 'Tất cả nhân viên';
        return;
      }

      const names = selectedMaNvList.map(ma => {
        const found = nhanVienOptions.find(x => x.ma_nv === ma);
        return found ? (found.ten_nv || 'Chưa có tên') : 'Chưa có tên';
      });

      maNvMultiBtn.textContent = names.join(', ');
    }

    function updateAllCheckState(){
      if(!maNvAllCheck) return;
      maNvAllCheck.checked = selectedMaNvList.length === 0;
    }

    function updatePaginationUI(){
      totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));

      if(currentPage > totalPages){
        currentPage = totalPages;
      }

      if(pageInfo){
        pageInfo.textContent = `Trang ${currentPage} / ${totalPages}`;
      }

      if(btnPrevPage){
        btnPrevPage.disabled = currentPage <= 1;
      }

      if(btnNextPage){
        btnNextPage.disabled = currentPage >= totalPages;
      }
    }

    function escapeHtml(value){
      return String(value ?? '')
        .replaceAll('&','&amp;')
        .replaceAll('<','&lt;')
        .replaceAll('>','&gt;')
        .replaceAll('"','&quot;')
        .replaceAll("'","&#039;");
    }

    async function fetchData(){
      const sb = await ensureSupa();

      const nvList = selectedMaNvList || [];
      const fYmd = fromDateEl.value;
      const tYmd = toDateEl.value;

      if(fYmd && tYmd && fYmd > tYmd){
        setStatus('⚠️ Ngày "Từ" không được lớn hơn ngày "Đến".', 'warn');
        return;
      }

      const fromIndex = (currentPage - 1) * PAGE_SIZE;
      const toIndex = fromIndex + PAGE_SIZE - 1;

      setStatus('Đang tải dữ liệu từ nv_checkin...', 'warn');
      btnFilter.disabled = true;

      try{
        let q = sb
          .from('nv_checkin')
          .select('ma_nv,ten_nv,ngay,ten_kh,ma_kh,lat,lng,dia_chi,telegram_file_id', { count:'exact' })
          .order('ngay', { ascending:false })
          .range(fromIndex, toIndex);

        const days = listDates(fYmd, tYmd);

        if(days.length === 1){
          const d = ymdToDmy(days[0]);
          q = q.like('ngay', d + '%');
        }else if(days.length > 1){
          const orStr = days.map(d => {
            const ddmmyyyy = ymdToDmy(d);
            return `ngay.like.${ddmmyyyy}%`;
          }).join(',');

          q = q.or(orStr);
        }

        if(nvList.length > 0){
          q = q.in('ma_nv', nvList);
        }

        const { data, error, count } = await q;

        if(error){
          console.error(error);
          tbody.innerHTML = '';
          totalRows = 0;
          updatePaginationUI();
          setStatus('⚠️ Lỗi truy vấn nv_checkin: ' + error.message, 'err');
          return;
        }

        totalRows = count || 0;
        updatePaginationUI();

        try{
          localStorage.setItem(ROW_CACHE_KEY, JSON.stringify(data || []));
        }catch(_){}

        renderRows(data || [], fromIndex);

        setStatus(
          `Đang hiển thị ${(data || []).length} / ${totalRows} dòng check-in.`,
          'ok'
        );
      }finally{
        btnFilter.disabled = false;
      }
    }

    function renderRows(rows, startIndex = 0){
      tbody.innerHTML = '';

      if(!rows.length){
        const tr = document.createElement('tr');
        const td = document.createElement('td');

        td.colSpan = 4;
        td.textContent = 'Không có dữ liệu.';
        td.style.textAlign = 'center';
        td.style.color = '#9ca3af';

        tr.appendChild(td);
        tbody.appendChild(tr);

        return;
      }

      rows.forEach((r, idx) => {
        const tr = document.createElement('tr');

        const td1 = document.createElement('td');
        const td2 = document.createElement('td');
        const td3 = document.createElement('td');
        const td4 = document.createElement('td');

        td1.textContent = startIndex + idx + 1;

        const ngayRaw = r.ngay || '';
        const parts = ngayRaw.split(' ');
        const dayPart = parts[0] || '';
        const timePart = parts[1] || '';

        td2.innerHTML =
          `<span class="col-date-main">${escapeHtml(dayPart)}</span>` +
          (timePart ? `<span class="col-date-time">${escapeHtml(timePart)}</span>` : '');

        const tenKh = r.ten_kh || r.ma_kh || '';
        td3.textContent = tenKh;
        const lat = Number(r.lat), lng = Number(r.lng);
        if (String(r.lat ?? '').trim() && String(r.lng ?? '').trim() &&
            Number.isFinite(lat) && Number.isFinite(lng) &&
            Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
          const link = document.createElement('a');
          link.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(lat + ',' + lng);
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>'; link.setAttribute('aria-label','Xem vị trí');
          link.title = 'Xem vị trí lượt check-in';
          link.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:23px;height:23px;border-radius:7px;background:#e0efff;color:#0965b5;margin-left:4px;vertical-align:middle;text-decoration:none';
          td2.querySelector('.col-date-main').appendChild(link);
        }

        if (String(r.telegram_file_id ?? '').trim()) {
          const b = document.createElement('button');
          b.type = 'button'; b.title = 'Xem ảnh check-in'; b.setAttribute('aria-label',b.title);
          b.style.cssText = 'display:inline-block;border:0;background:none;color:#0965b5;font-size:11px;padding:0;margin:0 0 0 5px;cursor:pointer;text-decoration:underline;white-space:nowrap;vertical-align:baseline';
          b.textContent = 'Xem ảnh';
          b.onclick = async () => {
            const d = document.createElement('dialog');
            d.style.cssText = 'max-width:95vw;max-height:92vh;border:0;border-radius:12px;padding:12px';
            const close = document.createElement('button'); close.textContent='✕ Đóng'; close.style.cssText='display:block;margin:0 0 8px auto';
            const msg = document.createElement('p'); msg.textContent='Đang tải ảnh…';
            const img = document.createElement('img'); img.style.cssText='max-width:85vw;max-height:76vh;object-fit:contain'; img.alt='Ảnh check-in'; img.hidden=true;
            let url; const controller=new AbortController();
            d.append(close,msg,img); document.body.append(d);
            close.onclick=()=>d.close(); d.addEventListener('close',()=>{controller.abort();if(url)URL.revokeObjectURL(url);d.remove();},{once:true}); d.showModal();
            try {
              const response=await fetch('/api/nhan-vien-session',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'checkin_image',telegram_file_id:String(r.telegram_file_id)}),signal:controller.signal});
              if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.error||'Không tải được ảnh');}
              const blob=await response.blob(); if(!d.open)return;
              url=URL.createObjectURL(blob); img.onload=()=>{msg.hidden=true;img.hidden=false;};img.onerror=()=>{msg.textContent='Không hiển thị được ảnh';};img.src=url;
            }catch(e){if(d.open)msg.textContent=e.message;}
          };
          const timeLine = td2.querySelector('.col-date-time') || td2.appendChild(Object.assign(document.createElement('span'), {className:'col-date-time'}));
          timeLine.style.cssText = 'display:flex;align-items:baseline;flex-wrap:nowrap;white-space:nowrap;';
          timeLine.appendChild(b);
        }

        td4.textContent = r.dia_chi || '';
        td4.className = 'col-diachi';

        tr.appendChild(td1);
        tr.appendChild(td2);
        tr.appendChild(td3);
        tr.appendChild(td4);

        tbody.appendChild(tr);
      });
    }

    function bindNhanVienMultiSelectEvents(){
      maNvMultiBtn.addEventListener('click', e => {
        e.stopPropagation();
        maNvMulti.classList.toggle('open');
      });

      maNvMultiMenu.addEventListener('click', e => {
        e.stopPropagation();
      });

      maNvAllCheck.addEventListener('change', () => {
        if(maNvAllCheck.checked){
          selectedMaNvList = [];

          document.querySelectorAll('.ma-nv-check').forEach(chk => {
            chk.checked = false;
          });

          currentPage = 1;
          updateNhanVienButtonText();
          updateAllCheckState();
          saveFilters();
          fetchData();
        }
      });

      maNvOptionList.addEventListener('change', e => {
        const target = e.target;

        if(!(target instanceof HTMLInputElement)) return;
        if(!target.classList.contains('ma-nv-check')) return;

        const ma = String(target.value || '').trim();

        if(target.checked){
          if(!selectedMaNvList.includes(ma)){
            selectedMaNvList.push(ma);
          }
        }else{
          selectedMaNvList = selectedMaNvList.filter(x => x !== ma);
        }

        currentPage = 1;
        updateNhanVienButtonText();
        updateAllCheckState();
        saveFilters();
        fetchData();
      });

      document.addEventListener('click', () => {
        maNvMulti.classList.remove('open');
      });
    }

    function bindPaginationEvents(){
      btnPrevPage.addEventListener('click', () => {
        if(currentPage <= 1) return;

        currentPage -= 1;
        fetchData();
      });

      btnNextPage.addEventListener('click', () => {
        if(currentPage >= totalPages) return;

        currentPage += 1;
        fetchData();
      });
    }

    async function init(){
      let daXacThuc = false;

      try{
        const loginOk = await checkCurrentLogin();

        if(!loginOk){
          return;
        }

        daXacThuc = true;

        document.body.classList.add('ready');

        await ensureSupa();
        setStatus('✅ Supabase sẵn sàng.', 'ok');

      }catch(e){
        console.error('[BAO_CAO_CHECKIN] INIT ERROR:', e);

        if(!daXacThuc){
          if(typeof window.logoutCheck === 'function'){
            window.logoutCheck(
              e?.message || 'Không kiểm tra được đăng nhập'
            );
          }else{
            location.replace('./login.html');
          }

          return;
        }

        document.body.classList.add('ready');
        setStatus('❌ Không thể kết nối Supabase: ' + (e.message || e), 'err');
        return;
      }

      bindNhanVienMultiSelectEvents();
      bindPaginationEvents();

      await loadMaNvOptions();

      const restored = restoreFilters();

      if(!restored){
        const todayBtn = document.querySelector('.range-pill[data-range="today"]');
        applyPreset('today');
        setActivePreset(todayBtn);
      }

      presetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.range;

          setActivePreset(btn);
          applyPreset(key);
          saveFilters(key);

          if(key !== 'custom'){
            currentPage = 1;
            fetchData();
          }
        });
      });

      btnFilter.addEventListener('click', () => {
        currentPage = 1;
        saveFilters();
        fetchData();
      });

      fromDateEl.addEventListener('change', () => {
        const customBtn = document.querySelector('.range-pill[data-range="custom"]');

        setActivePreset(customBtn);
        saveFilters('custom');

        if(fromDateEl.value && toDateEl.value){
          currentPage = 1;
          fetchData();
        }
      });

      toDateEl.addEventListener('change', () => {
        const customBtn = document.querySelector('.range-pill[data-range="custom"]');

        setActivePreset(customBtn);
        saveFilters('custom');

        if(fromDateEl.value && toDateEl.value){
          currentPage = 1;
          fetchData();
        }
      });

      btnMap.addEventListener('click', () => {
        saveFilters();
        location.href = './bando_checkin.html';
      });

      await fetchData();
    }

    init();
  