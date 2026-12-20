

/* =========================================================
   CẤU HÌNH
========================================================= */

const TABLE_NAME =
  'kv_khachhang_nhanvien_guitin';

const TABLE_NHAN_VIEN =
  'kv_nhan_vien';

const WEBHOOK_URL =
  'https://n8n.clawbot.io.vn/webhook/guitin_autozalo';


/*
  Thời gian chờ gửi tin.

  Payload sẽ là:

  {
    mode: "random",
    fixed_seconds: null,
    min_seconds: 50,
    max_seconds: 100
  }
*/

const DELAY_CONFIG = {
  mode: 'random',
  fixed_seconds: null,
  min_seconds: 50,
  max_seconds: 100
};


/* =========================================================
   BIẾN
========================================================= */

let sb = null;

let rows = [];

let isRunning = false;

let currentRunId = null;


/* =========================================================
   STATUS
========================================================= */

function setStatus(text) {

  document
    .getElementById('status')
    .textContent = text;

}


/* =========================================================
   INTERNAL KEY
========================================================= */

function getInternalKeySafe() {

  try {

    if (typeof getInternalKey === 'function') {

      return getInternalKey();

    }

  } catch (e) {}

  return (
    window.INTERNAL_KEY ||
    window.COD_INTERNAL_KEY ||
    window.internalKey ||
    ''
  );

}


/* =========================================================
   TẠO SUPABASE CLIENT
========================================================= */

async function createSupabaseClient() {

  const internalKey =
    getInternalKeySafe();

  const res =
    await fetch('/api/getConfig', {

      headers: internalKey
        ? {
            'x-internal-key': internalKey
          }
        : {}

    });


  if (!res.ok) {

    throw new Error(
      'Không lấy được /api/getConfig. HTTP ' +
      res.status
    );

  }


  const cfg =
    await res.json();


  const url =
    cfg.url ||
    cfg.SUPABASE_URL ||
    cfg.supabaseUrl ||
    cfg.supabase_url;


  const anon =
    cfg.anon ||
    cfg.key ||
    cfg.SUPABASE_ANON ||
    cfg.SUPABASE_ANON_KEY ||
    cfg.supabase_anon_key;


  if (!url || !anon) {

    throw new Error(
      'Thiếu SUPABASE_URL hoặc SUPABASE_ANON_KEY'
    );

  }


  return window.supabase.createClient(
    url,
    anon
  );

}


/* =========================================================
   LẤY NHÂN VIÊN ĐANG ĐĂNG NHẬP
========================================================= */

function getCurrentUser() {

  /*
    1. ƯU TIÊN ma_nv được truyền từ trang cha:
       chamsockhachhang_guitin.html?ma_nv=NV001&duoc_xem=true
  */
  try {
    const params =
      new URLSearchParams(
        window.location.search
      );

    const maNvUrl =
      String(
        params.get('ma_nv') || ''
      ).trim();

    if (maNvUrl) {
      return {
        ma_nv: maNvUrl
      };
    }
  } catch (e) {}


  /*
    2. Thử lấy từ localStorage "nv"
  */
  try {

    const nv =
      JSON.parse(
        localStorage.getItem('nv') || 'null'
      );

    if (nv && nv.ma_nv) {

      return nv;

    }

  } catch (e) {}


  /*
    3. Thử kiểu đăng nhập Chatwoot cũ
  */
  try {

    const nv =
      JSON.parse(
        localStorage.getItem(
          'chatwoot_crm_user'
        ) || 'null'
      );

    if (nv && nv.ma_nv) {

      return nv;

    }

  } catch (e) {}


  /*
    4. last_ma_nv
  */
  const lastMaNv =
    String(
      localStorage.getItem('last_ma_nv') ||
      ''
    ).trim();

  if (lastMaNv) {

    return {
      ma_nv: lastMaNv
    };

  }


  /*
    5. Nếu trang này được mở bằng popup
       thử lấy user từ trang cha.
  */
  try {

    if (
      window.opener &&
      window.opener.currentUser &&
      window.opener.currentUser.ma_nv
    ) {

      return window.opener.currentUser;

    }

  } catch (e) {}


  return null;

}


/* =========================================================
   LẤY MA_NV ĐANG ĐĂNG NHẬP
========================================================= */

let loggedInMaNvCache = null;


/*
  LẤY ID_NV CỦA TÀI KHOẢN ĐANG ĐĂNG NHẬP

  Ưu tiên:
  1. ?id_nv=... trên URL nếu trang cha có truyền sang
  2. localStorage "nv"
  3. localStorage "chatwoot_crm_user"
  4. sessionStorage "nv_ctx"
  5. window.opener.currentUser.id_nv
*/
function getLoggedInIdNv() {

  try {
    const params =
      new URLSearchParams(
        window.location.search
      );

    const idNvUrl =
      String(
        params.get('id_nv') || ''
      ).trim();

    if (idNvUrl) {
      return idNvUrl;
    }
  } catch (e) {}


  const storageCandidates = [
    ['local', 'nv'],
    ['local', 'chatwoot_crm_user'],
    ['session', 'nv_ctx']
  ];

  for (const [storageType, key] of storageCandidates) {
    try {
      const storage =
        storageType === 'session'
          ? sessionStorage
          : localStorage;

      const obj =
        JSON.parse(
          storage.getItem(key) || 'null'
        );

      const idNv =
        String(
          obj?.id_nv || ''
        ).trim();

      if (idNv) {
        return idNv;
      }
    } catch (e) {}
  }


  try {
    const idNvOpener =
      String(
        window.opener?.currentUser?.id_nv || ''
      ).trim();

    if (idNvOpener) {
      return idNvOpener;
    }
  } catch (e) {}


  return '';

}


