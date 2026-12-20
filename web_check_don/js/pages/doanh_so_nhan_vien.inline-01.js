
  const TABLE_NAME = 'hoa_don_ban_chitiet';

  let PAGE_SIZE = 100;
  let allRows = [];
  let filteredRows = [];
  let currentPage = 1;
  let cfg = null;
  let loading = false;
  let sortKey = '';
  let sortDir = 'asc';
  let searchTimer = null;
  let currentUser = null;
  let currentStaffId = '';
  let currentStaffName = '';
  let isAdmin = false;
  let permissionReady = false;

  const selectedMaNv = new Set();
  const mapMaNvTen = new Map();

  const columns = [
    { key: 'ma_hd', label: 'ma_hd', width: 120 },
    { key: 'ma_nv', label: 'ma_nv', width: 90, hidden: true },
    { key: 'nv_ban', label: 'nv_ban', width: 120 },
    { key: 'ngay', label: 'ngay', width: 110, type: 'date' },
    { key: 'ten_kh', label: 'ten_kh', width: 260 },
    { key: 'ten_hh', label: 'ten_hh', width: 520 },
    { key: 'thuong_hieu', label: 'thuong_hieu', width: 160 },
    { key: 'sl', label: 'sl', width: 60, type: 'number' },
    { key: 'sl_tra', label: 'sl_tra', width: 70, type: 'number' },
    { key: 'sl_thuc', label: 'sl_thuc', width: 80, type: 'number' },
    { key: 'don_gia', label: 'don_gia', width: 100, type: 'number' },
    { key: 'thanh_tien', label: 'thanh_tien', width: 120, type: 'number' },
    { key: 'ngay_thu', label: 'ngay_thu', width: 110, type: 'date' },
    { key: 'tien_thu', label: 'tien_thu', width: 120, type: 'number' },
    { key: 'ghichu', label: 'ghichu', width: 220 },
  ];

  const selectColumns = columns.map(c => c.key);

  function text(value) {
    return value === null || value === undefined ? '' : String(value);
  }

  function money(value) {
    const n = Number(value || 0);
    if (!Number.isFinite(n)) return '';
    return Math.round(n).toLocaleString('vi-VN');
  }

  function dateInputToNumber(value) {
    const s = String(value || '').trim();
    if (!s) return null;

    const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return null;

    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    const yyyy = m[3];

    return Number(`${yyyy}${mm}${dd}`);
  }

  function yyyymmddToDdMmYy(value) {
    const s = String(value || '').trim();
    if (!/^\d{8}$/.test(s)) return s;

    return `${s.slice(6, 8)}/${s.slice(4, 6)}/${s.slice(2, 4)}`;
  }

  function ngayThuToNumber(value) {
    const n = Number(String(value || '').trim());
    return Number.isFinite(n) ? n : null;
  }

  function formatValue(key, value) {
    if (key === 'ngay' || key === 'ngay_thu') return yyyymmddToDdMmYy(value);

    if (['sl', 'sl_tra', 'sl_thuc', 'don_gia', 'thanh_tien', 'tien_thu'].includes(key)) {
      return money(value);
    }

    return text(value);
  }

  function getSortValue(row, col) {
    const value = row[col.key];

    if (col.type === 'number' || col.type === 'date') {
      const n = Number(value || 0);
      return Number.isFinite(n) ? n : 0;
    }

    return text(value).toLowerCase();
  }

  function renderHeader() {
    const headerRow = document.getElementById('headerRow');
    headerRow.innerHTML = '';

    for (const col of columns) {
      const th = document.createElement('th');
      th.dataset.key = col.key;
      th.style.width = `${col.width}px`;
      th.className = 'sortable' + (col.hidden ? ' hidden-col' : '');

      const mark = sortKey === col.key ? (sortDir === 'asc' ? '▲' : '▼') : '';

      th.innerHTML = `
        <div class="th-inner">
          <span>${col.label}</span>
          <span class="sort-mark">${mark}</span>
          <span class="resizer"></span>
        </div>
      `;

      th.addEventListener('click', function (e) {
        if (e.target.classList.contains('resizer')) return;
        toggleSort(col.key);
      });

      headerRow.appendChild(th);
    }

    enableColumnResize();
  }

  function enableColumnResize() {
    document.querySelectorAll('.resizer').forEach(resizer => {
      resizer.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();

        const th = e.target.closest('th');
        const key = th.dataset.key;
        const col = columns.find(c => c.key === key);

        const startX = e.clientX;
        const startWidth = th.offsetWidth;

        function onMove(ev) {
          const nextWidth = Math.max(50, startWidth + ev.clientX - startX);
          col.width = nextWidth;
          th.style.width = `${nextWidth}px`;

          const index = columns.findIndex(c => c.key === key) + 1;
          document.querySelectorAll(`#sheetTable tbody td:nth-child(${index})`).forEach(td => {
            td.style.width = `${nextWidth}px`;
          });
        }

        function onUp() {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
        }

        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      });
    });
  }

  function toggleSort(key) {
    if (sortKey === key) {
      sortDir = sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      sortKey = key;
      sortDir = 'asc';
    }

    currentPage = 1;
    renderHeader();
    renderCurrentPage();
  }

  function updateMaNvButton() {
    const btn = document.getElementById('maNvBtn');

    btn.disabled = !(permissionReady && isAdmin);
    if (!permissionReady || !isAdmin) {
      btn.textContent = permissionReady ? currentStaffName : 'Đang kiểm tra quyền...';
      btn.title = 'Chỉ được xem doanh số của nhân viên đang đăng nhập';
      document.getElementById('maNvMulti').classList.remove('open');
      return;
    }
    btn.title = 'Chọn nhân viên để lọc';

    if (selectedMaNv.size === 0) {
      btn.textContent = 'Tất cả nhân viên';
      return;
    }

    const names = Array.from(selectedMaNv).map(maNv => {
      const tenNv = mapMaNvTen.get(maNv) || '';
      return tenNv ? `${maNv} - ${tenNv}` : maNv;
    });

    if (names.length <= 2) {
      btn.textContent = names.join(', ');
    } else {
      btn.textContent = `${names[0]}, ${names[1]} +${names.length - 2}`;
    }
  }

  function renderNhanVienFilter(rows) {
    const panel = document.getElementById('maNvPanel');
    if (!permissionReady || !isAdmin) {
      selectedMaNv.clear();
      mapMaNvTen.clear();
      if (permissionReady && currentStaffId) {
        selectedMaNv.add(currentStaffId);
        mapMaNvTen.set(currentStaffId, currentStaffName);
      }
      panel.replaceChildren();
      document.getElementById('maNvMulti').classList.remove('open');
      document.getElementById('maNvBtn').disabled = true;
      updateMaNvButton();
      return;
    }
    const oldSelected = new Set(selectedMaNv);
    const mapNv = new Map();

    mapMaNvTen.clear();

    for (const row of rows) {
      const maNv = normalizeStaffId(row.ma_nv);
      const tenNv = text(row.nv_ban).trim();

      if (!maNv) continue;
      if (!mapNv.has(maNv)) mapNv.set(maNv, tenNv);
      if (!mapMaNvTen.has(maNv)) mapMaNvTen.set(maNv, tenNv);
    }

    panel.innerHTML = '';

    const allItem = document.createElement('label');
    allItem.className = 'multi-item';
    allItem.innerHTML = `<input type="checkbox" id="checkAllNv"> <span>Tất cả nhân viên</span>`;
    panel.appendChild(allItem);

    for (const [maNv, tenNv] of mapNv.entries()) {
      const label = document.createElement('label');
      label.className = 'multi-item';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'ma-nv-check';
      cb.value = maNv;
      cb.checked = oldSelected.has(maNv);
      const name = document.createElement('span');
      name.textContent = tenNv ? `${maNv} - ${tenNv}` : maNv;
      label.append(cb, name);

      panel.appendChild(label);
    }

    document.getElementById('checkAllNv').addEventListener('change', function () {
      if (!permissionReady || !isAdmin) return;
      selectedMaNv.clear();

      document.querySelectorAll('.ma-nv-check').forEach(cb => {
        cb.checked = false;
      });

      this.checked = false;
      updateMaNvButton();
      applyFilter();
    });

    document.querySelectorAll('.ma-nv-check').forEach(cb => {
      cb.addEventListener('change', function () {
        if (!permissionReady || !isAdmin) return;
        if (this.checked) {
          selectedMaNv.add(this.value);
          document.getElementById('checkAllNv').checked = false;
        } else {
          selectedMaNv.delete(this.value);
        }

        updateMaNvButton();
        applyFilter();
      });
    });

    updateMaNvButton();
  }

  function renderTable(rows) {
    const tbody = document.getElementById('tbody');
    tbody.innerHTML = '';

    for (const row of rows) {
      const tr = document.createElement('tr');

      for (const col of columns) {
        const td = document.createElement('td');
        td.textContent = formatValue(col.key, row[col.key]);
        td.style.width = `${col.width}px`;

        if (col.hidden) td.classList.add('hidden-col');
        if (col.type === 'number') td.classList.add('num');

        tr.appendChild(td);
      }

      tbody.appendChild(tr);
    }
  }

  function updateSummary(rows) {
    const tongTienThu = rows.reduce((sum, row) => sum + Number(row.tien_thu || 0), 0);

    document.getElementById('summary').textContent =
      `Tổng tiền thu: ${money(tongTienThu)}`;
  }

  // Luôn kiểm tra phạm vi nhân viên, độc lập với giá trị dropdown.
  function rowInEmployeeScope(row) {
    return permissionReady && (isAdmin === true ||
      (currentStaffId !== '' && normalizeStaffId(row.ma_nv) === currentStaffId));
  }

  function applyFilter() {
    const thuongHieuFilter = document.getElementById('filterThuongHieu').value;
    const fromNgayThu = dateInputToNumber(document.getElementById('fromNgayThu').value);
    const toNgayThu = dateInputToNumber(document.getElementById('toNgayThu').value);
    const search = text(document.getElementById('searchInput').value).toLowerCase().trim();

    filteredRows = allRows.filter(row => {
      const maNv = normalizeStaffId(row.ma_nv);
      const thuongHieu = text(row.thuong_hieu).toUpperCase();
      const ngayThu = ngayThuToNumber(row.ngay_thu);

      const matchNv = rowInEmployeeScope(row) &&
        (!isAdmin || selectedMaNv.size === 0 || selectedMaNv.has(maNv));
      const coDQ = thuongHieu.includes('DQ');

      let matchThuongHieu = true;
      if (thuongHieuFilter === 'doc_quyen') matchThuongHieu = coDQ;
      if (thuongHieuFilter === 'hang_thuong') matchThuongHieu = !coDQ;

      const matchNgayThu =
        (!fromNgayThu || (ngayThu && ngayThu >= fromNgayThu)) &&
        (!toNgayThu || (ngayThu && ngayThu <= toNgayThu));

      const matchSearch =
        !search ||
        columns.some(col => text(formatValue(col.key, row[col.key])).toLowerCase().includes(search));

      return matchNv && matchThuongHieu && matchNgayThu && matchSearch;
    });

    currentPage = 1;
    renderCurrentPage();
  }

  function renderCurrentPage() {
    let rows = filteredRows.filter(rowInEmployeeScope);

    if (sortKey) {
      const col = columns.find(c => c.key === sortKey);
      rows.sort((a, b) => {
        const av = getSortValue(a, col);
        const bv = getSortValue(b, col);

        if (av < bv) return sortDir === 'asc' ? -1 : 1;
        if (av > bv) return sortDir === 'asc' ? 1 : -1;
        return 0;
      });
    }

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIndex = (currentPage - 1) * PAGE_SIZE;
    const pageRows = rows.slice(startIndex, startIndex + PAGE_SIZE);

    renderTable(pageRows);
    updateSummary(rows);
    renderPager(total, pageRows.length);
  }

  function renderPager(total, pageRowsCount) {
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const from = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
    const to = Math.min(currentPage * PAGE_SIZE, total);

    document.getElementById('pageInput').value = currentPage;
    document.getElementById('pageInput').max = totalPages;
    document.getElementById('pageInfo').textContent = `${from} - ${to} trong ${total} giao dịch`;

    document.getElementById('btnFirstPage').disabled = currentPage <= 1;
    document.getElementById('btnPrevPage').disabled = currentPage <= 1;
    document.getElementById('btnNextPage').disabled = currentPage >= totalPages;
    document.getElementById('btnLastPage').disabled = currentPage >= totalPages;

    document.getElementById('status').textContent =
      `Hiển thị ${pageRowsCount} dòng / ${total} dòng sau lọc`;
  }

  async function getInvoiceConfig() {
    if (cfg) return cfg;
    let url = '', anon = '';
    try {
      const res = await fetch('/api/getConfig', {
        headers: { 'x-internal-key': window.getInternalKey ? window.getInternalKey() : '' }
      });
      if (res.ok) {
        const data = await res.json();
        url = data.url || '';
        anon = data.anon || data.key || '';
      }
    } catch (err) { console.warn('Không lấy được cấu hình trực tiếp:', err); }
    if ((!url || !anon) && window.configReady) {
      await window.configReady;
      if (typeof window.getConfig === 'function') {
        url = url || window.getConfig('url');
        anon = anon || window.getConfig('anon');
      }
    }
    if (typeof url !== 'string' || typeof anon !== 'string' || !url || !anon) {
      throw new Error('Không lấy được cấu hình Supabase.');
    }
    cfg = { url: url.replace(/\/+$/, ''), anon };
    return cfg;
  }

  function normalizeStaffId(value) {
    return String(value ?? '').trim().replace(/\.0$/, '');
  }

  async function initInvoicePermission() {
    if (typeof window.checkLogin !== 'function') throw new Error('Không tìm thấy check_login.js');
    currentUser = await window.checkLogin();
    if (!currentUser) {
      window.location.replace('./login.html');
      return false;
    }
    // Dùng mã nội bộ đã xác thực để tra cứu đúng nhân viên và quyền Admin.
    const maNv = String(currentUser.ma_nv ?? '').trim();
    if (!maNv) throw new Error('Không xác định được mã nhân viên đăng nhập.');
    const config = await getInvoiceConfig();
    const headers = { apikey: config.anon, Authorization: `Bearer ${config.anon}` };
    async function readRows(table, params) {
      const response = await fetch(`${config.url}/rest/v1/${table}?${new URLSearchParams(params)}`, {
        headers, cache: 'no-store'
      });
      if (!response.ok) throw new Error(`Không đọc được ${table}: HTTP ${response.status}`);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error('Dữ liệu trả về không hợp lệ.');
      return rows;
    }
    const staff = await readRows('kv_nhan_vien', {
      select: 'ma_nv,id_nv,ten_nv', ma_nv: 'eq.' + maNv, limit: '2'
    });
    if (staff.length !== 1 || String(staff[0].ma_nv ?? '').trim() !== maNv) {
      throw new Error('Không xác định được duy nhất một nhân viên.');
    }
    currentStaffId = normalizeStaffId(staff[0].id_nv);
    currentStaffName = String(staff[0].ten_nv || currentUser.ten_nv || '').trim();
    // Quyền admin thuộc main.html, không thuộc trang doanh_so_nhan_vien.html.
    const permissions = await readRows('sql_phan_quyen_nhan_vien', {
      select: 'ma_nv,id_chucnang,duong_dan,duoc_xem',
      ma_nv: 'eq.' + maNv,
      id_chucnang: 'eq.admin',
      duong_dan: 'eq.main.html'
    });
    const adminRows = permissions.filter(p =>
      String(p.ma_nv ?? '').trim() === maNv &&
      p.id_chucnang === 'admin' && p.duong_dan === 'main.html'
    );
    // Chỉ mở toàn bộ dữ liệu nếu có đúng một bản ghi Admin được cấp quyền.
    isAdmin = adminRows.length === 1 && adminRows[0].duoc_xem === true;
    if (!isAdmin && !/^\d+$/.test(currentStaffId)) throw new Error('Nhân viên chưa có ID KiotViet hợp lệ.');
    currentStaffName = currentStaffName || 'Nhân viên hiện tại';
    permissionReady = true;
    selectedMaNv.clear();
    const btn = document.getElementById('maNvBtn');
    btn.disabled = !isAdmin;
    btn.title = isAdmin ? 'Chọn nhân viên để lọc' : 'Chỉ được xem hóa đơn của chính mình';
    renderNhanVienFilter([]);
    document.getElementById('btnLoadAll').disabled = false;
    document.getElementById('btnExportExcel').disabled = false;
    return true;
  }

  async function loadAll() {
    if (loading || !permissionReady || (!isAdmin && !currentStaffId)) return;

    const btnLoadAll = document.getElementById('btnLoadAll');

    try {
      loading = true;
      btnLoadAll.disabled = true;
      allRows = [];
      document.getElementById('status').textContent = 'Đang tải dữ liệu...';

      const config = await getInvoiceConfig();
      const selectCols = selectColumns.join(',');
      const pageSize = 1000;
      let offset = 0;

      while (true) {
        document.getElementById('status').textContent =
          `Đang tải... ${allRows.length} dòng`;

        const params = new URLSearchParams({
          select: selectCols,
          order: 'ngay_thu.desc,id.asc,ma_hh.asc,ma_pt.asc,id_dong_hh.asc,id_tien_thu.asc',
          offset: String(offset), limit: String(pageSize)
        });
        // Nhân viên chỉ yêu cầu dữ liệu của mình ngay tại truy vấn REST.
        if (!isAdmin) params.set('ma_nv', 'eq.' + currentStaffId);
        const res = await fetch(
          `${config.url}/rest/v1/${TABLE_NAME}?${params}`,
          {
            headers: {
              apikey: config.anon,
              Authorization: `Bearer ${config.anon}`,
            },
          }
        );

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(errText);
        }

        const rows = await res.json();
        allRows = allRows.concat(rows.filter(rowInEmployeeScope));

        if (rows.length < pageSize) break;
        offset += pageSize;
      }

      renderNhanVienFilter(allRows);
      applyFilter();
    } catch (err) {
      console.error(err);
      document.getElementById('status').textContent = 'Lỗi tải dữ liệu';
      alert('Không tải được dữ liệu: ' + err.message);
    } finally {
      loading = false;
      btnLoadAll.disabled = !permissionReady;
    }
  }

  function getExportRows() {
    let rows = filteredRows.filter(rowInEmployeeScope);

    if (sortKey) {
      const col = columns.find(c => c.key === sortKey);

      if (col) {
        rows.sort((a, b) => {
          const av = getSortValue(a, col);
          const bv = getSortValue(b, col);

          if (av < bv) return sortDir === 'asc' ? -1 : 1;
          if (av > bv) return sortDir === 'asc' ? 1 : -1;
          return 0;
        });
      }
    }

    return rows;
  }

  function getFieldLabelByControlId(controlId) {
    const el = document.getElementById(controlId);
    if (!el) return controlId;

    const field = el.closest('.field');
    const label = field ? field.querySelector('label') : null;

    return label ? String(label.textContent || '').trim() : controlId;
  }

  function getSelectedNhanVienText() {
    if (!isAdmin) return currentStaffName || 'Nhân viên hiện tại';
    if (selectedMaNv.size === 0) return 'Tất cả nhân viên';

    return Array.from(selectedMaNv).map(maNv => {
      const tenNv = mapMaNvTen.get(maNv) || '';
      return tenNv ? `${maNv} - ${tenNv}` : maNv;
    }).join(', ');
  }

  function getThuongHieuText() {
    const select = document.getElementById('filterThuongHieu');
    const option = select.options[select.selectedIndex];

    return option ? String(option.textContent || '').trim() : 'Tất cả';
  }

  function getTongTienThu(rows) {
    return rows.reduce((sum, row) => sum + Number(row.tien_thu || 0), 0);
  }

  function cleanFileName(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80);
  }

  function getExcelFileName() {
    const nvText = cleanFileName(getSelectedNhanVienText());
    const thuongHieu = cleanFileName(getThuongHieuText());

    const from = String(document.getElementById('fromNgayThu').value || '')
      .trim()
      .replaceAll('/', '');

    const to = String(document.getElementById('toNgayThu').value || '')
      .trim()
      .replaceAll('/', '');

    const now = new Date();
    const p = n => String(n).padStart(2, '0');

    return `hoa_don_${nvText || 'tat_ca_nv'}_${thuongHieu || 'tat_ca'}_${from || 'all'}_${to || 'all'}_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.xlsx`;
  }

  function exportExcel() {
    try {
      if (typeof XLSX === 'undefined') {
        alert('Chưa tải được thư viện Excel.');
        return;
      }

      const rows = getExportRows();

      if (!rows.length) {
        alert('Không có dữ liệu để xuất Excel.');
        return;
      }

      const exportColumns = columns.filter(col => !col.hidden);

      const titleRows = [
        ['Sheet hóa đơn'],
        [getFieldLabelByControlId('maNvBtn'), getSelectedNhanVienText()],
        [getFieldLabelByControlId('filterThuongHieu'), getThuongHieuText()],
        [getFieldLabelByControlId('fromNgayThu'), String(document.getElementById('fromNgayThu').value || '').trim() || 'Tất cả'],
        [getFieldLabelByControlId('toNgayThu'), String(document.getElementById('toNgayThu').value || '').trim() || 'Tất cả'],
        ['Tổng tiền thu', money(getTongTienThu(rows))],
        []
      ];

      const ws = XLSX.utils.aoa_to_sheet(titleRows);

      const data = rows.map(row => {
        const obj = {};

        for (const col of exportColumns) {
          obj[col.label] = formatValue(col.key, row[col.key]);
        }

        return obj;
      });

      XLSX.utils.sheet_add_json(ws, data, {
        origin: 'A8',
        skipHeader: false
      });

      ws['!merges'] = [
        {
          s: { r: 0, c: 0 },
          e: { r: 0, c: exportColumns.length - 1 }
        }
      ];

      ws['!cols'] = exportColumns.map(col => ({
        wch: Math.max(10, Math.min(60, Math.round((col.width || 120) / 8)))
      }));

      ws['!cols'][0] = { wch: Math.max(ws['!cols'][0]?.wch || 10, 18) };
      ws['!cols'][1] = { wch: Math.max(ws['!cols'][1]?.wch || 10, 35) };

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Hoa don');

      XLSX.writeFile(wb, getExcelFileName());

    } catch (err) {
      console.error(err);
      alert('Lỗi xuất Excel: ' + (err.message || err));
    }
  }

  // Kỳ doanh số: ngày 10 của tháng bắt đầu đến ngày 09 của tháng tiếp theo.
  // Xác định ngày hiện tại theo giờ Việt Nam, không phụ thuộc múi giờ thiết bị.
  function getDefaultSalesPeriod(now = new Date()) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(now).map(part => [part.type, part.value])
    );
    const year = Number(parts.year);
    const monthIndex = Number(parts.month) - 1 - (Number(parts.day) <= 9 ? 1 : 0);
    const from = new Date(Date.UTC(year, monthIndex, 10));
    const to = new Date(Date.UTC(year, monthIndex + 1, 9));
    const format = date => `${String(date.getUTCDate()).padStart(2, '0')}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`;
    return { from: format(from), to: format(to) };
  }

  function initDatePickers() {
    const period = getDefaultSalesPeriod();
    // Điền trước khi tải hóa đơn; vẫn hoạt động nếu thư viện lịch không tải được.
    document.getElementById('fromNgayThu').value = period.from;
    document.getElementById('toNgayThu').value = period.to;

    if (typeof flatpickr === 'undefined') {
      console.warn('Flatpickr chưa tải được.');
      return;
    }

    flatpickr('#fromNgayThu', {
      dateFormat: 'd/m/Y',
      defaultDate: period.from,
      allowInput: true,
      disableMobile: true,
      locale: 'vn',
      onChange: function () {
        applyFilter();
      },
      onClose: function () {
        applyFilter();
      }
    });

    flatpickr('#toNgayThu', {
      dateFormat: 'd/m/Y',
      defaultDate: period.to,
      allowInput: true,
      disableMobile: true,
      locale: 'vn',
      onChange: function () {
        applyFilter();
      },
      onClose: function () {
        applyFilter();
      }
    });
  }

  document.getElementById('maNvBtn').addEventListener('click', function () {
    if (!permissionReady || !isAdmin) return;
    document.getElementById('maNvMulti').classList.toggle('open');
  });

  document.addEventListener('click', function (e) {
    const box = document.getElementById('maNvMulti');
    if (!box.contains(e.target)) box.classList.remove('open');
  });

  document.getElementById('filterThuongHieu').addEventListener('change', applyFilter);
  document.getElementById('fromNgayThu').addEventListener('input', applyFilter);
  document.getElementById('toNgayThu').addEventListener('input', applyFilter);

  document.getElementById('searchInput').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      applyFilter();
    }, 500);
  });

  document.getElementById('pageSizeSelect').addEventListener('change', function () {
    PAGE_SIZE = Number(this.value || 100);
    currentPage = 1;
    renderCurrentPage();
  });

  document.getElementById('btnFirstPage').addEventListener('click', function () {
    currentPage = 1;
    renderCurrentPage();
  });

  document.getElementById('btnPrevPage').addEventListener('click', function () {
    currentPage--;
    renderCurrentPage();
  });

  document.getElementById('btnNextPage').addEventListener('click', function () {
    currentPage++;
    renderCurrentPage();
  });

  document.getElementById('btnLastPage').addEventListener('click', function () {
    currentPage = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
    renderCurrentPage();
  });

  document.getElementById('pageInput').addEventListener('change', function () {
    const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
    let page = Number(this.value || 1);

    if (page < 1) page = 1;
    if (page > totalPages) page = totalPages;

    currentPage = page;
    renderCurrentPage();
  });

  document.getElementById('btnLoadAll').addEventListener('click', loadAll);
  document.getElementById('btnExportExcel').addEventListener('click', exportExcel);

  initDatePickers();
  renderHeader();
  (async function startInvoicePage() {
    try {
      if (await initInvoicePermission()) await loadAll();
    } catch (err) {
      permissionReady = false;
      isAdmin = false;
      allRows = [];
      filteredRows = [];
      document.getElementById('maNvBtn').disabled = true;
      document.getElementById('btnLoadAll').disabled = true;
      document.getElementById('btnExportExcel').disabled = true;
      document.getElementById('maNvBtn').textContent = 'Không xác định được quyền';
      renderCurrentPage();
      document.getElementById('status').textContent = 'Không thể tải hóa đơn: ' + err.message;
      console.error(err);
    }
  })();
