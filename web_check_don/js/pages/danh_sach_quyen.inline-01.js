
    (() => {
      'use strict';

      const TABLE_NAME = 'kv_chucnang';
      const CFG_CACHE_KEY = 'cod_cfg_cache_v2';

      let supabaseClient = null;
      let allRows = [];

      const $ = id =>
        document.getElementById(id);

      function escapeHtml(value) {
        return String(value ?? '')
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;')
          .replaceAll("'", '&#039;');
      }

      function showToast(message, type = '') {
        const toast = $('toast');

        toast.textContent = message;
        toast.className =
          `toast show ${type}`.trim();

        clearTimeout(showToast.timer);

        showToast.timer = setTimeout(() => {
          toast.className = 'toast';
        }, 3200);
      }

      async function ensureInternalKeyLoaded() {
        if (
          typeof window.getInternalKey ===
          'function'
        ) {
          return window.getInternalKey() || '';
        }

        await new Promise(resolve => {
          const script =
            document.createElement('script');

          script.src = './js/internal_key.js';
          script.onload = resolve;
          script.onerror = resolve;

          document.head.appendChild(script);
        });

        return (
          typeof window.getInternalKey ===
          'function'
            ? window.getInternalKey() || ''
            : ''
        );
      }

      function normalizeSupabaseConfig(cfg) {
        if (
          !cfg ||
          typeof cfg !== 'object'
        ) {
          return null;
        }

        const url =
          cfg.url ||
          cfg.SUPABASE_URL ||
          cfg.supabaseUrl ||
          cfg.supabase_url ||
          '';

        const key =
          cfg.anon ||
          cfg.key ||
          cfg.SUPABASE_ANON ||
          cfg.SUPABASE_ANON_KEY ||
          cfg.supabaseAnon ||
          cfg.supabaseKey ||
          cfg.supabase_anon_key ||
          '';

        if (!url || !key) {
          return null;
        }

        return {
          url: String(url).trim(),
          key: String(key).trim()
        };
      }

      async function getSupabaseConfig() {
        try {
          const internalKey =
            await ensureInternalKeyLoaded();

          const response = await fetch(
            '/api/getConfig',
            {
              headers: {
                'x-internal-key':
                  internalKey || ''
              },
              cache: 'no-store'
            }
          );

          if (response.ok) {
            const config =
              normalizeSupabaseConfig(
                await response.json()
              );

            if (config) {
              localStorage.setItem(
                CFG_CACHE_KEY,
                JSON.stringify(config)
              );

              return config;
            }
          }
        } catch (error) {
          console.warn(
            'Không lấy được config API:',
            error
          );
        }

        try {
          const raw =
            localStorage.getItem(
              CFG_CACHE_KEY
            );

          const cached = raw
            ? normalizeSupabaseConfig(
                JSON.parse(raw)
              )
            : null;

          if (cached) {
            return cached;
          }
        } catch (error) {}

        const configs = [
          window.COD_CONFIG,
          window.codConfig,
          window.APP_CONFIG,
          window.CONFIG
        ];

        for (const cfg of configs) {
          const config =
            normalizeSupabaseConfig(cfg);

          if (config) {
            return config;
          }
        }

        if (
          typeof window.getConfig ===
          'function'
        ) {
          const config =
            normalizeSupabaseConfig(
              await window.getConfig()
            );

          if (config) {
            return config;
          }
        }

        throw new Error(
          'Không lấy được cấu hình Supabase.'
        );
      }

      async function initSupabase() {
        const config =
          await getSupabaseConfig();

        supabaseClient =
          window.supabase.createClient(
            config.url,
            config.key
          );
      }

      async function loadData() {
        $('tableBody').innerHTML = `
          <tr>
            <td colspan="9" class="loading">
              Đang tải dữ liệu...
            </td>
          </tr>
        `;

        const { data, error } =
          await supabaseClient
            .from(TABLE_NAME)
            .select(`
              id,
              id_chucnang,
              ten_chucnang,
              duong_dan,
              nhom_chucnang,
              icon,
              thu_tu,
              trang_thai
            `)
            .order(
              'duong_dan',
              { ascending: true }
            )
            .order(
              'thu_tu',
              {
                ascending: true,
                nullsFirst: false
              }
            )
            .order(
              'ten_chucnang',
              { ascending: true }
            );

        if (error) {
          throw error;
        }

        allRows = data || [];

        renderPathOptions();
        renderTable();
      }

      function renderPathOptions() {
        const currentValue =
          $('pathFilter').value;

        const paths = [
          ...new Set(
            allRows
              .map(row =>
                String(
                  row.duong_dan || ''
                ).trim()
              )
              .filter(Boolean)
          )
        ].sort((a, b) =>
          a.localeCompare(b, 'vi')
        );

        $('pathFilter').innerHTML =
          '<option value="">Tất cả đường dẫn</option>' +
          paths
            .map(path => `
              <option value="${escapeHtml(path)}">
                ${escapeHtml(path)}
              </option>
            `)
            .join('');

        if (paths.includes(currentValue)) {
          $('pathFilter').value =
            currentValue;
        }
      }

      function getFilteredRows() {
        const keyword =
          $('searchInput')
            .value
            .trim()
            .toLowerCase();

        const selectedPath =
          $('pathFilter').value.trim();

        return allRows.filter(row => {
          const matchesPath =
            !selectedPath ||
            String(
              row.duong_dan || ''
            ).trim() === selectedPath;

          if (!matchesPath) {
            return false;
          }

          if (!keyword) {
            return true;
          }

          const content = [
            row.id_chucnang,
            row.ten_chucnang,
            row.duong_dan,
            row.nhom_chucnang,
            row.icon
          ]
            .map(value =>
              String(value || '')
                .toLowerCase()
            )
            .join(' ');

          return content.includes(keyword);
        });
      }

      function renderTable() {
        const rows = getFilteredRows();
        const selectedPath =
          $('pathFilter').value.trim();

        $('filterText').textContent =
          selectedPath
            ? `Đường dẫn: ${selectedPath}`
            : 'Tất cả đường dẫn';

        $('countText').textContent =
          `${rows.length} chức năng`;

        if (!rows.length) {
          $('tableBody').innerHTML = `
            <tr>
              <td colspan="9" class="empty">
                Không có chức năng phù hợp.
              </td>
            </tr>
          `;

          return;
        }

        $('tableBody').innerHTML =
          rows
            .map((row, index) => {
              const active =
                row.trang_thai !== false;

              return `
                <tr>
                  <td>${index + 1}</td>

                  <td class="code">
                    ${escapeHtml(
                      row.id_chucnang || '—'
                    )}
                  </td>

                  <td>
                    ${escapeHtml(
                      row.ten_chucnang || '—'
                    )}
                  </td>

                  <td>
                    <span class="path">
                      ${escapeHtml(
                        row.duong_dan || '—'
                      )}
                    </span>
                  </td>

                  <td>
                    ${escapeHtml(
                      row.nhom_chucnang || '—'
                    )}
                  </td>

                  <td>
                    ${escapeHtml(
                      row.icon || '—'
                    )}
                  </td>

                  <td>
                    ${escapeHtml(
                      row.thu_tu ?? '—'
                    )}
                  </td>

                  <td>
                    <span
                      class="status ${
                        active ? 'on' : 'off'
                      }"
                    >
                      ${
                        active
                          ? 'Đang hoạt động'
                          : 'Ngừng hoạt động'
                      }
                    </span>
                  </td>

                  <td>
                    <div class="action-group">
                      <button
                        class="action-btn edit-row"
                        type="button"
                        data-id="${escapeHtml(row.id)}"
                        title="Sửa"
                        aria-label="Sửa chức năng"
                      >
                        ✎
                      </button>

                      <button
                        class="action-btn delete delete-row"
                        type="button"
                        data-id="${escapeHtml(row.id)}"
                        title="Xóa"
                        aria-label="Xóa chức năng"
                      >
                        🗑
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('');

        document
          .querySelectorAll('.edit-row')
          .forEach(button => {
            button.addEventListener(
              'click',
              () => openEditModal(
                button.dataset.id
              )
            );
          });

        document
          .querySelectorAll('.delete-row')
          .forEach(button => {
            button.addEventListener(
              'click',
              () => deleteFunction(
                button.dataset.id
              )
            );
          });
      }

      function renderPathSuggestions() {
        const paths = [
          ...new Set(
            allRows
              .map(row =>
                String(row.duong_dan || '').trim()
              )
              .filter(Boolean)
          )
        ].sort((a, b) =>
          a.localeCompare(b, 'vi')
        );

        $('pathSuggestions').innerHTML =
          paths
            .map(path => `
              <option value="${escapeHtml(path)}"></option>
            `)
            .join('');
      }

      function openModal() {
        $('functionModal').classList.add('show');
      }

      function closeModal() {
        $('functionModal').classList.remove('show');
      }

      function openAddModal() {
        $('modalTitle').textContent =
          'Thêm chức năng';

        $('functionForm').reset();
        $('formId').value = '';
        $('formTrangThai').checked = true;

        renderPathSuggestions();
        openModal();
        $('formIdChucNang').focus();
      }

      function openEditModal(id) {
        const row = allRows.find(
          item => String(item.id) === String(id)
        );

        if (!row) {
          showToast(
            'Không tìm thấy chức năng cần sửa.',
            'err'
          );
          return;
        }

        $('modalTitle').textContent =
          `Sửa chức năng: ${
            row.ten_chucnang || row.id_chucnang
          }`;

        $('formId').value = row.id || '';
        $('formIdChucNang').value =
          row.id_chucnang || '';
        $('formTenChucNang').value =
          row.ten_chucnang || '';
        $('formDuongDan').value =
          row.duong_dan || '';
        $('formNhomChucNang').value =
          row.nhom_chucnang || '';
        $('formIcon').value =
          row.icon || '';
        $('formThuTu').value =
          row.thu_tu ?? '';
        $('formTrangThai').checked =
          row.trang_thai !== false;

        renderPathSuggestions();
        openModal();
      }

      async function saveFunction(event) {
        event.preventDefault();

        const id = $('formId').value.trim();
        const idChucNang =
          $('formIdChucNang').value.trim();
        const tenChucNang =
          $('formTenChucNang').value.trim();
        const duongDan =
          $('formDuongDan').value.trim();

        if (
          !idChucNang ||
          !tenChucNang ||
          !duongDan
        ) {
          showToast(
            'Vui lòng nhập đủ ID, tên và đường dẫn.',
            'err'
          );
          return;
        }

        const payload = {
          id_chucnang: idChucNang,
          ten_chucnang: tenChucNang,
          duong_dan: duongDan,
          nhom_chucnang:
            $('formNhomChucNang').value.trim() ||
            null,
          icon:
            $('formIcon').value.trim() ||
            null,
          thu_tu:
            $('formThuTu').value === ''
              ? 0
              : Number($('formThuTu').value),
          trang_thai:
            $('formTrangThai').checked
        };

        $('btnSave').disabled = true;
        $('btnSave').textContent =
          id ? 'Đang cập nhật...' : 'Đang thêm...';

        try {
          const result = id
            ? await supabaseClient
                .from(TABLE_NAME)
                .update(payload)
                .eq('id', id)
                .select()
                .single()
            : await supabaseClient
                .from(TABLE_NAME)
                .insert(payload)
                .select()
                .single();

          if (result.error) {
            throw result.error;
          }

          closeModal();

          showToast(
            id
              ? 'Đã cập nhật chức năng.'
              : 'Đã thêm chức năng.'
          );

          await loadData();
        } catch (error) {
          console.error(
            'Lỗi lưu chức năng:',
            error
          );

          showToast(
            `Không lưu được: ${
              error.message || error
            }`,
            'err'
          );
        } finally {
          $('btnSave').disabled = false;
          $('btnSave').textContent = 'Lưu';
        }
      }

      async function deleteFunction(id) {
        const row = allRows.find(
          item => String(item.id) === String(id)
        );

        if (!row) {
          showToast(
            'Không tìm thấy chức năng cần xóa.',
            'err'
          );
          return;
        }

        const name =
          row.ten_chucnang ||
          row.id_chucnang ||
          id;

        const confirmed = window.confirm(
          `Bạn có chắc muốn xóa chức năng "${name}"?\n\n` +
          `Các quyền của chức năng này trong bảng kv_vai_tro_quyen cũng sẽ bị xóa.`
        );

        if (!confirmed) {
          return;
        }

        try {
          /*
           * Xóa quyền liên quan trước để tránh lỗi khóa ngoại.
           */
          const {
            error: permissionDeleteError
          } = await supabaseClient
            .from('kv_vai_tro_quyen')
            .delete()
            .eq('chucnang_id', row.id);

          if (permissionDeleteError) {
            throw permissionDeleteError;
          }

          const {
            error: functionDeleteError
          } = await supabaseClient
            .from(TABLE_NAME)
            .delete()
            .eq('id', row.id);

          if (functionDeleteError) {
            throw functionDeleteError;
          }

          showToast(
            `Đã xóa chức năng "${name}".`
          );

          await loadData();
        } catch (error) {
          console.error(
            'Lỗi xóa chức năng:',
            error
          );

          showToast(
            `Không xóa được: ${
              error.message || error
            }`,
            'err'
          );
        }
      }

      $('searchInput').addEventListener(
        'input',
        renderTable
      );

      $('pathFilter').addEventListener(
        'change',
        renderTable
      );

      $('btnClear').addEventListener(
        'click',
        () => {
          $('searchInput').value = '';
          $('pathFilter').value = '';
          renderTable();
        }
      );

      $('btnAdd').addEventListener(
        'click',
        openAddModal
      );

      $('btnCloseModal').addEventListener(
        'click',
        closeModal
      );

      $('btnCancel').addEventListener(
        'click',
        closeModal
      );

      $('functionForm').addEventListener(
        'submit',
        saveFunction
      );

      $('functionModal').addEventListener(
        'click',
        event => {
          if (
            event.target ===
            $('functionModal')
          ) {
            closeModal();
          }
        }
      );

      document.addEventListener(
        'keydown',
        event => {
          if (event.key === 'Escape') {
            closeModal();
          }
        }
      );

      $('btnReload').addEventListener(
        'click',
        async () => {
          try {
            await loadData();
            showToast(
              'Đã tải lại danh sách quyền.'
            );
          } catch (error) {
            console.error(error);

            showToast(
              `Không tải được dữ liệu: ${
                error.message
              }`,
              'err'
            );
          }
        }
      );

      $('btnBack').addEventListener(
        'click',
        () => {
          window.location.assign(
            './admin.html'
          );
        }
      );

      (async function start() {
        let daXacThuc = false;

        try {
          /* =========================
             1. CHECK ĐĂNG NHẬP
                check_login.js kiểm tra:
                - ma_nv
                - mat_khau
          ========================= */
          if (
            typeof window.checkLogin !==
            'function'
          ) {
            throw new Error(
              'Không tìm thấy check_login.js'
            );
          }

          const loginOk =
            await window.checkLogin();

          if (!loginOk) {
            return;
          }

          daXacThuc = true;

          console.log(
            '[DANH_SACH_QUYEN] LOGIN OK:',
            loginOk.ma_nv,
            loginOk.ten_nv || ''
          );

          /* Chỉ hiện giao diện sau khi đăng nhập hợp lệ */
          document.body.classList.add(
            'ready'
          );

          /* =========================
             2. KHỞI TẠO SUPABASE
             3. TẢI DỮ LIỆU
          ========================= */
          await initSupabase();
          await loadData();

        } catch (error) {
          console.error(
            '[DANH_SACH_QUYEN] ERROR:',
            error
          );

          if (!daXacThuc) {
            if (
              typeof window.logoutCheck ===
              'function'
            ) {
              window.logoutCheck(
                error?.message ||
                'Không kiểm tra được đăng nhập'
              );
            } else {
              location.replace(
                './login.html'
              );
            }

            return;
          }

          document.body.classList.add(
            'ready'
          );

          $('tableBody').innerHTML = `
            <tr>
              <td colspan="9" class="empty">
                ${escapeHtml(
                  error.message || error
                )}
              </td>
            </tr>
          `;

          showToast(
            `Lỗi: ${
              error.message || error
            }`,
            'err'
          );
        }
      })();
    })();
  