/*
  LẤY MA_NV ĐANG ĐĂNG NHẬP

  Ưu tiên giống luồng cũ đang chạy ổn:
  1. ma_nv từ URL / localStorage / opener qua getCurrentUser()
  2. Nếu không có ma_nv thì mới dùng id_nv để tra kv_nhan_vien

  Cách này giữ tương thích với n8n cũ, đồng thời vẫn hỗ trợ
  trường hợp trang mới chỉ truyền id_nv.
*/
async function getLoggedInMaNv() {

  if (loggedInMaNvCache) {
    return loggedInMaNvCache;
  }

  // 1. ƯU TIÊN LUỒNG CŨ: lấy trực tiếp ma_nv đang đăng nhập
  const currentUser = getCurrentUser();

  const directMaNv =
    String(
      currentUser?.ma_nv || ''
    ).trim();

  if (directMaNv) {
    loggedInMaNvCache = directMaNv;

    console.log(
      '[NHÂN VIÊN ĐĂNG NHẬP - MA_NV TRỰC TIẾP]',
      {
        ma_nv: directMaNv
      }
    );

    return directMaNv;
  }


  // 2. FALLBACK: nếu không có ma_nv thì mới tra theo id_nv
  if (!sb) {
    throw new Error(
      'Supabase chưa được khởi tạo.'
    );
  }

  const idNv =
    getLoggedInIdNv();

  if (!idNv) {
    throw new Error(
      'Không lấy được ma_nv hoặc id_nv của nhân viên đang đăng nhập.'
    );
  }

  const {
    data,
    error
  } =
    await sb
      .from(TABLE_NHAN_VIEN)
      .select(
        'id_nv, ma_nv, ten_nv'
      )
      .eq(
        'id_nv',
        idNv
      )
      .limit(1);

  if (error) {
    throw error;
  }

  const nhanVien =
    Array.isArray(data) && data.length
      ? data[0]
      : null;

  const maNv =
    String(
      nhanVien?.ma_nv || ''
    ).trim();

  if (!maNv) {
    throw new Error(
      'Không tìm thấy ma_nv trong kv_nhan_vien theo id_nv = ' +
      idNv
    );
  }

  loggedInMaNvCache = maNv;

  console.log(
    '[NHÂN VIÊN ĐĂNG NHẬP - FALLBACK ID_NV]',
    {
      id_nv: idNv,
      ma_nv: maNv,
      ten_nv:
        String(
          nhanVien?.ten_nv || ''
        ).trim()
    }
  );

  return maNv;

}


/* =========================================================
   QUYỀN LOAD TẤT CẢ NHÂN VIÊN
   Trang cha truyền:
   ?ma_nv=NV001&duoc_xem=true|false

   true  = load tất cả nhân viên
   false = chỉ load đúng ma_nv tra từ kv_nhan_vien theo id_nv đăng nhập
========================================================= */

function getDuocXemFromUrl() {

  try {

    const params =
      new URLSearchParams(
        window.location.search
      );

    const value =
      String(
        params.get('duoc_xem') || ''
      )
      .trim()
      .toLowerCase();

    return (
      value === 'true' ||
      value === '1' ||
      value === 't' ||
      value === 'yes'
    );

  } catch (e) {

    return false;

  }

}


/* =========================================================
   TẢI DỮ LIỆU
========================================================= */

async function loadData() {

  try {

    setStatus(
      'Đang tải dữ liệu...'
    );


    document
      .getElementById('tbody')
      .innerHTML =
        `
        <tr>
          <td
            colspan="7"
            class="empty"
          >
            Đang tải dữ liệu...
          </td>
        </tr>
        `;


    /*
      Lấy thêm:
      - ten_khachhang
      - ten_nhanvien

      ma_nv vẫn được lấy,
      nhưng KHÔNG HIỂN THỊ ra bảng.

      ma_nv cần giữ lại để xử lý bên trong.
    */

    const duocXemTatCa =
      getDuocXemFromUrl();

    /*
      Chỉ cần tìm ma_nv khi là NHÂN VIÊN RIÊNG.
      Người duoc_xem=true không cần phụ thuộc id_nv / ma_nv để load danh sách.
    */
    let loggedInMaNv = '';
    let loggedInIdNv = '';

    if (!duocXemTatCa) {

      loggedInIdNv =
        String(
          getLoggedInIdNv() || ''
        ).trim();

      loggedInMaNv =
        await getLoggedInMaNv();

      if (!loggedInMaNv) {
        throw new Error(
          'Không lấy được ma_nv theo id_nv của nhân viên đăng nhập.'
        );
      }
    }

    let dataQuery =
      sb
        .from(TABLE_NAME)
        .select(`
          ma_kh,
          ma_nv,
          ten_kh,
          zalo_name,
          alias_name,
          ten_nv,
          uid_from,
          conversation_id,
          reminderid,
          check,
          trang_thai
        `)
        .not(
          'conversation_id',
          'is',
          null
        );

    /*
      QUY TẮC:
      ---------------------------------------------------
      duoc_xem=true
        => LOAD TẤT CẢ, không lọc ma_nv.

      duoc_xem=false
        => id_nv đăng nhập
           -> kv_nhan_vien.id_nv
           -> lấy kv_nhan_vien.ma_nv
           -> chỉ load dòng của nhân viên đó.

      Để tương thích dữ liệu cũ:
      ma_nv trong bảng gửi tin có thể đang lưu:
        - ma_nv chuẩn
        - hoặc id_nv

      Vì vậy lọc theo CẢ HAI giá trị.
    */
    if (!duocXemTatCa) {

      const maNvFilterValues =
        Array.from(
          new Set(
            [
              String(loggedInMaNv || '').trim(),
              String(loggedInIdNv || '').trim()
            ].filter(Boolean)
          )
        );

      if (!maNvFilterValues.length) {
        throw new Error(
          'Không xác định được nhân viên để lọc.'
        );
      }

      dataQuery =
        dataQuery.in(
          'ma_nv',
          maNvFilterValues
        );

      console.log(
        '[GUI_TIN - NHÂN VIÊN RIÊNG]',
        {
          id_nv_dang_nhap: loggedInIdNv,
          ma_nv_tra_tu_kv_nhan_vien: loggedInMaNv,
          gia_tri_loc_ma_nv: maNvFilterValues
        }
      );
    }

    dataQuery =
      dataQuery.order(
        'conversation_id',
        {
          ascending: false
        }
      );

    console.log('[GUI_TIN - LOAD]', {
      id_nv: loggedInIdNv || '',
      ma_nv: loggedInMaNv || '',
      duoc_xem: duocXemTatCa,
      che_do: duocXemTatCa
        ? 'LOAD_TAT_CA'
        : 'LOC_NHAN_VIEN_RIENG'
    });

    const {
      data,
      error
    } =
      await dataQuery;


    if (error) {

      throw error;

    }


    /*
      Lọc thêm trường hợp
      conversation_id = ""
    */

    /*
      Nếu ten_nv trong bảng gửi tin đang NULL/rỗng,
      đọc lại kv_nhan_vien theo ma_nv để bổ sung tên nhân viên.
    */
    const validData = (data || []).filter(r => {
      return (
        r.conversation_id !== null &&
        r.conversation_id !== undefined &&
        String(r.conversation_id).trim() !== ''
      );
    });

    const maNvList = Array.from(
      new Set(
        validData
          .map(r => String(r.ma_nv || '').trim())
          .filter(Boolean)
      )
    );

    const tenNvMap = new Map();

    if (maNvList.length > 0) {
      const { data: nvData, error: nvError } = await sb
        .from(TABLE_NHAN_VIEN)
        .select('ma_nv, ten_nv')
        .in('ma_nv', maNvList);

      if (nvError) {
        console.warn('[LOAD TEN_NV WARNING]', nvError);
      } else {
        (nvData || []).forEach(nv => {
          tenNvMap.set(
            String(nv.ma_nv || '').trim(),
            String(nv.ten_nv || '').trim()
          );
        });
      }
    }

    rows = validData.map(r => {
      const maNv = String(r.ma_nv || '').trim();
      const tenNvTrongBangGuiTin = String(r.ten_nv || '').trim();

      return {
        ...r,
        ten_nv: tenNvTrongBangGuiTin || tenNvMap.get(maNv) || ''
      };
    });


    document
      .getElementById('validCount')
      .textContent =
        rows.length;


    renderTable();


    setStatus(
      'Đã tải ' +
      rows.length +
      ' khách hợp lệ.'
    );

  }

  catch (err) {

    console.error(
      '[LOAD DATA ERROR]',
      err
    );


    rows = [];


    document
      .getElementById('validCount')
      .textContent =
        '0';


    document
      .getElementById('tbody')
      .innerHTML =
        `
        <tr>
          <td
            colspan="7"
            class="empty"
          >
            Không tải được dữ liệu
          </td>
        </tr>
        `;


    setStatus(
      'Lỗi tải dữ liệu: ' +
      (
        err.message ||
        err
      )
    );

  }

}


