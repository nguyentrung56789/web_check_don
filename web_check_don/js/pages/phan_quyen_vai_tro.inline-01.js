
    const APP_VERSION='PHAN_QUYEN_V2_8_EDIT_LOAD_FROM_PERMISSION_TABLE';
    const ROLE_TABLE='kv_vai_tro';
    const FUNCTION_TABLE='kv_chucnang';
    const PERMISSION_TABLE='kv_vai_tro_quyen';
    const PERMISSION_VIEW='sql_phan_quyen_nhan_vien';
    const CFG_CACHE_KEY='cod_cfg_cache_v2';

    let supabaseClient=null;
    let roles=[];
    let functions=[];
    let currentPermissions=new Map();

    const $=id=>document.getElementById(id);

    function escapeHtml(value){
      return String(value??'')
        .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
        .replaceAll('"','&quot;').replaceAll("'",'&#039;');
    }

    function showToast(message,type='ok'){
      const el=$('toast');
      el.textContent=message;
      el.className=`toast show ${type}`;
      clearTimeout(showToast.timer);
      showToast.timer=setTimeout(()=>el.className='toast',3200);
    }

    async function ensureInternalKeyLoaded(){
      if(typeof window.getInternalKey==='function') return window.getInternalKey()||'';
      await new Promise(resolve=>{
        const script=document.createElement('script');
        script.src='./js/internal_key.js';script.onload=resolve;script.onerror=resolve;
        document.head.appendChild(script);
      });
      return typeof window.getInternalKey==='function' ? window.getInternalKey()||'' : '';
    }

    function normalizeSupabaseConfig(cfg){
      if(!cfg||typeof cfg!=='object') return null;
      const url=cfg.url||cfg.SUPABASE_URL||cfg.supabaseUrl||cfg.supabase_url||'';
      const key=cfg.anon||cfg.key||cfg.SUPABASE_ANON||cfg.SUPABASE_ANON_KEY||cfg.supabaseAnon||cfg.supabaseKey||cfg.supabase_anon_key||'';
      return url&&key ? {url:String(url).trim(),key:String(key).trim()} : null;
    }

    async function getSupabaseConfig(){
      try{
        const internalKey=await ensureInternalKeyLoaded();
        const response=await fetch('/api/getConfig',{headers:{'x-internal-key':internalKey||''},cache:'no-store'});
        if(response.ok){
          const config=normalizeSupabaseConfig(await response.json());
          if(config){localStorage.setItem(CFG_CACHE_KEY,JSON.stringify(config));return config;}
        }
      }catch(error){console.warn(error)}

      try{
        const raw=localStorage.getItem(CFG_CACHE_KEY);
        const config=raw?normalizeSupabaseConfig(JSON.parse(raw)):null;
        if(config) return config;
      }catch(error){}

      const candidates=[window.COD_CONFIG,window.codConfig,window.APP_CONFIG,window.CONFIG];
      for(const item of candidates){const config=normalizeSupabaseConfig(item);if(config)return config;}
      if(typeof window.getConfig==='function'){
        const config=normalizeSupabaseConfig(await window.getConfig());
        if(config)return config;
      }
      throw new Error('Không lấy được cấu hình Supabase.');
    }

    async function initSupabase(){
      const config=await getSupabaseConfig();
      supabaseClient=window.supabase.createClient(config.url,config.key);
      console.log('Đang chạy bản:',APP_VERSION);
    }

    function getRoleIdFromUrl(){
      const params=new URLSearchParams(location.search);
      return params.get('vai_tro_id')||params.get('role_id')||'';
    }

    function isCreateMode(){
      return !getRoleIdFromUrl();
    }

    async function loadRoles(){
      const {data,error}=await supabaseClient
        .from(ROLE_TABLE)
        .select('id,ten_vai_tro,mo_ta,trang_thai')
        .order('ten_vai_tro',{ascending:true});
      if(error) throw error;

      roles=(data||[]).filter(item=>item.trang_thai!==false);

      if(isCreateMode()){
        $('roleName').value='';
        $('roleDescription').value='';
        $('pageTitle').textContent='Tạo vai trò';
        return;
      }

      const roleId=getRoleIdFromUrl();
      const role=roles.find(item=>String(item.id)===String(roleId));

      if(!role){
        throw new Error('Không tìm thấy vai trò cần sửa.');
      }

      $('roleName').value=role.ten_vai_tro||'';
      $('roleDescription').value=role.mo_ta||'';
      $('pageTitle').textContent=`Sửa vai trò: ${role.ten_vai_tro}`;
    }

    async function loadFunctions(){
      const {data,error}=await supabaseClient
        .from(FUNCTION_TABLE)
        .select('id,ten_chucnang,duong_dan,nhom_chucnang,icon,thu_tu,trang_thai')
        .eq('trang_thai',true)
        .order('thu_tu',{ascending:true});
      if(error) throw error;
      functions=data||[];
    }

    function updateRoleInfo(){
      if(isCreateMode()){
        $('pageTitle').textContent='Tạo vai trò';
        return;
      }

      const role=roles.find(item=>String(item.id)===String(getRoleIdFromUrl()));
      $('roleName').value=role?.ten_vai_tro||'';
      $('roleDescription').value=role?.mo_ta||'';
      $('pageTitle').textContent=role ? `Sửa vai trò: ${role.ten_vai_tro}` : 'Sửa vai trò';
    }

    async function loadPermissions(){
      const roleId=getRoleIdFromUrl();
      currentPermissions=new Map();

      if(!roleId){
        renderPermissions();
        return;
      }

      /*
       * Khi sửa hoặc nhân đôi vai trò, phải đọc trực tiếp từ bảng quyền gốc.
       * Không dùng sql_phan_quyen_nhan_vien vì vai trò mới chưa gán nhân viên
       * sẽ không xuất hiện đầy đủ trong View đó.
       */
      const {data,error}=await supabaseClient
        .from(PERMISSION_TABLE)
        .select(`
          vai_tro_id,
          chucnang_id,
          duoc_xem,
          duoc_them,
          duoc_sua,
          duoc_xoa,
          loc_theo_nhan_vien
        `)
        .eq('vai_tro_id',roleId);

      if(error) throw error;

      for(const row of (data||[])){
        const functionId=String(row.chucnang_id||'').trim();
        if(!functionId) continue;

        currentPermissions.set(functionId,{
          duoc_xem:row.duoc_xem===true,
          duoc_them:row.duoc_them===true,
          duoc_sua:row.duoc_sua===true,
          duoc_xoa:row.duoc_xoa===true,
          loc_theo_nhan_vien:row.loc_theo_nhan_vien===true
        });
      }

      console.log('[SỬA VAI TRÒ] Quyền lấy từ kv_vai_tro_quyen:',data||[]);
      renderPermissions();
    }

    function slug(value){
      return String(value||'khac').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
        .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'khac';
    }

    function groupFunctions(){
      const map=new Map();
      for(const fn of functions){
        const group=(fn.nhom_chucnang||'Chức năng hệ thống').trim()||'Chức năng hệ thống';
        if(!map.has(group)) map.set(group,[]);
        map.get(group).push(fn);
      }
      return map;
    }

    function checkboxHtml(fn,key,label){
      const state=currentPermissions.get(String(fn.id));
      const checked=state?.[key]===true?'checked':'';
      return `<label class="perm-check">
        <input type="checkbox" data-function-id="${escapeHtml(fn.id)}" data-permission="${key}" ${checked} />
        <span>${escapeHtml(label)}</span>
      </label>`;
    }

    function isMainGroup(group){
      return String(group||'').trim().toLowerCase()==='main';
    }

    function renderMainGroup(group,items){
      const anchor=`group-${slug(group)}`;
      return `<section class="group-section" id="${anchor}">
        <div class="group-card">
          <button class="group-toggle main-group-toggle" type="button" aria-expanded="true">
            <span class="group-toggle-title">
              <label class="main-master-wrap" title="Bật hoặc tắt toàn bộ quyền xem trong Menu chính">
                <input type="checkbox" class="main-master" />
              </label>
              <span>Danh sách Menu chính <span class="group-meta">${items.length} chức năng</span></span>
            </span>
            <span class="group-toggle-action">
              <span class="group-toggle-text">Thu gọn</span>
              <span class="group-chevron">⌃</span>
            </span>
          </button>
          <div class="group-content">
            <div class="main-menu-list">
              ${items.map(fn=>{
                const state=currentPermissions.get(String(fn.id));
                const checked=state?.duoc_xem===true?'checked':'';
                return `<div class="main-menu-item">
                  <div>
                    <div class="main-menu-name">${escapeHtml(fn.icon||'')} ${escapeHtml(fn.ten_chucnang)}</div>
                    <div class="main-menu-path">${escapeHtml(fn.duong_dan||'Không có đường dẫn')}</div>
                  </div>
                  <label class="main-menu-toggle">
                    <input type="checkbox"
                      data-function-id="${escapeHtml(fn.id)}"
                      data-permission="duoc_xem"
                      ${checked} />
                    <span>Được xem</span>
                  </label>
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>
      </section>`;
    }

    function renderNormalGroup(group,items){
      const anchor=`group-${slug(group)}`;
      return `<section class="group-section" id="${anchor}">
        <div class="group-card collapsed">
          <button class="group-toggle" type="button">
            <span>${escapeHtml(group)} <span class="group-meta">${items.length} chức năng</span></span>
            <span class="group-chevron">⌄</span>
          </button>
          <div class="group-content">
            ${items.map(fn=>{
              const isKinhDoanh = String(fn.nhom_chucnang||'').trim().toLowerCase()==='kinh_doanh';
              const isLocNhanVien = String(fn.duong_dan||'').trim().toLowerCase()==='chamsockhachhang.html';

              if(isKinhDoanh){
                const state=currentPermissions.get(String(fn.id));
                const checked=state?.duoc_xem===true?'checked':'';
                return `
                  <article class="permission-row permission-row-single" data-function-row="${escapeHtml(fn.id)}">
                    <div class="row-head row-head-single">
                      <div>
                        <div class="row-name">${escapeHtml(fn.icon||'')} ${escapeHtml(fn.ten_chucnang)}</div>
                        <div class="row-path">${escapeHtml(fn.duong_dan||'Không có đường dẫn')}</div>
                      </div>
                      <label class="row-master-wrap single-view-wrap" title="Cho phép xem chức năng này">
                        <input type="checkbox"
                          data-function-id="${escapeHtml(fn.id)}"
                          data-permission="duoc_xem"
                          ${checked} />
                        <span>Xem</span>
                      </label>
                    </div>
                  </article>`;
              }

              return `
              <article class="permission-row collapsed" data-function-row="${escapeHtml(fn.id)}">
                <div class="row-head">
                  <div>
                    <div class="row-name">${escapeHtml(fn.icon||'')} ${escapeHtml(fn.ten_chucnang)}</div>
                    <div class="row-path">${escapeHtml(fn.duong_dan||'Không có đường dẫn')}</div>
                  </div>
                  <div class="row-head-actions">
                    <label class="row-master-wrap" title="Bật hoặc tắt toàn bộ quyền trong mục này">
                      <input type="checkbox" class="row-master" data-master-function-id="${escapeHtml(fn.id)}" />
                      <span>Tất cả</span>
                    </label>
                    <span class="chevron" role="button" aria-label="Mở hoặc thu gọn">⌄</span>
                  </div>
                </div>
                <div class="row-body">
                  ${
                    isLocNhanVien
                      ? `
                          <div><div class="perm-col-title">Xem</div>${checkboxHtml(fn,'duoc_xem','Cho phép xem')}</div>
                          <div><div class="perm-col-title">Lọc nhân viên</div>${checkboxHtml(fn,'loc_theo_nhan_vien','Cho phép lọc theo nhân viên')}</div>
                        `
                      : `
                          <div><div class="perm-col-title">Xem</div>${checkboxHtml(fn,'duoc_xem','Cho phép xem')}</div>
                          <div><div class="perm-col-title">Tạo</div>${checkboxHtml(fn,'duoc_them','Cho phép tạo')}</div>
                          <div><div class="perm-col-title">Chỉnh sửa</div>${checkboxHtml(fn,'duoc_sua','Cho phép sửa')}</div>
                          <div><div class="perm-col-title">Xóa</div>${checkboxHtml(fn,'duoc_xoa','Cho phép xóa')}</div>
                        `
                  }
                </div>
              </article>`;
            }).join('')}
          </div>
        </div>
      </section>`;
    }

    function syncRowMaster(functionId){
      const row=document.querySelector(`[data-function-row="${CSS.escape(String(functionId))}"]`);
      const master=row?.querySelector('.row-master');
      if(!row||!master) return;
      const children=[...row.querySelectorAll('[data-function-id][data-permission]')];
      const checkedCount=children.filter(input=>input.checked).length;
      master.checked=children.length>0 && checkedCount===children.length;
      master.indeterminate=checkedCount>0 && checkedCount<children.length;
    }

    function syncMainMaster(){
      const master=document.querySelector('.main-master');
      const card=master?.closest('.group-card');
      if(!master||!card) return;
      const children=[...card.querySelectorAll('.main-menu-item input[data-function-id][data-permission="duoc_xem"]')];
      const checkedCount=children.filter(input=>input.checked).length;
      master.checked=children.length>0 && checkedCount===children.length;
      master.indeterminate=checkedCount>0 && checkedCount<children.length;
    }

    function syncAllRowMasters(){
      document.querySelectorAll('.row-master').forEach(master=>{
        syncRowMaster(master.dataset.masterFunctionId);
      });
    }

    function renderPermissions(){
      const groups=groupFunctions();
      if(!functions.length){
        $('permissionsRoot').innerHTML='<div class="empty">Bảng kv_chucnang chưa có dữ liệu.</div>';
        $('sideNav').innerHTML='';return;
      }

      $('permissionsRoot').innerHTML=[...groups.entries()].map(([group,items])=>
        isMainGroup(group) ? renderMainGroup(group,items) : renderNormalGroup(group,items)
      ).join('');

      $('sideNav').innerHTML=[...groups.entries()].map(([group,items],index)=>{
        const title=isMainGroup(group)?'Menu chính':group;
        return `<div class="nav-group ${index===0?'':'collapsed'}">
          <button class="nav-group-toggle" type="button">
            <span>${escapeHtml(title)}</span><span class="nav-group-arrow">⌄</span>
          </button>
          <div class="nav-group-items">
            ${items.map((fn,i)=>`<a class="nav-child ${index===0&&i===0?'active':''}" href="#group-${slug(group)}" data-target-function="${escapeHtml(fn.id)}">${escapeHtml(fn.ten_chucnang)}</a>`).join('')}
          </div>
        </div>`;
      }).join('');

      document.querySelectorAll('.group-toggle').forEach(button=>{
        button.addEventListener('click',()=>{
          const card=button.closest('.group-card');
          card.classList.toggle('collapsed');
          button.setAttribute('aria-expanded',String(!card.classList.contains('collapsed')));
        });
      });
      const mainMaster=document.querySelector('.main-master');
      if(mainMaster){
        mainMaster.addEventListener('click',event=>event.stopPropagation());
        mainMaster.addEventListener('change',()=>{
          const card=mainMaster.closest('.group-card');
          card?.querySelectorAll('.main-menu-item input[data-function-id][data-permission="duoc_xem"]').forEach(input=>{
            input.checked=mainMaster.checked;
          });
          mainMaster.indeterminate=false;
        });
      }
      document.querySelectorAll('.main-menu-item input[data-function-id][data-permission="duoc_xem"]').forEach(input=>{
        input.addEventListener('change',syncMainMaster);
      });
      syncMainMaster();

      document.querySelectorAll('.row-head').forEach(head=>{
        head.addEventListener('click',event=>{
          const row=head.closest('.permission-row');
          if(row?.classList.contains('permission-row-single')) return;
          if(event.target.closest('.row-master-wrap')) return;
          row?.classList.toggle('collapsed');
        });
      });
      document.querySelectorAll('.row-master').forEach(master=>{
        master.addEventListener('click',event=>event.stopPropagation());
        master.addEventListener('change',()=>{
          const row=master.closest('.permission-row');
          row?.querySelectorAll('[data-function-id][data-permission]').forEach(input=>{
            input.checked=master.checked;
          });
          master.indeterminate=false;
        });
      });
      document.querySelectorAll('.permission-row [data-function-id][data-permission]').forEach(input=>{
        input.addEventListener('change',()=>syncRowMaster(input.dataset.functionId));
      });
      syncAllRowMasters();
      document.querySelectorAll('.nav-group-toggle').forEach(button=>{
        button.addEventListener('click',()=>button.closest('.nav-group').classList.toggle('collapsed'));
      });
      document.querySelectorAll('.nav-child').forEach(link=>{
        link.addEventListener('click',event=>{
          event.preventDefault();
          document.querySelectorAll('.nav-child').forEach(x=>x.classList.remove('active'));
          link.classList.add('active');
          const target=document.getElementById(link.getAttribute('href').slice(1));
          target?.querySelector('.group-card')?.classList.remove('collapsed');
          target?.scrollIntoView({behavior:'smooth',block:'start'});
        });
      });
    }

    function collectPermissions(){
      const map=new Map();
      for(const fn of functions){
        map.set(String(fn.id),{
          chucnang_id:fn.id,
          duoc_xem:false,
          duoc_them:false,
          duoc_sua:false,
          duoc_xoa:false,
          loc_theo_nhan_vien:false
        });
      }
      document.querySelectorAll('[data-function-id][data-permission]').forEach(input=>{
        const item=map.get(String(input.dataset.functionId));
        if(item) item[input.dataset.permission]=input.checked===true;
      });
      return [...map.values()];
    }

    async function savePermissions(){
      const tenVaiTro=String($('roleName').value||'').trim();
      const moTa=String($('roleDescription').value||'').trim();

      if(!tenVaiTro){
        $('roleName').focus();
        return showToast('Vui lòng nhập tên vai trò.','err');
      }

      $('btnSave').disabled=true;
      $('btnSave').textContent='Đang lưu...';

      try{
        let roleId=getRoleIdFromUrl();
        const dangTaoMoi=!roleId;

        if(dangTaoMoi){
          const {data:duplicate,error:duplicateError}=await supabaseClient
            .from(ROLE_TABLE)
            .select('id')
            .ilike('ten_vai_tro',tenVaiTro)
            .limit(1);

          if(duplicateError) throw duplicateError;
          if((duplicate||[]).length){
            throw new Error('Tên vai trò đã tồn tại.');
          }

          const {data:newRole,error:createError}=await supabaseClient
            .from(ROLE_TABLE)
            .insert({
              ten_vai_tro:tenVaiTro,
              mo_ta:moTa||null,
              la_he_thong:false,
              trang_thai:true
            })
            .select('id')
            .single();

          if(createError) throw createError;
          roleId=newRole.id;
        }else{
          const {error:updateError}=await supabaseClient
            .from(ROLE_TABLE)
            .update({
              ten_vai_tro:tenVaiTro,
              mo_ta:moTa||null
            })
            .eq('id',roleId);

          if(updateError) throw updateError;
        }

        const rows=collectPermissions().map(item=>({
          vai_tro_id:roleId,
          chucnang_id:item.chucnang_id,
          duoc_xem:item.duoc_xem,
          duoc_them:item.duoc_them,
          duoc_sua:item.duoc_sua,
          duoc_xoa:item.duoc_xoa,
          loc_theo_nhan_vien:item.loc_theo_nhan_vien
        }));

        const {error:permissionError}=await supabaseClient
          .from(PERMISSION_TABLE)
          .upsert(rows,{onConflict:'vai_tro_id,chucnang_id'});

        if(permissionError) throw permissionError;

        showToast(dangTaoMoi?'Đã tạo vai trò và lưu quyền.':'Đã cập nhật vai trò và quyền.');

        if(dangTaoMoi){
          const target=new URL(location.href);
          target.searchParams.set('vai_tro_id',roleId);
          history.replaceState({},'',target);
          await loadRoles();
        }

        await loadPermissions();
      }catch(error){
        showToast(`Không lưu được: ${error.message}`,'err');
      }finally{
        $('btnSave').disabled=false;
        $('btnSave').textContent='Lưu quyền';
      }
    }

    function clearAllPermissions(){
      document.querySelectorAll('[data-function-id][data-permission]').forEach(input=>input.checked=false);
    }

    async function start(){
      try{
        await initSupabase();
        await Promise.all([loadRoles(),loadFunctions()]);
        await loadPermissions();
      }catch(error){
        console.error(error);
        $('permissionsRoot').innerHTML=`<div class="empty">Không tải được dữ liệu: ${escapeHtml(error.message)}</div>`;
        showToast(error.message,'err');
      }
    }

    $('btnSave').addEventListener('click',savePermissions);
    $('btnClear').addEventListener('click',()=>{
      if(confirm('Bỏ toàn bộ quyền đang tích của vai trò này?')) clearAllPermissions();
    });
    $('btnCancel').addEventListener('click',()=>history.back());
    $('btnClose').addEventListener('click',()=>history.back());

    start();
  