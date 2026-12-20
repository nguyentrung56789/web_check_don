
    const LOGIN_STORAGE_KEY = 'chatwoot_crm_user';
    const MAIN_IDS = [
      'admin',
      'donghang',
      'checkdon',
      'mapview',
      'chamsockhachhang',
      'tinhdoanhso'
    ];

    const $ = id => document.getElementById(id);

    function log(value) {
      $('log').textContent =
        typeof value === 'string'
          ? value
          : JSON.stringify(value, null, 2);
    }

    function readUser() {
      try {
        return JSON.parse(
          localStorage.getItem(LOGIN_STORAGE_KEY) || 'null'
        );
      } catch (error) {
        return { __error: error.message };
      }
    }

    async function getConfig() {
      const internalKey =
        (typeof window.getInternalKey === 'function'
          ? window.getInternalKey()
          : '') ||
        window.INTERNAL_KEY ||
        window.COD_INTERNAL_KEY ||
        '';

      const response = await fetch('/api/getConfig', {
        headers: {'x-internal-key': internalKey || ''},
        cache: 'no-store'
      });

      if (!response.ok) {
        throw new Error(`getConfig lỗi HTTP ${response.status}`);
      }

      const cfg = await response.json();

      const url =
        cfg.url ||
        cfg.SUPABASE_URL ||
        cfg.supabaseUrl ||
        cfg.supabase_url;

      const key =
        cfg.anon ||
        cfg.key ||
        cfg.SUPABASE_ANON ||
        cfg.SUPABASE_ANON_KEY ||
        cfg.supabaseAnon ||
        cfg.supabaseKey ||
        cfg.supabase_anon_key;

      if (!url || !key) {
        throw new Error('Thiếu URL hoặc anon key Supabase');
      }

      return {url, key};
    }

    function updateUserInfo(user) {
      $('currentPage').textContent =
        location.pathname.split('/').pop() || '(trống)';

      if (!user) {
        $('userStatus').innerHTML =
          '<span class="bad">Không có dữ liệu đăng nhập</span>';
        $('maNv').textContent = '';
        $('tenNv').textContent = '';
        return;
      }

      if (user.__error) {
        $('userStatus').innerHTML =
          `<span class="bad">JSON lỗi: ${user.__error}</span>`;
        return;
      }

      $('userStatus').innerHTML =
        '<span class="ok">Đã tìm thấy</span>';

      $('maNv').textContent =
        user.ma_nv || user.id_nv || '(không có)';

      $('tenNv').textContent =
        user.ten_nv ||
        user.tenNhanVien ||
        user.name ||
        '(không có)';
    }

    async function runTest() {
      $('summary').innerHTML = 'Đang kiểm tra...';
      $('rows').innerHTML = '';
      log('Đang tải...');

      const user = readUser();
      updateUserInfo(user);

      if (!user || user.__error) {
        $('summary').innerHTML =
          '<span class="bad">Không thể truy vấn vì chưa có thông tin nhân viên.</span>';
        log({
          localStorageKey: LOGIN_STORAGE_KEY,
          raw: localStorage.getItem(LOGIN_STORAGE_KEY)
        });
        return;
      }

      try {
        const {url, key} = await getConfig();
        const client = window.supabase.createClient(url, key);

        let query = client
          .from('sql_phan_quyen_nhan_vien')
          .select(`
            ma_nv,
            ten_nv,
            ten_vai_tro,
            duong_dan,
            id_chucnang,
            ten_chucnang,
            duoc_xem,
            duoc_them,
            duoc_sua,
            duoc_xoa
          `)
          .order('thu_tu', {ascending:true});

        const maNv = String(user.ma_nv || user.id_nv || '').trim();
        const tenNv = String(
          user.ten_nv || user.tenNhanVien || user.name || ''
        ).trim();

        if (maNv) {
          query = query.eq('ma_nv', maNv);
        } else if (tenNv) {
          query = query.eq('ten_nv', tenNv);
        } else {
          throw new Error('Thông tin đăng nhập không có ma_nv hoặc ten_nv');
        }

        const {data, error} = await query;
        if (error) throw error;

        const rows = data || [];
        const mainRows = rows.filter(row =>
          String(row.duong_dan || '').toLowerCase() === 'main.html'
        );

        $('summary').innerHTML = `
          Tổng quyền: <b>${rows.length}</b> —
          Quyền có duong_dan = main.html: <b>${mainRows.length}</b>
        `;

        $('rows').innerHTML = rows.map(row => {
          const id = String(row.id_chucnang || '').trim();
          const match = MAIN_IDS.includes(id);
          return `
            <tr>
              <td>${row.duong_dan ?? ''}</td>
              <td>${id || '<span class="bad">NULL</span>'}</td>
              <td>${row.ten_chucnang ?? ''}</td>
              <td class="${row.duoc_xem ? 'ok' : 'bad'}">${row.duoc_xem}</td>
              <td class="${match ? 'ok' : 'warn'}">${match ? 'Có' : 'Không'}</td>
            </tr>
          `;
        }).join('');

        const problems = [];

        if (!rows.length) {
          problems.push('Không lấy được dòng quyền nào cho nhân viên.');
        }

        if (!mainRows.length) {
          problems.push(
            'Không có dòng nào có duong_dan = main.html. Đây là nguyên nhân các nút main bị ẩn.'
          );
        }

        const nullIds = rows.filter(row => !row.id_chucnang);
        if (nullIds.length) {
          problems.push(`${nullIds.length} dòng đang NULL id_chucnang.`);
        }

        const visibleMain = mainRows.filter(row =>
          row.duoc_xem === true && MAIN_IDS.includes(row.id_chucnang)
        );

        if (!visibleMain.length) {
          problems.push(
            'Không có nút main nào vừa đúng id_chucnang vừa có duoc_xem = true.'
          );
        }

        log({
          user,
          queryFilter: maNv ? {ma_nv: maNv} : {ten_nv: tenNv},
          totalRows: rows.length,
          mainRows: mainRows.length,
          visibleMain,
          problems,
          rawData: rows
        });
      } catch (error) {
        $('summary').innerHTML =
          `<span class="bad">Lỗi: ${error.message}</span>`;
        log({
          message: error.message,
          stack: error.stack
        });
      }
    }

    $('btnTest').addEventListener('click', runTest);
    $('btnMain').addEventListener('click', () => {
      location.href = './main.html' + location.search;
    });

    runTest();
  