/* =========================================================
   HIỂN THỊ BẢNG
========================================================= */


async function updateRowCheck(conversationId, checked, checkboxEl) {
  const id = String(conversationId ?? '').trim();

  if (!id || !sb) {
    if (checkboxEl) {
      checkboxEl.checked = !checked;
    }
    return;
  }

  const valueText = checkboxEl
    ?.closest('.check-cell')
    ?.querySelector('.check-value');

  if (checkboxEl) {
    checkboxEl.disabled = true;
  }

  try {
    const { error } = await sb
      .from(TABLE_NAME)
      .update({
        check: checked === true
      })
      .eq('conversation_id', id);

    if (error) {
      throw error;
    }

    const row = rows.find(r =>
      String(r.conversation_id ?? '').trim() === id
    );

    if (row) {
      row.check = checked === true;
    }

    if (valueText) {
      valueText.textContent = checked ? 'true' : 'false';
    }

  } catch (err) {
    console.error('[UPDATE CHECK ERROR]', err);

    if (checkboxEl) {
      checkboxEl.checked = !checked;
    }

    if (valueText) {
      valueText.textContent = !checked ? 'true' : 'false';
    }

    alert(
      'Không cập nhật được Check: ' +
      (err?.message || err)
    );

  } finally {
    if (checkboxEl) {
      checkboxEl.disabled = false;
    }
  }
}


function renderTable() {

  const tbody =
    document.getElementById('tbody');


  if (!rows.length) {

    tbody.innerHTML =
      `
      <tr>
        <td
          colspan="7"
          class="empty"
        >
          Không có khách hợp lệ
        </td>
      </tr>
      `;

    return;

  }


  tbody.innerHTML =
    rows.map(
      (r, i) => `

        <tr>

          <td>
            ${i + 1}
          </td>

          <td>
            ${escapeHtml(
              r.ma_kh ?? ''
            )}
          </td>

          <td>
            ${escapeHtml(
              r.zalo_name ?? ''
            )}
          </td>

          <td>
            ${escapeHtml(
              r.ten_nv ?? ''
            )}
          </td>

          <td>
            ${escapeHtml(
              r.alias_name ?? ''
            )}
          </td>

          <td class="check-cell">
            <input
              type="checkbox"
              class="row-check"
              ${r.check === true ? 'checked' : ''}
              onchange="updateRowCheck(
                '${escapeHtml(String(r.conversation_id ?? ''))}',
                this.checked,
                this
              )"
            />
            <span class="check-value">
              ${r.check === true ? 'true' : 'false'}
            </span>
          </td>

          <td>
            <span class="cmd ${
              String(r.trang_thai || '').trim().toLowerCase() === 'đang chạy'
                ? 'running'
                : ''
            }">
              ${escapeHtml(
                String(r.trang_thai || '').trim() || 'Chưa chạy'
              )}
            </span>
          </td>

        </tr>

      `
    ).join('');

}


/* =========================================================
   CHỐNG HTML
========================================================= */

function escapeHtml(value) {

  return String(value)

    .replaceAll(
      '&',
      '&amp;'
    )

    .replaceAll(
      '<',
      '&lt;'
    )

    .replaceAll(
      '>',
      '&gt;'
    )

    .replaceAll(
      '"',
      '&quot;'
    )

    .replaceAll(
      "'",
      '&#039;'
    );

}



/* =========================================================
   NỘI DUNG / FILE / THỜI GIAN GỬI
========================================================= */

function insertMessageVariable(variableText) {
  const textarea = document.getElementById('messageText');
  if (!textarea) return;

  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;

  textarea.value =
    textarea.value.slice(0, start) +
    variableText +
    textarea.value.slice(end);

  const nextPos = start + variableText.length;
  textarea.focus();
  textarea.setSelectionRange(nextPos, nextPos);
}

function getDelayConfigFromForm() {
  const min = Number(document.getElementById('delayMin')?.value || 50);
  const max = Number(document.getElementById('delayMax')?.value || 100);

  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || max < 1) {
    throw new Error('Thời gian chờ phải lớn hơn 0.');
  }

  if (min > max) {
    throw new Error('Thời gian "Từ" không được lớn hơn thời gian "Đến".');
  }

  return {
    mode: 'random',
    fixed_seconds: null,
    min_seconds: Math.floor(min),
    max_seconds: Math.floor(max)
  };
}

function getSendWindowFromForm() {
  const from = String(
    document.getElementById('sendTimeFrom')?.value || '09:00'
  ).trim();

  const to = String(
    document.getElementById('sendTimeTo')?.value || '20:00'
  ).trim();

  const hmPattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

  if (!hmPattern.test(from) || !hmPattern.test(to)) {
    throw new Error('Thời gian gửi phải đúng định dạng HH:mm.');
  }

  if (from === to) {
    throw new Error('Thời gian gửi "Từ" và "Đến" không được giống nhau.');
  }

  const [fromHour, fromMinute] = from.split(':').map(Number);
  const [toHour, toMinute] = to.split(':').map(Number);

  const fromTotal = fromHour * 60 + fromMinute;
  const toTotal = toHour * 60 + toMinute;

  if (fromTotal > toTotal) {
    throw new Error('Thời gian gửi "Từ" không được lớn hơn thời gian gửi "Đến".');
  }

  return {
    gio_gui_tu: from,
    gio_gui_den: to
  };
}


function getGioHenFromForm() {
  const loaiGui = getLoaiGuiFromForm();

  if (loaiGui !== 'nhachen') {
    return '';
  }

  const value = String(
    document.getElementById('reminderDateTime')?.value || ''
  ).trim();

  if (!value) {
    throw new Error('Bạn đã chọn Nhắc hẹn nhưng chưa chọn giờ hẹn.');
  }

  // Chỉ giờ Nhắc hẹn được gắn múi giờ Việt Nam UTC+7.
  // datetime-local trả dạng: 2026-08-22T15:30
  // Webhook nhận: 2026-08-22T15:30:00+07:00
  return value + ':00+07:00';
}

