const APP_VERSION = '20261220_PREFETCH_EMPLOYEE_SESSIONS';
    console.log('Đang chạy bản:', APP_VERSION);
    const USER_TABLE = 'kv_nhan_vien';
    const ROLE_TABLE = 'kv_vai_tro';
    const CFG_CACHE_KEY = 'cod_cfg_cache_v2';
    const PAGE_SIZE = 10;

    let supabaseClient = null;
    let canManageSessions = false;
    let sessionCountSequence = 0;
    let sessionSnapshot=null, sessionSnapshotPending=null;
    const SESSION_SNAPSHOT_TTL=30000;
    let currentPage = 1;
    let totalRows = 0;
    let currentUsers = [];
    let allRoles = [];
    let roleUsersMap = new Map();
    let selectedIds = new Set();
    let userLoadVersion = 0;
    let userLoadController = null;
    let searchTimer = null;

    const $ = (id) => document.getElementById(id);

    function escapeHtml(value){
      return String(value ?? '')
        .replaceAll('&','&amp;')
        .replaceAll('<','&lt;')
        .replaceAll('>','&gt;')
        .replaceAll('"','&quot;')
        .replaceAll("'",'&#039;');
    }

    function showToast(message,type='ok'){
      const toast=$('toast');
      toast.textContent=message;
      toast.className=`toast show ${type}`;
      clearTimeout(showToast.timer);
      showToast.timer=setTimeout(()=>toast.className='toast',3200);
    }

    function openModal(id){ $(id).classList.add('show'); }
    function closeModal(id){ $(id).classList.remove('show'); }

    function formatPhone(phone){
      const value=String(phone ?? '').trim();
      return (!value || value==='0') ? '—' : value;
    }

    async function ensureInternalKeyLoaded(){
      if(typeof window.getInternalKey==='function'){
        return window.getInternalKey() || '';
      }

      await new Promise(resolve=>{
        const script=document.createElement('script');
        script.src='./js/internal_key.js';
        script.onload=resolve;
        script.onerror=resolve;
        document.head.appendChild(script);
      });

      return typeof window.getInternalKey==='function'
        ? window.getInternalKey() || ''
        : '';
    }

    function normalizeSupabaseConfig(cfg){
      if(!cfg || typeof cfg!=='object') return null;

      const url=
        cfg.url ||
        cfg.SUPABASE_URL ||
        cfg.supabaseUrl ||
        cfg.supabase_url ||
        '';

      const key=
        cfg.anon ||
        cfg.key ||
        cfg.SUPABASE_ANON ||
        cfg.SUPABASE_ANON_KEY ||
        cfg.supabaseAnon ||
        cfg.supabaseKey ||
        cfg.supabase_anon_key ||
        '';

      if(!url || !key) return null;
      return {url:String(url).trim(),key:String(key).trim()};
    }

    async function getSupabaseConfig(){
      try{
        const internalKey=await ensureInternalKeyLoaded();
        const response=await fetch('/api/getConfig',{
          headers:{'x-internal-key':internalKey || ''},
          cache:'no-store'
        });

        if(response.ok){
          const config=normalizeSupabaseConfig(await response.json());
          if(config){
            localStorage.setItem(CFG_CACHE_KEY,JSON.stringify(config));
            return config;
          }
        }
      }catch(error){
        console.warn('Không lấy được cấu hình API:',error);
      }

      try{
        const raw=localStorage.getItem(CFG_CACHE_KEY);
        const cached=raw ? normalizeSupabaseConfig(JSON.parse(raw)) : null;
        if(cached) return cached;
      }catch(error){}

      const configs=[
        window.COD_CONFIG,
        window.codConfig,
        window.APP_CONFIG,
        window.CONFIG
      ];

      for(const cfg of configs){
        const config=normalizeSupabaseConfig(cfg);
        if(config) return config;
      }

      if(typeof window.getConfig==='function'){
        const config=normalizeSupabaseConfig(await window.getConfig());
        if(config) return config;
      }

      throw new Error('Không lấy được cấu hình Supabase. Kiểm tra /api/getConfig và internal_key.js.');
    }

    async function initSupabase(){
      const config=await getSupabaseConfig();
      supabaseClient=window.supabase.createClient(config.url,config.key);
    }

    function switchTab(tab){
      const users=tab==='users';
      $('tabUsers').classList.toggle('active',users);
      $('tabRoles').classList.toggle('active',!users);
      $('usersPage').classList.toggle('active',users);
      $('rolesPage').classList.toggle('active',!users);

      if(users){
        loadUsers();
      }else{
        loadRolesPage();
      }
    }

    function getFilters(){
      return {
        keyword:$('searchInput').value.trim(),
        role:$('roleFilter').value.trim(),
        status:$('statusFilter').value
      };
    }

    function applyUserFilters(query){
      const {keyword,role,status}=getFilters();

      if(keyword){
        const clean=keyword.replace(/[%(),]/g,' ').trim();
        query=query.or(
          `ten_nv.ilike.%${clean}%,dien_thoai.ilike.%${clean}%,chuc_danh.ilike.%${clean}%`
        );
      }

      if(role) query=query.eq('vai_tro_id',role);
      if(status==='true') query=query.eq('hoat_dong',true);
      if(status==='false') query=query.eq('hoat_dong',false);

      return query;
    }

    async function loadRoleOptions(){
      const {data,error}=await supabaseClient
        .from(ROLE_TABLE)
        .select('id,ten_vai_tro,mo_ta,la_he_thong,trang_thai,created_at')
        .order('ten_vai_tro',{ascending:true});

      if(error){
        console.error('loadRoleOptions:',error);
        throw error;
      }

      allRoles=data || [];
      const activeRoles=allRoles.filter(role=>role.trang_thai!==false);

      $('roleFilter').innerHTML=
        '<option value="">Tất cả vai trò</option>'+
        activeRoles.map(role=>
          `<option value="${escapeHtml(role.id)}">${escapeHtml(role.ten_vai_tro)}</option>`
        ).join('');

      $('formMaVaiTro').innerHTML=
        '<option value="">Chưa gán vai trò</option>'+
        activeRoles.map(role=>
          `<option value="${escapeHtml(role.id)}">${escapeHtml(role.ten_vai_tro)}</option>`
        ).join('');
    }

    async function loadUsers(){
      if(!supabaseClient) return;
      clearTimeout(searchTimer);
      searchTimer=null;
      const version=++userLoadVersion;
      invalidateSessionSnapshot();
      userLoadController?.abort();
      const controller=new AbortController();
      userLoadController=controller;
      const isCurrent=()=>version===userLoadVersion&&!controller.signal.aborted;

      selectedIds.clear();
      currentUsers=[];
      updateSelectionUI();
      $('usersBody').innerHTML='<tr><td colspan="8" class="loading">Đang tải dữ liệu...</td></tr>';
      $('usersBody').setAttribute('aria-busy','true');

      const from=(currentPage-1)*PAGE_SIZE;
      const to=from+PAGE_SIZE-1;

      try{
        let query=supabaseClient
          .from(USER_TABLE)
          .select(
            'id,id_nv,ten_nv,dien_thoai,hoat_dong,vai_tro_id,chuc_danh',
            {count:'exact'}
          );
        query=applyUserFilters(query);
        const {data,error,count}=await query
          .order('ten_nv',{ascending:true})
          .order('id',{ascending:true})
          .range(from,to)
          .abortSignal(controller.signal);
        if(!isCurrent())return;

        // After deleting a row on the last page, return to the last available page.
        if(Number.isInteger(count)){
          totalRows=count;
          const totalPages=Math.max(1,Math.ceil(totalRows/PAGE_SIZE));
          if(currentPage>totalPages){
            currentPage=totalPages;
            return loadUsers();
          }
        }
        if(error)throw error;
        currentUsers=data || [];
        totalRows=Number.isInteger(count)?count:currentUsers.length;
        renderUsers();
        void refreshSessionCounts();
        updateSelectionUI();
        updatePagination();
      }catch(error){
        if(!isCurrent())return;
        currentUsers=[];
        totalRows=0;
        currentPage=1;
        $('usersBody').innerHTML=
          `<tr><td colspan="8" class="empty">Không tải được dữ liệu: ${escapeHtml(error.message || error)}</td></tr>`;
        updateSelectionUI();
        updatePagination();
      }finally{
        if(isCurrent())$('usersBody').removeAttribute('aria-busy');
      }
    }

    function roleDisplayName(roleId){
      const role=allRoles.find(
        item=>String(item.id || '')===String(roleId || '')
      );
      return role?.ten_vai_tro || '—';
    }

    function directoryInitials(value){
      const parts=String(value||'').trim().split(/\s+/).filter(Boolean);
      return [parts[0],parts.length>1?parts.at(-1):''].map(s=>Array.from(s||'')[0]||'').join('').toLocaleUpperCase('vi-VN')||'?';
    }

    function renderUsers(){
      if(!currentUsers.length){
        $('usersBody').innerHTML='<tr><td colspan="8" class="empty">Không có tài khoản phù hợp.</td></tr>';
        return;
      }

      $('usersBody').innerHTML=currentUsers.map(row=>{
        const active=row.hoat_dong!==false;

        return `
          <tr>
            <td>
              <input class="check row-check" aria-label="Chọn ${escapeHtml(row.ten_nv || row.id)}" type="checkbox" data-id="${escapeHtml(row.id)}" />
            </td>
            <td><div class="person"><span aria-hidden="true" class="avatar tone-${Math.abs(Number(row.id)||0)%5}">${escapeHtml(directoryInitials(row.ten_nv))}</span><strong>${escapeHtml(row.ten_nv || '—')}</strong></div></td>
            <td>${escapeHtml(row.id_nv ?? row.id ?? '—')}</td>
            <td>${escapeHtml(formatPhone(row.dien_thoai))}</td>
            <td class="${row.vai_tro_id ? '' : 'role-empty'}">
              ${escapeHtml(roleDisplayName(row.vai_tro_id))}
            </td>
            <td class="${row.chuc_danh ? '' : 'role-empty'}">
              ${escapeHtml(row.chuc_danh || '—')}
            </td>
            <td>
              <span class="status ${active ? 'on' : 'off'}">
                ${active ? 'Đang hoạt động' : 'Ngừng hoạt động'}
              </span>
            </td>
            <td>
              <div class="action-group">
                <a href="#sessionsModal" class="session-user-link manage-user-sessions" data-id="${escapeHtml(row.id)}" title="Quản lý đăng nhập của ${escapeHtml(row.ten_nv || 'nhân viên')}">Quản lý đăng nhập <span class="session-count">(${canManageSessions?'…':'—'})</span></a>
                <button class="action-btn edit-user" data-id="${escapeHtml(row.id)}" title="Sửa"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 4 4M4 20l5-1L21 7a3 3 0 0 0-4-4L5 15z"/></svg></button>
                <button class="action-btn delete delete-user" data-id="${escapeHtml(row.id)}" title="Xóa"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg></button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      document.querySelectorAll('.row-check').forEach(el=>{
        el.addEventListener('change',handleRowCheck);
      });
      document.querySelectorAll('.manage-user-sessions').forEach(el=>{
        el.addEventListener('click',event=>{
          event.preventDefault();
          const employee=currentUsers.find(row=>String(row.id)===el.dataset.id);
          if(employee)openEmployeeSessions(employee);
        });
      });
      document.querySelectorAll('.edit-user').forEach(el=>{
        el.addEventListener('click',()=>openEditUser(el.dataset.id));
      });
      document.querySelectorAll('.delete-user').forEach(el=>{
        el.addEventListener('click',()=>deleteUser(el.dataset.id));
      });
    }

    // Counts and first pages for the ten visible employees share one request.
    // The snapshot only lives in this page's JS memory and is never persisted.
    function invalidateSessionSnapshot(){
      ++sessionCountSequence;
      sessionSnapshot=null;
      sessionSnapshotPending=null;
    }
    function freshSessionSnapshot(){
      return sessionSnapshot?.version===userLoadVersion &&
        Date.now()-sessionSnapshot.loadedAt<SESSION_SNAPSHOT_TTL;
    }
    function refreshSessionCounts(){
      if(!canManageSessions||!currentUsers.length)return Promise.resolve(null);
      const version=userLoadVersion;
      if(sessionSnapshotPending?.version===version)return sessionSnapshotPending.promise;
      const seq=++sessionCountSequence;
      const ids=currentUsers.map(row=>row.id);
      const isCurrent=()=>seq===sessionCountSequence&&version===userLoadVersion;
      const update=(counts,error=false)=>{
        if(!isCurrent())return;
        document.querySelectorAll('.manage-user-sessions').forEach(link=>{
          const label=link.querySelector('.session-count');
          if(!label)return;
          const count=counts?.[link.dataset.id];
          const known=!error&&Number.isInteger(count)&&count>=0;
          label.textContent=known?'('+count+')':'(—)';
          label.title=known?count+' phiên đăng nhập còn hiệu lực':'Chưa tải được số phiên đăng nhập';
        });
      };
      const promise=(async()=>{
        try{
          const result=await window.sessionApi('counts',{nhan_vien_ids:ids,include_sessions:true});
          if(!isCurrent())return null;
          update(result.counts);
          sessionSnapshot=result.active_pages?{version,loadedAt:Date.now(),pages:result.active_pages}:null;
          return sessionSnapshot;
        }catch(error){
          if(!isCurrent())return null;
          sessionSnapshot=null;update(null,true);
          return {error};
        }finally{
          if(isCurrent())sessionSnapshotPending=null;
        }
      })();
      sessionSnapshotPending={version,promise};
      return promise;
    }
    async function prefetchedSessionPage(targetId){
      if(!canManageSessions||!currentUsers.some(row=>String(row.id)===String(targetId)))return null;
      const snapshot=freshSessionSnapshot()?sessionSnapshot:await refreshSessionCounts();
      if(snapshot?.error){
        if([401,403].includes(snapshot.error.status))throw snapshot.error;
        return null;
      }
      if(!snapshot||snapshot.version!==userLoadVersion||Date.now()-snapshot.loadedAt>=SESSION_SNAPSHOT_TTL)return null;
      const page=snapshot.pages?.[String(targetId)];
      if(!page||!Array.isArray(page.rows))return null;
      const rows=page.rows.filter(item=>!item.dang_xuat_luc&&new Date(item.het_han_luc)>new Date());
      return {...page,rows,has_active:rows.length>0||page.more};
    }

    function updatePagination(){
      const totalPages=Math.max(1,Math.ceil(totalRows/PAGE_SIZE));
      const start=totalRows ? (currentPage-1)*PAGE_SIZE+1 : 0;
      const end=Math.min(currentPage*PAGE_SIZE,totalRows);

      $('usersTotal').textContent=totalRows;
      $('usersTotal').hidden=false;
      $('pageNumber').textContent=currentPage;
      $('countText').textContent=totalRows
        ? `${start} - ${end} trong ${totalRows} người dùng`
        : '0 người dùng';

      $('btnFirst').disabled=currentPage<=1;
      $('btnPrev').disabled=currentPage<=1;
      $('btnNext').disabled=currentPage>=totalPages;
      $('btnLast').disabled=currentPage>=totalPages;
    }

    function handleRowCheck(event){
      const id=event.target.dataset.id;
      event.target.checked ? selectedIds.add(id) : selectedIds.delete(id);
      updateSelectionUI();
    }

    function updateSelectionUI(){
      const ids=currentUsers.map(row=>String(row.id));
      const checked=ids.filter(id=>selectedIds.has(id));

      $('checkAll').checked=ids.length>0 && checked.length===ids.length;
      $('checkAll').indeterminate=checked.length>0 && checked.length<ids.length;
      $('btnDeleteSelected').hidden=selectedIds.size===0;
      $('btnDeleteSelected').textContent=selectedIds.size
        ? `Xóa đã chọn (${selectedIds.size})`
        : 'Xóa đã chọn';
    }

    function openCreateUser(){
      $('userModalTitle').textContent='Tạo tài khoản';
      $('userForm').reset();
      $('formUserId').value='';
      $('formHoatDong').checked=true;
      openModal('userModal');
      $('formTenNv').focus();
    }

    function openEditUser(id){
      const row=currentUsers.find(item=>String(item.id)===String(id));
      if(!row) return showToast('Không tìm thấy nhân viên cần sửa.','err');

      $('userModalTitle').textContent='Chỉnh sửa tài khoản';
      $('formUserId').value=row.id ?? '';
      $('formTenNv').value=row.ten_nv ?? '';
      $('formIdNv').value=row.id_nv ?? '';
      $('formDienThoai').value=row.dien_thoai ?? '';
      $('formMaVaiTro').value=row.vai_tro_id || '';
      $('formChucDanh').value=row.chuc_danh ?? '';
      $('formMatKhau').value='';
      $('formHoatDong').checked=row.hoat_dong!==false;
      openModal('userModal');
    }

    async function saveUser(event){
      event.preventDefault();

      const id=$('formUserId').value.trim();
      const tenNv=$('formTenNv').value.trim();

      if(!tenNv){
        showToast('Vui lòng nhập tên hiển thị.','err');
        return;
      }

      const payload={
        ten_nv:tenNv,
        id_nv:$('formIdNv').value ? Number($('formIdNv').value) : null,
        dien_thoai:$('formDienThoai').value.trim() || null,
        vai_tro_id:$('formMaVaiTro').value || null,
        chuc_danh:$('formChucDanh').value.trim() || null,
        hoat_dong:$('formHoatDong').checked
      };

      const password=$('formMatKhau').value;
      if(password) payload.mat_khau=password;

      $('btnSaveUser').disabled=true;
      $('btnSaveUser').textContent='Đang lưu...';

      try{
        const result=id
          ? await supabaseClient.from(USER_TABLE).update(payload).eq('id',id).select().single()
          : await supabaseClient.from(USER_TABLE).insert(payload).select().single();

        if(result.error) throw result.error;

        closeModal('userModal');
        showToast(id ? 'Đã cập nhật tài khoản.' : 'Đã tạo tài khoản.');
        await Promise.all([loadUsers(),loadRolesPage()]);
      }catch(error){
        showToast(`Không lưu được: ${error.message}`,'err');
      }finally{
        $('btnSaveUser').disabled=false;
        $('btnSaveUser').textContent='Lưu tài khoản';
      }
    }

    async function deleteUser(id){
      const row=currentUsers.find(item=>String(item.id)===String(id));
      if(!confirm(`Bạn có chắc muốn xóa tài khoản "${row?.ten_nv || id}"?`)) return;

      const {error}=await supabaseClient.from(USER_TABLE).delete().eq('id',id);
      if(error) return showToast(`Không xóa được: ${error.message}`,'err');

      showToast('Đã xóa tài khoản.');
      await Promise.all([loadUsers(),loadRolesPage()]);
    }

    async function deleteSelected(){
      const ids=[...selectedIds];
      if(!ids.length) return;
      if(!confirm(`Bạn có chắc muốn xóa ${ids.length} tài khoản đã chọn?`)) return;

      const {error}=await supabaseClient.from(USER_TABLE).delete().in('id',ids);
      if(error) return showToast(`Không xóa được: ${error.message}`,'err');

      selectedIds.clear();
      showToast(`Đã xóa ${ids.length} tài khoản.`);
      await Promise.all([loadUsers(),loadRolesPage()]);
    }

    async function loadRolesPage(){
      if(!supabaseClient) return;

      $('rolesBody').innerHTML=
        '<tr><td colspan="4" class="loading">Đang tải dữ liệu vai trò...</td></tr>';

      console.log('Tải bảng vai trò:',ROLE_TABLE,'phiên bản:',APP_VERSION);

      const rolesResult=await supabaseClient
        .from(ROLE_TABLE)
        .select('id,ten_vai_tro,mo_ta,la_he_thong,trang_thai,created_at')
        .order('ten_vai_tro',{ascending:true});

      if(rolesResult.error){
        console.error('Lỗi tải kv_vai_tro:',rolesResult.error);
        $('rolesBody').innerHTML=
          `<tr><td colspan="4" class="empty">
            Không tải được vai trò: ${escapeHtml(rolesResult.error.message)}
          </td></tr>`;
        $('roleCountText').textContent='0 vai trò';
        return;
      }

      const usersResult=await supabaseClient
        .from(USER_TABLE)
        .select('id,ten_nv,vai_tro_id,hoat_dong')
        .order('ten_nv',{ascending:true});

      if(usersResult.error){
        console.error('Lỗi tải kv_nhan_vien:',usersResult.error);
        $('rolesBody').innerHTML=
          `<tr><td colspan="4" class="empty">
            Đã tải được vai trò nhưng không tải được tài khoản:
            ${escapeHtml(usersResult.error.message)}
          </td></tr>`;
        $('roleCountText').textContent='0 vai trò';
        return;
      }

      allRoles=rolesResult.data || [];
      roleUsersMap=new Map();

      for(const user of (usersResult.data || [])){
        const roleId=String(user.vai_tro_id || '').trim();
        if(!roleId) continue;

        if(!roleUsersMap.has(roleId)){
          roleUsersMap.set(roleId,[]);
        }

        roleUsersMap.get(roleId).push(user);
      }

      console.log('Vai trò lấy được:',allRoles);

      renderRoles();
      $('roleCountText').textContent=`${allRoles.length} vai trò`;

      const activeRoles=allRoles.filter(role=>role.trang_thai!==false);

      $('roleFilter').innerHTML=
        '<option value="">Tất cả vai trò</option>'+
        activeRoles.map(role=>
          `<option value="${escapeHtml(role.id)}">${escapeHtml(role.ten_vai_tro)}</option>`
        ).join('');

      $('formMaVaiTro').innerHTML=
        '<option value="">Chưa gán vai trò</option>'+
        activeRoles.map(role=>
          `<option value="${escapeHtml(role.id)}">${escapeHtml(role.ten_vai_tro)}</option>`
        ).join('');
    }

    function renderRoles(){
      $('rolesTotal').textContent=allRoles.length;
      $('rolesTotal').hidden=false;
      if(!allRoles.length){
        $('rolesBody').innerHTML='<tr><td colspan="4" class="empty">Chưa có vai trò.</td></tr>';
        return;
      }

      $('rolesBody').innerHTML=allRoles.map(role=>{
        const users=roleUsersMap.get(String(role.id || '')) || [];
        let accountHtml='Chưa có';

        if(users.length===1){
          accountHtml=escapeHtml(users[0].ten_nv || 'Không tên');
        }else if(users.length>1){
          accountHtml=`
            ${users.length} tài khoản.
            <button class="account-link view-role-users" data-role-id="${escapeHtml(role.id)}">Xem</button>
          `;
        }

        return `
          <tr>
            <td>
              <div class="role-name">${escapeHtml(role.ten_vai_tro || '—')}</div>
            </td>
            <td>${escapeHtml(role.mo_ta || '')}</td>
            <td>${accountHtml}</td>
            <td>
              <div class="action-group">
                <button class="action-btn edit-role" data-id="${escapeHtml(role.id)}" title="Sửa"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 4 4M4 20l5-1L21 7a3 3 0 0 0-4-4L5 15z"/></svg></button>
                <button class="action-btn copy-role" data-id="${escapeHtml(role.id)}" title="Sao chép">⧉</button>
                <button class="action-btn delete delete-role" data-id="${escapeHtml(role.id)}" title="Xóa"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg></button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      document.querySelectorAll('.edit-role').forEach(el=>{
        el.addEventListener('click',()=>openEditRole(el.dataset.id));
      });
      document.querySelectorAll('.copy-role').forEach(el=>{
        el.addEventListener('click',()=>copyRole(el.dataset.id));
      });
      document.querySelectorAll('.delete-role').forEach(el=>{
        el.addEventListener('click',()=>deleteRole(el.dataset.id));
      });
      document.querySelectorAll('.view-role-users').forEach(el=>{
        el.addEventListener('click',()=>showRoleUsers(el.dataset.roleId));
      });
    }

    function openCreateRole(){
      $('roleModalTitle').textContent='Tạo vai trò';
      $('roleForm').reset();
      $('formRoleId').value='';
      $('formRoleStatus').checked=true;
      $('formRoleSystem').checked=false;
      openModal('roleModal');
      $('formRoleName').focus();
    }

    function openEditRole(id){
      if(!id){
        showToast('Không tìm thấy ID vai trò.','err');
        return;
      }

      window.location.assign(
        `./phan_quyen_vai_tro.html?vai_tro_id=${encodeURIComponent(id)}`
      );
    }

    function copyRole(id){
      const role=allRoles.find(item=>String(item.id)===String(id));
      if(!role) return;

      $('roleModalTitle').textContent='Sao chép vai trò';
      $('roleForm').reset();
      $('formRoleId').value='';
      $('formRoleName').value=`${role.ten_vai_tro || 'Vai trò'} - bản sao`;
      $('formRoleDescription').value=role.mo_ta ?? '';
      $('formRoleSystem').checked=false;
      $('formRoleStatus').checked=role.trang_thai!==false;
      openModal('roleModal');
    }

    async function saveRole(event){
      event.preventDefault();

      const id=$('formRoleId').value.trim();
      const name=$('formRoleName').value.trim();

      if(!name){
        showToast('Vui lòng nhập tên vai trò.','err');
        return;
      }

      const payload={
        ten_vai_tro:name,
        mo_ta:$('formRoleDescription').value.trim() || null,
        la_he_thong:$('formRoleSystem').checked,
        trang_thai:$('formRoleStatus').checked
      };

      $('btnSaveRole').disabled=true;
      $('btnSaveRole').textContent='Đang lưu...';

      try{
        const result=id
          ? await supabaseClient.from(ROLE_TABLE).update(payload).eq('id',id).select().single()
          : await supabaseClient.from(ROLE_TABLE).insert(payload).select().single();

        if(result.error) throw result.error;

        closeModal('roleModal');
        showToast(id ? 'Đã cập nhật vai trò.' : 'Đã tạo vai trò.');
        await loadRolesPage();
      }catch(error){
        showToast(`Không lưu được vai trò: ${error.message}`,'err');
      }finally{
        $('btnSaveRole').disabled=false;
        $('btnSaveRole').textContent='Lưu vai trò';
      }
    }

    async function deleteRole(id){
      const role=allRoles.find(item=>String(item.id)===String(id));
      if(!role) return;

      const users=roleUsersMap.get(String(role.id || '')) || [];
      if(users.length){
        showToast(`Không thể xóa vì vai trò đang có ${users.length} tài khoản.`,'err');
        return;
      }

      if(role.la_he_thong===true){
        showToast('Không thể xóa vai trò hệ thống.','err');
        return;
      }

      if(!confirm(`Bạn có chắc muốn xóa vai trò "${role.ten_vai_tro}"?`)) return;

      const {error}=await supabaseClient.from(ROLE_TABLE).delete().eq('id',id);
      if(error) return showToast(`Không xóa được vai trò: ${error.message}`,'err');

      showToast('Đã xóa vai trò.');
      await loadRolesPage();
    }

    function showRoleUsers(roleId){
      const role=allRoles.find(item=>String(item.id || '')===String(roleId));
      const users=roleUsersMap.get(String(roleId)) || [];

      $('accountsModalTitle').textContent=
        `Tài khoản thuộc vai trò: ${role?.ten_vai_tro || 'Không xác định'}`;

      $('accountsList').innerHTML=users.length
        ? users.map(user=>`
            <li>
              <span>${escapeHtml(user.ten_nv || 'Không tên')}</span>
              <span class="status ${user.hoat_dong!==false ? 'on' : 'off'}">
                ${user.hoat_dong!==false ? 'Đang hoạt động' : 'Ngừng hoạt động'}
              </span>
            </li>
          `).join('')
        : '<li>Chưa có tài khoản.</li>';

      openModal('accountsModal');
    }

    function debounce(fn,delay=350){
      let timer;
      return (...args)=>{
        clearTimeout(timer);
        timer=setTimeout(()=>fn(...args),delay);
      };
    }

    document.querySelectorAll('[data-close]').forEach(button=>{
      button.addEventListener('click',()=>closeModal(button.dataset.close));
    });

    document.querySelectorAll('.modal-backdrop').forEach(backdrop=>{
      backdrop.addEventListener('click',event=>{
        if(event.target===backdrop) closeModal(backdrop.id);
      });
    });

    $('tabUsers').addEventListener('click',()=>switchTab('users'));
    $('tabRoles').addEventListener('click',()=>switchTab('roles'));

    $('btnCreateUser').addEventListener('click',openCreateUser);
    $('btnReloadUsers').addEventListener('click',loadUsers);
    $('btnDeleteSelected').addEventListener('click',deleteSelected);
    $('userForm').addEventListener('submit',saveUser);

    function openRolePermissionPage(){
      window.location.assign('./phan_quyen_vai_tro.html');
    }
    $('btnReloadRoles').addEventListener('click',loadRolesPage);
    $('roleForm').addEventListener('submit',saveRole);

    $('checkAll').addEventListener('change',event=>{
      currentUsers.forEach(row=>{
        const id=String(row.id);
        event.target.checked ? selectedIds.add(id) : selectedIds.delete(id);
      });
      document.querySelectorAll('.row-check').forEach(el=>el.checked=event.target.checked);
      updateSelectionUI();
    });

    function reloadFromFilter(){
      clearTimeout(searchTimer);
      searchTimer=null;
      currentPage=1;
      loadUsers();
    }

    $('searchInput').addEventListener('input',()=>{
      clearTimeout(searchTimer);
      ++userLoadVersion;
      userLoadController?.abort();
      searchTimer=setTimeout(reloadFromFilter,300);
    });
    $('roleFilter').addEventListener('change',reloadFromFilter);
    $('statusFilter').addEventListener('change',reloadFromFilter);

    $('btnClearFilter').addEventListener('click',()=>{
      $('searchInput').value='';
      $('roleFilter').value='';
      $('statusFilter').value='true';
      currentPage=1;
      loadUsers();
    });

    $('btnFirst').addEventListener('click',()=>{currentPage=1;loadUsers()});
    $('btnPrev').addEventListener('click',()=>{
      if(currentPage>1){currentPage--;loadUsers()}
    });
    $('btnNext').addEventListener('click',()=>{
      const totalPages=Math.max(1,Math.ceil(totalRows/PAGE_SIZE));
      if(currentPage<totalPages){currentPage++;loadUsers()}
    });
    $('btnLast').addEventListener('click',()=>{
      currentPage=Math.max(1,Math.ceil(totalRows/PAGE_SIZE));
      loadUsers();
    });

    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'){
        document.querySelectorAll('.modal-backdrop.show').forEach(el=>closeModal(el.id));
      }
    });