function updateReminderTimeVisibility() {
  const wrap = document.getElementById('reminderTimeWrap');
  const reminder = document.getElementById('sendTypeReminder');

  if (!wrap || !reminder) return;

  // Chỉ hiện giờ hẹn khi chọn đúng "Nhắc hẹn".
  wrap.classList.toggle('show', reminder.checked === true);
}

function getLoaiGuiFromForm() {
  const normal = document.getElementById('sendTypeNormal');
  const reminder = document.getElementById('sendTypeReminder');
  const deleteReminder = document.getElementById('sendTypeDeleteReminder');
  const debtNotice = document.getElementById('sendTypeDebtNotice');

  if (normal?.checked) {
    return 'guithuong';
  }

  if (reminder?.checked) {
    return 'nhachen';
  }

  if (deleteReminder?.checked) {
    return 'xoanhachen';
  }

  if (debtNotice?.checked) {
    return 'thongbaocongno';
  }

  // Nếu tất cả đều bỏ chọn thì quay về Gửi thường.
  if (normal) normal.checked = true;
  return 'guithuong';
}

function getLoiNhacFromForm() {
  const deleteReminder = document.getElementById('sendTypeDeleteReminder');

  // Theo yêu cầu:
  // khi chọn "Xóa nhắc hẹn" webhook nhận:
  // loinhac = xoanhachen
  return deleteReminder?.checked ? 'xoanhachen' : '';
}

function validateRunForm() {
  const loaiGui = getLoaiGuiFromForm();

  const noiDung = String(
    document.getElementById('messageText')?.value || ''
  ).trim();

  // Gửi thường, Nhắc hẹn và Thông báo công nợ bắt buộc phải có nội dung.
  // Riêng Xóa nhắc hẹn không cần nội dung.
  if (
    (
      loaiGui === 'guithuong' ||
      loaiGui === 'nhachen' ||
      loaiGui === 'thongbaocongno'
    ) &&
    !noiDung
  ) {
    const message =
      loaiGui === 'nhachen'
        ? 'Bạn đã chọn Nhắc hẹn nhưng chưa nhập nội dung.'
        : loaiGui === 'thongbaocongno'
          ? 'Bạn đã chọn Thông báo công nợ nhưng chưa nhập nội dung.'
          : 'Bạn đã chọn Gửi thường nhưng chưa nhập nội dung.';

    alert(message);

    const textarea = document.getElementById('messageText');
    if (textarea) {
      textarea.focus();
    }

    throw new Error(message);
  }

  // Nếu là Nhắc hẹn thì tiếp tục bắt buộc phải có giờ hẹn.
  // getGioHenFromForm() sẽ tự báo lỗi nếu chưa chọn.
  if (loaiGui === 'nhachen') {
    getGioHenFromForm();
  }

  return true;
}

function bindSendTypeEvents() {
  const normal = document.getElementById('sendTypeNormal');
  const reminder = document.getElementById('sendTypeReminder');
  const deleteReminder = document.getElementById('sendTypeDeleteReminder');
  const debtNotice = document.getElementById('sendTypeDebtNotice');

  if (!normal || !reminder || !deleteReminder || !debtNotice) return;

  const sendTypes = [normal, reminder, deleteReminder, debtNotice];

  // Mặc định Gửi thường.
  if (!sendTypes.some(input => input.checked)) {
    normal.checked = true;
  }

  sendTypes.forEach(input => {
    input.addEventListener('change', function () {
      if (this.checked) {
        sendTypes.forEach(other => {
          if (other !== this) other.checked = false;
        });
      } else if (!sendTypes.some(other => other.checked)) {
        normal.checked = true;
      }

      updateReminderTimeVisibility();
    });
  });

  updateReminderTimeVisibility();
}


function bindComposerToggle() {
  const messageCard = document.getElementById('messageCard');
  const toggleBtn = document.getElementById('toggleComposerBtn');
  const toggleText = document.getElementById('toggleComposerText');
  const toggleArrow = document.getElementById('toggleComposerArrow');

  if (!messageCard || !toggleBtn) return;

  function setCollapsed(collapsed) {
    messageCard.classList.toggle('collapsed', collapsed);
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));

    if (toggleText) {
      toggleText.textContent = collapsed ? 'Mở rộng' : 'Thu gọn';
    }

    if (toggleArrow) {
      toggleArrow.textContent = collapsed ? '▸' : '▾';
    }
  }

  toggleBtn.addEventListener('click', function () {
    setCollapsed(!messageCard.classList.contains('collapsed'));
  });

  setCollapsed(false);
}



let messageCaretStart = 0;
let messageCaretEnd = 0;

function saveMessageCaret() {
  const textarea = document.getElementById('messageText');
  if (!textarea) return;

  messageCaretStart =
    textarea.selectionStart ?? textarea.value.length;

  messageCaretEnd =
    textarea.selectionEnd ?? messageCaretStart;
}

function insertAtSavedCaret(textToInsert) {
  const textarea = document.getElementById('messageText');
  if (!textarea) return;

  const start =
    Number.isInteger(messageCaretStart)
      ? messageCaretStart
      : textarea.value.length;

  const end =
    Number.isInteger(messageCaretEnd)
      ? messageCaretEnd
      : start;

  textarea.value =
    textarea.value.slice(0, start) +
    textToInsert +
    textarea.value.slice(end);

  const nextPos =
    start + textToInsert.length;

  textarea.focus();
  textarea.setSelectionRange(
    nextPos,
    nextPos
  );

  messageCaretStart = nextPos;
  messageCaretEnd = nextPos;

  textarea.dispatchEvent(
    new Event(
      'input',
      { bubbles: true }
    )
  );
}

function bindComposerEvents() {
  const messageTextarea = document.getElementById('messageText');

  if (messageTextarea) {
    ['click', 'keyup', 'select', 'input', 'focus'].forEach(eventName => {
      messageTextarea.addEventListener(eventName, saveMessageCaret);
    });

    saveMessageCaret();
  }

  document.querySelectorAll('.var-btn').forEach(btn => {
    btn.addEventListener('click', function () {
      insertMessageVariable(this.dataset.var || '');
    });
  });

  const emojiTrigger = document.getElementById('emojiTrigger');
  const emojiPicker = document.getElementById('emojiPicker');
  const emojiTriggerIcon = document.getElementById('emojiTriggerIcon');
  const emojiHiddenInput = document.getElementById('messageIcon');
  const selectedEmojiText = document.getElementById('selectedEmojiText');
  const emojiClear = document.getElementById('emojiClear');

  function closeEmojiPicker() {
    if (!emojiPicker || !emojiTrigger) return;
    emojiPicker.hidden = true;
    emojiTrigger.setAttribute('aria-expanded', 'false');
  }

  function openEmojiPicker() {
    if (!emojiPicker || !emojiTrigger) return;
    emojiPicker.hidden = false;
    emojiTrigger.setAttribute('aria-expanded', 'true');
  }

  emojiTrigger?.addEventListener('mousedown', function () {
    saveMessageCaret();
  });

  emojiTrigger?.addEventListener('click', function (event) {
    event.stopPropagation();

    if (emojiPicker?.hidden) {
      openEmojiPicker();
    } else {
      closeEmojiPicker();
    }
  });

  document.querySelectorAll('.emoji-btn').forEach(btn => {
    btn.addEventListener('mousedown', function (event) {
      event.preventDefault();
    });

    btn.addEventListener('click', function (event) {
      event.stopPropagation();

      const emoji = this.dataset.emoji || '';

      document.querySelectorAll('.emoji-btn').forEach(x => {
        x.classList.remove('selected');
      });

      this.classList.add('selected');

      if (emojiHiddenInput) {
        emojiHiddenInput.value = emoji;
      }

      if (emojiTriggerIcon) {
        emojiTriggerIcon.textContent = emoji || '😊';
      }

      if (selectedEmojiText) {
        selectedEmojiText.textContent = emoji
          ? 'Đã chèn: ' + emoji
          : 'Chưa chọn icon';
      }

      // Chèn emoji đúng vị trí con trỏ nhấp nháy trong ô nội dung.
      insertAtSavedCaret(emoji);

      closeEmojiPicker();
    });
  });

  emojiClear?.addEventListener('click', function (event) {
    event.stopPropagation();

    document.querySelectorAll('.emoji-btn').forEach(x => {
      x.classList.remove('selected');
    });

    if (emojiHiddenInput) {
      emojiHiddenInput.value = '';
    }

    if (emojiTriggerIcon) {
      emojiTriggerIcon.textContent = '😊';
    }

    if (selectedEmojiText) {
      selectedEmojiText.textContent = 'Chưa chọn icon';
    }

    closeEmojiPicker();
  });

  document.addEventListener('click', function (event) {
    if (!event.target.closest('.emoji-trigger-wrap')) {
      closeEmojiPicker();
    }
  });

  const imageFile = document.getElementById('imageFile');
  const videoFile = document.getElementById('videoFile');

  imageFile?.addEventListener('change', function () {
    const file = this.files?.[0];

    // Chỉ cho chọn 1 loại media tại một thời điểm.
    // Chọn ảnh thì bỏ video.
    if (file && videoFile) {
      videoFile.value = '';
      document.getElementById('videoFileInfo').textContent = 'Chưa chọn video';
    }

    document.getElementById('imageFileInfo').textContent =
      file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : 'Chưa chọn ảnh';
  });

  videoFile?.addEventListener('change', function () {
    const file = this.files?.[0];

    // Chỉ cho chọn 1 loại media tại một thời điểm.
    // Chọn video thì bỏ ảnh.
    if (file && imageFile) {
      imageFile.value = '';
      document.getElementById('imageFileInfo').textContent = 'Chưa chọn ảnh';
    }

    document.getElementById('videoFileInfo').textContent =
      file ? `${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)` : 'Chưa chọn video';
  });
}


/* =========================================================
   GỬI WEBHOOK CHẠY
========================================================= */