// Phiên đăng nhập: mỗi lần mở chỉ tải nhân viên đã chọn.
let sessionOffset=0,sessionSequence=0,sessionTarget=null,sessionBusy=false;
const sessionFormatter=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'medium'});
const sessionDate=value=>{const d=value?new Date(value):null;return d&&Number.isFinite(d.getTime())?sessionFormatter.format(d):'—';};
const sessionOpen=()=> $('sessionsModal').classList.contains('show');
function setSessionTarget(target){
  sessionTarget=target?{id:target.id,ten_nv:target.ten_nv||'Nhân viên',ma_nv:target.ma_nv,id_nv:target.id_nv}:null;
  const selected=!!sessionTarget;
  $('sessionsTitle').textContent=selected?'Quản lý đăng nhập – '+sessionTarget.ten_nv:'Tất cả phiên đăng nhập';
  const employee=$('sessionEmployee');
  employee.hidden=!selected;
  employee.textContent=selected?'Mã nhân viên: '+(sessionTarget.id_nv||sessionTarget.ma_nv||sessionTarget.id):'';
  $('sessionsModal').classList.toggle('session-selected',selected);
  $('btnRevokeAll').hidden=!selected;
  $('btnRevokeAll').disabled=true;
}
function openEmployeeSessions(target){
  if(!target)return;
  sessionOffset=0;
  setSessionTarget(target);
  $('sessionFilter').value='active';
  openModal('sessionsModal');
  void loadSessions({preferSnapshot:true});
}
function emptySessionRow(message){
  const tr=document.createElement('tr'),td=document.createElement('td');
  td.colSpan=sessionTarget?6:7;td.className='empty';td.textContent=message;tr.append(td);$('sessionsBody').append(tr);
}
async function endOneSession(item,employee,open,button,currentId){
  if(!open||sessionBusy)return;
  const label=employee.ten_nv||sessionTarget?.ten_nv||'nhân viên';
  const device=[item.trinh_duyet,item.he_dieu_hanh].filter(Boolean).join(' / ')||'thiết bị này';
  const isCurrent=item.id===currentId;
  if(!confirm('Đăng xuất '+device+' của '+label+'?'+(isCurrent?' Đây là phiên hiện tại; bạn sẽ về màn hình đăng nhập.':'')))return;
  sessionBusy=true;invalidateSessionSnapshot();button.disabled=true;$('btnRevokeAll').disabled=true;
  document.querySelectorAll('#sessionsBody .session-revoke').forEach(btn=>btn.disabled=true);
  const targetId=sessionTarget?.id;
  try{
    const result=await window.sessionApi('revoke',{id:item.id,...(targetId!=null?{nhan_vien_id:targetId}:{})});
    if(result.self){await window.logoutCheck('Phiên hiện tại đã được thu hồi');return;}
    showToast(result.changed?'Đã đăng xuất thiết bị':'Phiên đã kết thúc','ok');
  }catch(e){showToast(e.message,'err');button.disabled=false;}
  finally{sessionBusy=false;invalidateSessionSnapshot();void refreshSessionCounts();if(sessionOpen()){if(String(sessionTarget?.id??'')===String(targetId??''))sessionOffset=0;await loadSessions({preferSnapshot:true});}}
}
async function loadSessions({preferSnapshot=false}={}){
  const seq=++sessionSequence,targetId=sessionTarget?.id,all=$('sessionFilter').value==='all';
  $('sessionsBody').replaceChildren();emptySessionRow('Đang tải phiên đăng nhập…');
  $('sessionsNote').textContent='';
  $('sessionPrev').disabled=true;$('sessionNext').disabled=true;$('btnRevokeAll').disabled=true;
  $('sessionPage').textContent='Trang '+(sessionOffset/100+1);
  $('btnSessionReload').disabled=true;
  try{
    const offset=sessionOffset;
    let data=preferSnapshot&&!all&&offset===0&&targetId!=null?await prefetchedSessionPage(targetId):null;
    if(seq!==sessionSequence||!sessionOpen())return;
    if(!data)data=await window.sessionApi('list',{all,offset,...(targetId!=null?{nhan_vien_id:targetId}:{})});
    if(seq!==sessionSequence||!sessionOpen())return;
    if(data.target&&targetId!=null)setSessionTarget(data.target);
    const fragment=document.createDocumentFragment();
    for(const item of data.rows){
      const tr=document.createElement('tr'),nv=item.kv_nhan_vien||data.target||{};
      const open=!item.dang_xuat_luc&&new Date(item.het_han_luc)>new Date()&&nv.hoat_dong===true&&Number(item.session_version)===Number(nv.session_version);
      const status=open?(Date.now()-new Date(item.hoat_dong_cuoi_luc).getTime()<180000?'Đang hoạt động':'Còn hiệu lực'):(item.dang_xuat_luc?'Đã đăng xuất':new Date(item.het_han_luc)<=new Date()?'Hết hạn':'Đã kết thúc');
      const person=document.createElement('td');person.className='session-person';person.textContent=nv.ten_nv||'—';tr.append(person);
      const device=document.createElement('td');device.className='session-device';device.textContent=[item.trinh_duyet,item.he_dieu_hanh].filter(Boolean).join(' / ')||item.ten_thiet_bi||'—';
      if(item.id===data.current_id){const badge=document.createElement('span');badge.className='session-current';badge.textContent='Thiết bị này';device.append(document.createElement('br'),badge);}
      tr.append(device);
      const location=document.createElement('td');location.className='session-location';location.textContent=[item.dia_chi_ip,item.vi_tri_ip].filter(Boolean).join(' · ')||'—';
      if(item.lat!=null&&item.lng!=null){const link=document.createElement('a');link.textContent='GPS ±'+Math.round(item.do_chinh_xac_m||0)+' m';link.href='https://www.google.com/maps?q='+encodeURIComponent(item.lat+','+item.lng);link.target='_blank';link.rel='noopener noreferrer';location.append(document.createElement('br'),link);}
      tr.append(location);
      for(const value of [sessionDate(item.dang_nhap_luc),sessionDate(item.hoat_dong_cuoi_luc)]){const td=document.createElement('td');td.textContent=value;tr.append(td);}
      const stat=document.createElement('td');stat.className=open?'session-active':'session-ended';stat.textContent=status;tr.append(stat);
      const td=document.createElement('td');
      if(open){
        const btn=document.createElement('button');btn.type='button';btn.className='btn btn-danger session-revoke';btn.textContent='Đăng xuất';
        btn.onclick=()=>endOneSession(item,nv,open,btn,data.current_id);
        btn.disabled=sessionBusy;td.append(btn);
      }else td.textContent=item.ly_do_dang_xuat||'—';
      tr.append(td);fragment.append(tr);
    }
    $('sessionsBody').replaceChildren(fragment);
    if(!data.rows.length)emptySessionRow(all?'Chưa có lịch sử đăng nhập':'Không có phiên đăng nhập còn hiệu lực');
    $('sessionsNote').textContent=data.rows.length?`${data.rows.length}${data.more?'+':''} phiên trên trang này`:'';
    // Keep the selected employee's number current without reloading every row.
    if(targetId!=null&&!all&&sessionOffset===0&&!data.more){
      const count=data.rows.length;
      for(const link of document.querySelectorAll('.manage-user-sessions')){
        if(link.dataset.id!==String(targetId))continue;
        const label=link.querySelector('.session-count');
        if(label){label.textContent='('+count+')';label.title=count+' phiên đăng nhập còn hiệu lực';}
      }
    }
    $('sessionPrev').disabled=sessionOffset===0;$('sessionNext').disabled=!data.more;
    $('btnRevokeAll').disabled=!sessionTarget||!data.has_active||sessionBusy;
  }catch(e){if(seq===sessionSequence&&sessionOpen()){$('sessionsBody').replaceChildren();emptySessionRow('Không tải được dữ liệu.');$('sessionsNote').textContent=e.message;}}
  finally{if(seq===sessionSequence)$('btnSessionReload').disabled=false;}
}
$('btnSessionReload').addEventListener('click',()=>{invalidateSessionSnapshot();void refreshSessionCounts();void loadSessions({preferSnapshot:true});});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden')invalidateSessionSnapshot();
  else if($('usersPage').classList.contains('active'))void refreshSessionCounts();
});
setInterval(()=>{
  if(document.visibilityState==='visible'&&$('usersPage').classList.contains('active')&&canManageSessions&&!sessionBusy&&currentUsers.length)void refreshSessionCounts();
},20000);
$('sessionFilter').addEventListener('change',()=>{sessionOffset=0;loadSessions();});
$('sessionPrev').addEventListener('click',()=>{sessionOffset=Math.max(0,sessionOffset-100);loadSessions();});
$('sessionNext').addEventListener('click',()=>{sessionOffset+=100;loadSessions();});
$('btnRevokeAll').addEventListener('click',async()=>{
  if(!sessionTarget||sessionBusy)return;
  const target={...sessionTarget};
  if(!confirm('Đăng xuất tất cả trình duyệt và thiết bị đang đăng nhập của '+target.ten_nv+'? Nhân viên này sẽ phải đăng nhập lại.'))return;
  sessionBusy=true;
  invalidateSessionSnapshot();
  $('btnRevokeAll').disabled=true;
  document.querySelectorAll('#sessionsBody .session-revoke').forEach(btn=>btn.disabled=true);
  try{
    const result=await window.sessionApi('revoke_all',{nhan_vien_id:target.id});
    if(result.self){await window.logoutCheck('Tất cả phiên hiện tại đã được thu hồi');return;}
    showToast('Đã đăng xuất tất cả thiết bị ('+result.changed+' phiên)','ok');
  }catch(e){showToast(e.message,'err');}
  finally{
    sessionBusy=false;
    invalidateSessionSnapshot();
    void refreshSessionCounts();
    if(sessionOpen()){if(String(sessionTarget?.id??'')===String(target.id))sessionOffset=0;await loadSessions({preferSnapshot:true});}
  }
});

    (async function start(){
      // Always start with active employees, even after a browser reload.
      $('statusFilter').value='true';
      let loginOk = false;

      try{
        /* =========================
           1. CHECK ĐĂNG NHẬP
              Chỉ đối chiếu:
              - ma_nv
              - mat_khau
        ========================= */
        if(typeof window.checkLogin !== 'function'){
          throw new Error('Không tìm thấy check_login.js');
        }

        const loginData = await window.checkLogin();

        if(!loginData){
          return;
        }

        loginOk = true;
        canManageSessions = loginData.can_manage_sessions === true;

        console.log(
          '[QLY_NHANVIEN] LOGIN OK:',
          loginData.ma_nv,
          loginData.ten_nv || ''
        );

        /* Chỉ hiện trang khi login hợp lệ */
        document.body.classList.add('ready');

        /* =========================
           2. KHỞI TẠO SUPABASE
              VÀ TẢI DỮ LIỆU
        ========================= */
        await initSupabase();
        await loadRoleOptions();
        await loadUsers();

      }catch(error){
        console.error('[QLY_NHANVIEN] ERROR:', error);

        if(loginOk){
          document.body.classList.add('ready');

          $('usersBody').innerHTML=
            `<tr><td colspan="8" class="empty">${escapeHtml(error.message)}</td></tr>`;

          showToast(error.message,'err');
        }else{
          if(typeof window.logoutCheck === 'function'){
            window.logoutCheck(error?.message || 'Không kiểm tra được đăng nhập');
          }else{
            location.replace('./login.html');
          }
        }
      }
    })();