async function sendRunWebhook() {

  const maNv =
    await getLoggedInMaNv();

  const idNv =
    String(
      getLoggedInIdNv() || ''
    ).trim();


  if (!maNv) {

    throw new Error(
      'Không lấy được ma_nv của nhân viên đang đăng nhập.'
    );

  }


  /*
    LẤY NỘI DUNG + FILE + THỜI GIAN TỪ FORM
  */

  const noiDung =
    String(
      document.getElementById('messageText')?.value || ''
    ).trim();

  const icon =
    String(
      document.getElementById('messageIcon')?.value || ''
    ).trim();

  const imageFile =
    document.getElementById('imageFile')?.files?.[0] || null;

  const videoFile =
    document.getElementById('videoFile')?.files?.[0] || null;

  // Loại dữ liệu gửi ra webhook:
  // text  = không có ảnh/video
  // image = có ảnh
  // video = có video
  const loaiGuiWebhook =
    videoFile ? 'video' :
    imageFile ? 'image' :
    'text';

  const delayConfig =
    getDelayConfigFromForm();

  const sendWindow =
    getSendWindowFromForm();

  const loaiGui =
    getLoaiGuiFromForm();

  const loiNhac =
    getLoiNhacFromForm();

  const gioHen =
    getGioHenFromForm();

  // Phòng thủ thêm: các chế độ gửi nội dung không được để trống.
  if (
    (
      loaiGui === 'guithuong' ||
      loaiGui === 'nhachen' ||
      loaiGui === 'thongbaocongno'
    ) &&
    !noiDung
  ) {
    throw new Error(
      loaiGui === 'nhachen'
        ? 'Bạn đã chọn Nhắc hẹn nhưng chưa nhập nội dung.'
        : loaiGui === 'thongbaocongno'
          ? 'Bạn đã chọn Thông báo công nợ nhưng chưa nhập nội dung.'
          : 'Bạn đã chọn Gửi thường nhưng chưa nhập nội dung.'
    );
  }

  if (!currentRunId) {
    currentRunId =
      (window.crypto && typeof window.crypto.randomUUID === 'function')
        ? window.crypto.randomUUID()
        : ('run_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9));
  }

  /*
    PAYLOAD TEXT:
    n8n nhận body.payload là chuỗi JSON.
    Parse trong n8n bằng:
      $json.body
  */
  /*
    MULTIPART/FORM-DATA
    - Không convert ảnh/video sang Base64.
    - Browser tự đặt Content-Type + boundary.
    - n8n nhận file trong binary với field chung:
        $binary.data
      Nếu gửi đồng thời nhiều file cùng tên field "data",
      n8n có thể đánh số field tiếp theo tùy cách Webhook parse multipart.
  */
  const formData = new FormData();

  /*
    KHÔNG CÒN payload.
    Tất cả field được gửi thẳng vào body webhook.
  */

  formData.append('action', 'run');
  formData.append('nguon', 'auto_tinnhan');
  // ma_nv dùng giá trị tương thích luồng cũ từ getLoggedInMaNv()
  formData.append('ma_nv', maNv);
  formData.append('id_nv', idNv);

  formData.append('run_id', currentRunId);
  formData.append('so_khach_hop_le', String(rows.length));

  // conversation_id gửi trực tiếp, KHÔNG có dấu []
  // Nếu đang có 1 khách hợp lệ thì n8n sẽ nhận ví dụ: 13546
  const conversationId =
    rows.find(r =>
      r.conversation_id !== null &&
      r.conversation_id !== undefined &&
      String(r.conversation_id).trim() !== ''
    )?.conversation_id ?? '';

  formData.append('conversation_id', String(conversationId));

  // ID nhắc hẹn - dùng tên cột mới reminderid
  const reminderid =
    rows.find(r =>
      String(r.conversation_id ?? '').trim() === String(conversationId ?? '').trim()
    )?.reminderid ?? '';

  formData.append('reminderid', String(reminderid));

  // Loại tin nhắn Chatwoot
  formData.append('message_type', 'outgoing');

  // LOẠI GỬI WEBHOOK:
  // - Gửi thường:
  //     + có video  => video
  //     + có ảnh    => image
  //     + không media => text
  // - Nhắc hẹn         => nhachen
  // - Xóa nhắc hẹn     => xoanhachen
  // - Thông báo công nợ => thongbaocongno
  const loaiGuiGuiWebhook =
    loaiGui === 'guithuong'
      ? loaiGuiWebhook
      : loaiGui;

  formData.append('loaigui', loaiGuiGuiWebhook);

  // Chế độ nghiệp vụ:
  // guithuong | nhachen | xoanhachen | thongbaocongno
  formData.append('che_do_gui', loaiGui);

  // Khi chọn "Xóa nhắc hẹn":
  // n8n nhận body.loinhac = "xoanhachen"
  formData.append('loinhac', loiNhac);

  // Giờ hẹn: chỉ có giá trị khi che_do_gui = nhachen
  formData.append('gio_hen', gioHen);

  formData.append('noi_dung', noiDung);
  formData.append('icon', icon);

  formData.append(
    'delay_mode',
    String(delayConfig.mode ?? 'random')
  );

  formData.append(
    'fixed_seconds',
    delayConfig.fixed_seconds == null
      ? ''
      : String(delayConfig.fixed_seconds)
  );

  formData.append(
    'min_seconds',
    String(delayConfig.min_seconds)
  );

  formData.append(
    'max_seconds',
    String(delayConfig.max_seconds)
  );

  // Khung giờ được phép gửi - n8n nhận trực tiếp trong body webhook
  formData.append(
    'gio_gui_tu',
    sendWindow.gio_gui_tu
  );

  formData.append(
    'gio_gui_den',
    sendWindow.gio_gui_den
  );

  // Chuỗi hiển thị tiện dùng/debug trong n8n
  formData.append(
    'khung_gio_gui',
    sendWindow.gio_gui_tu + ' - ' + sendWindow.gio_gui_den
  );

  // Ảnh giữ nguyên field multipart tên "data".
  if (imageFile) {
    formData.append('data', imageFile, imageFile.name);
  }

  // Video gửi theo cách đã test thành công:
  // field multipart tên "video" => n8n nhận tại binary.video
  if (videoFile) {
    formData.append('video', videoFile, videoFile.name);
  }

  const bodyDebug = {
    action: 'run',
    nguon: 'auto_tinnhan',
    ma_nv: maNv,
    id_nv: idNv,
    run_id: currentRunId,
    so_khach_hop_le: rows.length,
    conversation_id: String(conversationId),
    message_type: 'outgoing',
    loaigui: loaiGuiGuiWebhook,
    che_do_gui: loaiGui,
    loinhac: loiNhac,
    gio_hen: gioHen,
    noi_dung: noiDung,
    icon: icon,
    delay_mode: delayConfig.mode,
    fixed_seconds: delayConfig.fixed_seconds,
    min_seconds: delayConfig.min_seconds,
    max_seconds: delayConfig.max_seconds,
    gio_gui_tu: sendWindow.gio_gui_tu,
    gio_gui_den: sendWindow.gio_gui_den,
    khung_gio_gui: sendWindow.gio_gui_tu + ' - ' + sendWindow.gio_gui_den,
    data_anh: imageFile
      ? {
          field: 'data',
          name: imageFile.name,
          type: imageFile.type,
          size: imageFile.size
        }
      : null,

    data_video: videoFile
      ? {
          field: 'video',
          binary_key: 'video',
          name: videoFile.name,
          type: videoFile.type,
          size: videoFile.size
        }
      : null
  };

  console.log(
    '[GUITIN_AUTOZALO] URL:',
    WEBHOOK_URL
  );


  console.log(
    '[GUITIN_AUTOZALO] MULTIPART:',
    bodyDebug
  );


  /*
    CHỈ RIÊNG VIDEO:
    dùng XMLHttpRequest + FormData giống upload-drive
    đã test nhận binary.video thành công.

    Không có video:
    giữ nguyên fetch cũ.
  */
  if (videoFile) {
    return await new Promise((resolve, reject) => {
      const xhr =
        new XMLHttpRequest();

      xhr.open(
        'POST',
        WEBHOOK_URL,
        true
      );

      xhr.timeout =
        120000;

      xhr.upload.onprogress =
        function (event) {
          if (event.lengthComputable) {
            const percent =
              Math.round(
                (event.loaded / event.total) * 100
              );

            setStatus(
              'Đang gửi video tới n8n: ' +
              percent +
              '%'
            );
          }
        };

      xhr.onload =
        function () {
          const responseText =
            xhr.responseText || '';

          console.log(
            '[GUITIN_AUTOZALO VIDEO] RESPONSE:',
            xhr.status,
            responseText
          );

          if (
            xhr.status >= 200 &&
            xhr.status < 300
          ) {
            resolve({
              ok: true,
              status: xhr.status,
              responseText
            });
            return;
          }

          reject(
            new Error(
              'Webhook lỗi HTTP ' +
              xhr.status +
              (
                responseText
                  ? ': ' + responseText
                  : ''
              )
            )
          );
        };

      xhr.onerror =
        function () {
          reject(
            new Error(
              'Không kết nối được webhook guitin_autozalo khi gửi video.'
            )
          );
        };

      xhr.ontimeout =
        function () {
          reject(
            new Error(
              'Gửi video quá 120 giây chưa nhận được phản hồi.'
            )
          );
        };

      /*
        Không tự set Content-Type.
        Browser tự tạo multipart/form-data + boundary.
      */
      xhr.send(
        formData
      );
    });
  }

  // KHÔNG CÓ VIDEO: GIỮ NGUYÊN LUỒNG FETCH CŨ.
  const response =
    await fetch(
      WEBHOOK_URL,
      {
        method: 'POST',

        /*
          KHÔNG tự set Content-Type ở đây.
          Browser sẽ tự tạo:
          multipart/form-data; boundary=...
        */
        body: formData
      }
    );


  /*
    Lấy response n8n để debug
  */

  let responseText = '';

  try {

    responseText =
      await response.text();

  } catch (e) {}


  console.log(
    '[GUITIN_AUTOZALO] RESPONSE:',
    response.status,
    responseText
  );


  if (!response.ok) {

    throw new Error(
      'Webhook lỗi HTTP ' +
      response.status +
      (
        responseText
          ? ': ' + responseText
          : ''
      )
    );

  }


  return {
    ok: true,
    status: response.status,
    responseText
  };

}


function setRunButtonRunning(running) {
  const btn = document.getElementById('btnRun');
  if (!btn) return;

  if (running) {
    btn.disabled = true;
    btn.innerHTML = '<span class="run-spinner"></span>Đang chạy';
  } else {
    btn.disabled = false;
    btn.textContent = '▶ Chạy';
  }
}

function markAllRowsRunningLocal() {
  rows.forEach(function (row) {
    row.trang_thai = 'Đang chạy';
  });

  renderTable();
}


/* =========================================================
   NÚT CHẠY
========================================================= */

async function startRun() {

  if (isRunning) {

    return;

  }


  if (!rows.length) {

    alert(
      'Không có khách hợp lệ để chạy.'
    );

    return;

  }


  /*
    Kiểm tra ma_nv trước khi chạy
  */

  const maNv =
    await getLoggedInMaNv();


  if (!maNv) {

    alert(
      'Không lấy được mã nhân viên đang đăng nhập.'
    );

    return;

  }

  // Kiểm tra form TRƯỚC khi bật trạng thái "Đang chạy".
  // - Gửi thường: bắt buộc có nội dung
  // - Nhắc hẹn: bắt buộc có nội dung + giờ hẹn
  // - Xóa nhắc hẹn: không bắt buộc nội dung
  try {
    validateRunForm();
  } catch (validationError) {
    setRunButtonRunning(false);

    const btnStop = document.getElementById('btnStop');
    if (btnStop) {
      btnStop.disabled = true;
    }

    setStatus(validationError.message || String(validationError));
    return;
  }


  try {

    /*
      Khóa nút trong lúc gọi webhook
    */

    setRunButtonRunning(true);

    // Ngay khi bấm Chạy, tất cả dòng trên giao diện chuyển sang "Đang chạy".
    // Đây chỉ là trạng thái hiển thị cục bộ; n8n cập nhật Supabase tới đâu
    // thì Realtime sẽ thay đúng trạng thái từng dòng tới đó.
    markAllRowsRunningLocal();

    setStatus(
      'Đang gửi lệnh chạy tới n8n...'
    );


    /*
      GỬI WEBHOOK
    */

    await sendRunWebhook();


    /*
      Chỉ chuyển sang chạy
      nếu webhook thành công
    */

    isRunning = true;


    setRunButtonRunning(true);


    document
      .getElementById('btnStop')
      .disabled =
        false;


    renderTable();


    const delayConfig = getDelayConfigFromForm();
    const sendWindow = getSendWindowFromForm();
    const loaiGui = getLoaiGuiFromForm();
    const loiNhac = getLoiNhacFromForm();
    const gioHen = getGioHenFromForm();

    setStatus(
      'Đã gửi lệnh chạy ' +
      rows.length +
      ' khách. ' +
      'ma_nv: ' +
      maNv +
      ' | Loại gửi: ' +
      loaiGui +
      (loaiGui === 'nhachen' ? ' | Giờ hẹn: ' + gioHen : '') +
      (loiNhac === 'xoanhachen' ? ' | loinhac: xoanhachen' : '') +
      ' | Chờ ngẫu nhiên ' +
      delayConfig.min_seconds +
      ' - ' +
      delayConfig.max_seconds +
      ' giây.' +
      ' | Khung giờ gửi: ' +
      sendWindow.gio_gui_tu +
      ' - ' +
      sendWindow.gio_gui_den +
      '.'
    );

  }

  catch (err) {

    console.error(
      '[RUN ERROR]',
      err
    );


    isRunning = false;


    setRunButtonRunning(false);


    document
      .getElementById('btnStop')
      .disabled =
        true;


    renderTable();


    setStatus(
      'Lỗi chạy: ' +
      (
        err.message ||
        err
      )
    );


    alert(
      'Không chạy được.\n\n' +
      (
        err.message ||
        err
      )
    );

  }

}


/* =========================================================
   UPDATE STOP TRỰC TIẾP TỪ HTML
   - Tìm tất cả dòng trang_thai = NULL
   - Update toàn bộ các dòng đó thành "stop"
========================================================= */

async function markAllNullRowsStopFromHtml() {
  if (!sb) {
    throw new Error('Supabase chưa được khởi tạo.');
  }

  // Update TẤT CẢ dòng còn trang_thai = NULL thành "stop".
  // Các dòng đã "Đã gửi xong" hoặc trạng thái khác sẽ giữ nguyên.
  const { data: updatedRows, error: updateError } = await sb
    .from(TABLE_NAME)
    .update({
      trang_thai: 'stop'
    })
    .is('trang_thai', null)
    .not('conversation_id', 'is', null)
    .select('conversation_id, ma_kh, ten_kh, trang_thai');

  if (updateError) {
    throw updateError;
  }

  const count = Array.isArray(updatedRows) ? updatedRows.length : 0;

  console.log(
    '[STOP TỪ HTML] Đã update tất cả dòng NULL thành stop:',
    updatedRows
  );

  return {
    updated: count > 0,
    count: count,
    rows: updatedRows || [],
    reason: count > 0
      ? ''
      : 'Không còn dòng trang_thai NULL để đánh dấu stop.'
  };
}


/* =========================================================
   NÚT DỪNG
========================================================= */

async function stopRun() {

  if (!isRunning) {
    return;
  }

  const btnStop = document.getElementById('btnStop');
  const btnRun = document.getElementById('btnRun');

  try {
    btnStop.disabled = true;
    btnStop.textContent = 'Đang dừng...';

    setStatus('Đang đánh dấu dòng tiếp theo = stop trên Supabase...');

    // HTML tự update TẤT CẢ dòng còn trang_thai NULL thành stop.
    const stopResult = await markAllNullRowsStopFromHtml();

    isRunning = false;

    setRunButtonRunning(false);
    btnStop.disabled = true;
    btnStop.textContent = '■ Dừng';

    // Realtime sẽ tự cập nhật dòng stop.
    renderTable();

    setStatus(
      stopResult.updated
        ? '⛔ Đã DỪNG. Đã cập nhật ' + stopResult.count + ' dòng trang_thai NULL thành stop.'
        : '⛔ ' + stopResult.reason
    );

    currentRunId = null;

  } catch (err) {
    console.error('[STOP ERROR]', err);

    btnStop.disabled = false;
    btnStop.textContent = '■ Dừng';

    setStatus('Lỗi gửi lệnh dừng: ' + (err.message || err));

    alert(
      'Không gửi được lệnh dừng.\n\n' +
      (err.message || err)
    );
  }
}


/* =========================================================
   EVENT
========================================================= */

document
  .getElementById('btnReload')
  .addEventListener(
    'click',
    loadData
  );


document
  .getElementById('btnRun')
  .addEventListener(
    'click',
    startRun
  );


document
  .getElementById('btnStop')
  .addEventListener(
    'click',
    stopRun
  );


/* =========================================================
   KÉO / DI CHUYỂN FORM
========================================================= */

function enableDraggableForm() {
  const wrap = document.querySelector('.wrap');
  const handle = document.querySelector('.topbar');

  if (!wrap || !handle) return;

  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  handle.addEventListener('mousedown', function (event) {
    if (event.button !== 0) return;
    if (event.target.closest('button, input, select, textarea, a')) return;

    const rect = wrap.getBoundingClientRect();

    wrap.style.position = 'fixed';
    wrap.style.margin = '0';
    wrap.style.width = rect.width + 'px';
    wrap.style.maxWidth = 'calc(100vw - 12px)';
    wrap.style.left = rect.left + 'px';
    wrap.style.top = rect.top + 'px';
    wrap.style.zIndex = '9999';

    offsetX = event.clientX - rect.left;
    offsetY = event.clientY - rect.top;
    dragging = true;

    event.preventDefault();
  });

  document.addEventListener('mousemove', function (event) {
    if (!dragging) return;

    const maxLeft = Math.max(0, window.innerWidth - wrap.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - 60);

    const left = Math.min(Math.max(0, event.clientX - offsetX), maxLeft);
    const top = Math.min(Math.max(0, event.clientY - offsetY), maxTop);

    wrap.style.left = left + 'px';
    wrap.style.top = top + 'px';
  });

  document.addEventListener('mouseup', function () {
    dragging = false;
  });
}


/* =========================================================
   REALTIME TRẠNG THÁI + ALIAS_NAME TỪ SUPABASE
   Bảng kv_khachhang_nhanvien_guitin đã bật Realtime.
========================================================= */

let statusChannel = null;

function normalizeRealtimeKey(value) {
  return String(value ?? '').trim();
}

function isDoneStatus(value) {
  const s = String(value ?? '').trim().toLowerCase();

  return (
    s === 'đã gửi xong' ||
    s === 'da gui xong' ||
    s === 'da_gui_xong' ||
    s === 'hoàn thành' ||
    s === 'hoan thanh' ||
    s === 'hoan_thanh' ||
    s === 'completed' ||
    s === 'done' ||
    s === 'success' ||
    s === 'successful' ||
    s === 'xong'
  );
}

function applyRealtimeStatus(payload) {
  console.log('[REALTIME UPDATE]', payload);

  const newRow = payload?.new;
  if (!newRow) return;

  const conversationId = normalizeRealtimeKey(newRow.conversation_id);
  const maKh = normalizeRealtimeKey(newRow.ma_kh);

  let changed = false;

  rows.forEach(function (row) {
    const sameConversation =
      conversationId &&
      normalizeRealtimeKey(row.conversation_id) === conversationId;

    const sameMaKh =
      maKh &&
      normalizeRealtimeKey(row.ma_kh) === maKh;

    if (!sameConversation && !sameMaKh) {
      return;
    }

    // Cập nhật trạng thái theo Realtime
    const oldStatus = normalizeRealtimeKey(row.trang_thai);
    const newStatus = normalizeRealtimeKey(newRow.trang_thai);

    if (oldStatus !== newStatus) {
      row.trang_thai = newRow.trang_thai ?? '';
      changed = true;
    }

    // Cập nhật alias_name theo Realtime giống như trạng thái.
    // Chỉ cập nhật khi payload UPDATE có trường alias_name.
    if (Object.prototype.hasOwnProperty.call(newRow, 'alias_name')) {
      const oldAlias = normalizeRealtimeKey(row.alias_name);
      const newAlias = normalizeRealtimeKey(newRow.alias_name);

      if (oldAlias !== newAlias) {
        row.alias_name = newRow.alias_name ?? '';
        changed = true;
      }
    }

    // Cập nhật check theo Realtime.
    // Khi n8n / Supabase đổi check true/false thì checkbox trên HTML đổi ngay.
    if (Object.prototype.hasOwnProperty.call(newRow, 'check')) {
      const oldCheck = row.check === true;
      const newCheck = newRow.check === true;

      if (oldCheck !== newCheck) {
        row.check = newCheck;
        changed = true;
      }
    }
  });

  if (changed) {
    renderTable();
  }

  const doneCount = rows.filter(function (row) {
    return isDoneStatus(row.trang_thai);
  }).length;

  if (doneCount > 0) {
    setStatus(
      'Đã gửi xong ' +
      doneCount +
      '/' +
      rows.length +
      ' khách.'
    );
  }

  if (rows.length > 0 && doneCount === rows.length) {
    isRunning = false;

    const btnRun = document.getElementById('btnRun');
    const btnStop = document.getElementById('btnStop');

    setRunButtonRunning(false);
    if (btnStop) btnStop.disabled = true;

    setStatus('✅ Đã gửi xong ' + rows.length + '/' + rows.length + ' khách.');
  }
}

function subscribeTrangThaiRealtime() {
  if (!sb) return;

  if (statusChannel) {
    try {
      sb.removeChannel(statusChannel);
    } catch (e) {
      console.warn('[REALTIME REMOVE CHANNEL]', e);
    }
    statusChannel = null;
  }

  statusChannel = sb
    .channel('guitin_trang_thai_' + Date.now())
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: TABLE_NAME
      },
      applyRealtimeStatus
    )
    .subscribe(function (status, err) {
      console.log('[REALTIME SUBSCRIBE]', status, err || '');

      if (status === 'SUBSCRIBED') {
        console.log('✅ Đã kết nối Realtime:', TABLE_NAME);
      }

      if (
        status === 'CHANNEL_ERROR' ||
        status === 'TIMED_OUT'
      ) {
        console.error('❌ Realtime lỗi:', status, err || '');
        setStatus('Lỗi kết nối Realtime: ' + status);
      }
    });
}

window.addEventListener('beforeunload', function () {
  if (statusChannel && sb) {
    try {
      sb.removeChannel(statusChannel);
    } catch (e) {}
  }
});


/* =========================================================
   KHỞI TẠO
========================================================= */

(async () => {

  try {

    enableDraggableForm();
    bindComposerEvents();
    bindComposerToggle();
    bindSendTypeEvents();

    sb =
      await createSupabaseClient();


    const maNv =
      await getLoggedInMaNv();


    console.log(
      '[NHÂN VIÊN ĐĂNG NHẬP]',
      maNv
    );


    await loadData();

    subscribeTrangThaiRealtime();

  }

  catch (err) {

    console.error(
      '[INIT ERROR]',
      err
    );


    setStatus(
      'Lỗi khởi tạo: ' +
      (
        err.message ||
        err
      )
    );

  }

})();

