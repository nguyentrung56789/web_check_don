
    const LOGIN_STORAGE_KEY = "nv";
    function getConfiguredTableName(configName, fallbackTable) {
      try {
        if (typeof window.getConfig === "function") {
          const cfg = window.getConfig(configName);

          if (cfg && typeof cfg === "object" && cfg.table) {
            return cfg.table;
          }
        }
      } catch (error) {
        console.warn("Không lấy được cấu hình bảng:", configName, error);
      }

      return fallbackTable;
    }

    const TABLE_NHAN_VIEN = getConfiguredTableName("index", "kv_nhan_vien");

    // Bảng/view dùng để ĐỌC danh sách khách hàng trên giao diện.
    const TABLE_KHACH_HANG =
      getConfiguredTableName("kh", "sql_khachhang_nhanvien");

    // Bảng THẬT dùng cho UPDATE + SUPABASE REALTIME.
    // Không lấy qua getConfiguredTableName("kh", ...) vì config "kh"
    // có thể đang trỏ tới view sql_khachhang_nhanvien.
    const TABLE_KHACH_HANG_NHANVIEN =
      "kv_khachhang_nhanvien";

    const TABLE_KHACH_HANG_NHANVIEN_GUITIN = "kv_khachhang_nhanvien_guitin";
    const VIEW_HANG_HOA_THEO_KHACH = "sql_hanghoa_theokhach";
    const VIEW_PHAN_TICH_SALON = "sql_phantich_salon";
    const PRODUCT_DETAIL_MAX_ROWS = 500;
    const AUTO_TINNHAN_WEBHOOK_URL = "https://n8n.clawbot.io.vn/webhook/guitin_autozalo";

    let currentUser = getLoginUser();
    const COLUMN_VISIBILITY_STORAGE_KEY = "ds_khachhang_hidden_columns";
    const CUSTOMER_TABLE_COLUMNS = [
      { key: "avatar", label: "Avatar" },
      { key: "ma_kh", label: "Mã KH", required: true },
      { key: "ten_kh", label: "Tên Zalo", required: true },
      { key: "alias_name", label: "Alias name" },
      { key: "sdt", label: "Số điện thoại" },
      { key: "xung_ho", label: "Xưng hô" },
      { key: "cong_no", label: "Công nợ" },
      { key: "so_luong_guong_ghe", label: "Số lượng gương ghế" },
      { key: "mo_ta", label: "Mô tả" },
      { key: "chan_dung_kh", label: "Chân dung KH" },
      { key: "hoi_cham_soc", label: "Hỏi chăm sóc" },
      { key: "facebook", label: "Facebook" },
      { key: "ma_nv", label: "Nhân viên" },
      { key: "conversation_id", label: "conversation_id" },
      { key: "ngay_chat_cuoi", label: "Ngày" },
      { key: "reminderid", label: "reminderid" },
      { key: "gio_hen", label: "gio_hen" },
      { key: "action", label: "Thao tác", required: true }
    ];
    let hiddenColumns = [];
    let sortField = "";
    let sortDirection = "asc";
    let supabaseClient = null;
    let SUPABASE_REST_URL = "";
    let SUPABASE_REST_ANON = "";
    let customers = [];
    let customerProductCache = {};
    let openedProductMaKh = "";

    let currentPage = 1;
    let pageSize = 100;
    let totalRows = 0;
    let isLoadingCustomers = false;
    let staffRows = [];
    let activeStaffPicker = null;
    let pendingStaffChanges = {};
    let chatwootContext = null;
    let chatwootContextRaw = "";
    let chatwootFallbackConversationId = null;
    let chatwootFallbackContactId = null;
    let chatwootContextReadyResolvers = [];
    let currentZaloChatRow = null;
    let zaloAttachmentPreviewUrl = "";
    let selectedCustomerKeys = new Set();

    // Lưu luôn dữ liệu của các dòng đã chọn để lựa chọn được giữ qua nhiều trang.
    // Key giống selectedCustomerKeys, value là object customer đầy đủ.
    let selectedCustomerRowsMap = new Map();

    // false = hiển thị bình thường
    // true  = chỉ hiển thị TẤT CẢ các dòng đã chọn ở mọi trang
    let showSelectedOnly = false;

    // =========================
    // REALTIME KHÁCH HÀNG / ALIAS
    // =========================
    let customerRealtimeChannel = null;
    let customerRealtimeRefreshTimer = null;

    // Quyền lọc nhân viên của trang Chăm sóc khách hàng.
    // true  = được chọn/lọc nhiều nhân viên.
    // false = chỉ được xem khách của chính nhân viên đang đăng nhập.
    let duocLocTheoNhanVien = false;

    // Theo dõi việc tự nhảy tới dòng theo conversation_id Chatwoot
    let chatwootLocateTimer = null;
    let chatwootLocateBusy = false;
    let lastLocatedConversationId = null;

    const CHATWOOT_FETCH_INFO_EVENT = "chatwoot-dashboard-app:fetch-info";


    const userInfo = document.getElementById("userInfo");
    const logoutBtn = document.getElementById("logoutBtn");
    const searchInput = document.getElementById("searchInput");
    const searchBtn = document.getElementById("searchBtn");
    const refreshBtn = document.getElementById("refreshBtn");
    const runSelectedBtn = document.getElementById("runSelectedBtn");
    const selectedCountText = document.getElementById("selectedCountText");
    const selectAllRows = document.getElementById("selectAllRows");
    const columnToggleBtn = document.getElementById("columnToggleBtn");
    const columnToggleMenu = document.getElementById("columnToggleMenu");
    const customerBody = document.getElementById("customerBody");

    const firstPageBtn = document.getElementById("firstPageBtn");
    const prevPageBtn = document.getElementById("prevPageBtn");
    const nextPageBtn = document.getElementById("nextPageBtn");
    const lastPageBtn = document.getElementById("lastPageBtn");
    const pageInput = document.getElementById("pageInput");
    const pageSizeSelect = document.getElementById("pageSizeSelect");
    const pageInfo = document.getElementById("pageInfo");

    const staffDropdownBtn = document.getElementById("staffDropdownBtn");
    const staffDropdownMenu = document.getElementById("staffDropdownMenu");

    const floatingSaveBar = document.getElementById("floatingSaveBar");
    const changedCountText = document.getElementById("changedCountText");
    const saveMessage = document.getElementById("saveMessage");
    const saveStaffBtn = document.getElementById("saveStaffBtn");
    const noticeBox = document.getElementById("noticeBox");
    const zaloChatPopover = document.getElementById("zaloChatPopover");
    const zaloChatTitle = document.getElementById("zaloChatTitle");
    const zaloSenderInfo = document.getElementById("zaloSenderInfo");
    const zaloSenderChooser = document.getElementById("zaloSenderChooser");
    const zaloChatText = document.getElementById("zaloChatText");
    const zaloChatCloseBtn = document.getElementById("zaloChatCloseBtn");
    const zaloChatSendBtn = document.getElementById("zaloChatSendBtn");
    const zaloAttachmentInput = document.getElementById("zaloAttachmentInput");
    const zaloAttachmentName = document.getElementById("zaloAttachmentName");
    const zaloAttachmentPreview = document.getElementById("zaloAttachmentPreview");
    const zaloAttachmentRemoveBtn = document.getElementById("zaloAttachmentRemoveBtn");

    function getStaffOptions() {
      return document.querySelectorAll(".staff-option");
    }

    function normalizePermissionText(value) {
      return String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase();
    }

    function findCurrentStaffForPermission() {
      const idNvLogin = normalizeKiotStaffId(currentUser?.id_nv || "");
      const maNvLogin = String(currentUser?.ma_nv || "").trim();

      if (idNvLogin) {
        const byId = getStaffByIdNv(idNvLogin);
        if (byId) return byId;
      }

      if (maNvLogin) {
        const byMa = getStaffByAnyCode(maNvLogin);
        if (byMa) return byMa;
      }

      return null;
    }

    function forceStaffFilterToCurrentUser() {
      const currentStaff = findCurrentStaffForPermission();

      Array.from(getStaffOptions()).forEach(function (option) {
        option.checked = false;
      });

      if (!currentStaff) {
        console.warn(
          "[PHÂN QUYỀN] Không tìm thấy nhân viên đăng nhập trong kv_nhan_vien:",
          currentUser
        );

        // Không hiện mã/id ra giao diện.
        staffDropdownBtn.textContent =
          String(currentUser?.ten_nv || "").trim() ||
          "Nhân viên hiện tại";

        staffDropdownBtn.disabled = true;
        staffDropdownBtn.dataset.locTheoNhanVien = "false";
        staffDropdownBtn.title =
          "Bạn không có quyền lọc theo nhân viên khác.";
        staffDropdownMenu.classList.add("hidden");
        return;
      }

      const wantedIdNv =
        normalizeKiotStaffId(currentStaff.id_nv).toLowerCase();

      const ownOption = Array.from(getStaffOptions()).find(function (option) {
        if (option.value === "all") return false;

        const optionIdNv = normalizeKiotStaffId(
          option.dataset.idNv || option.value
        ).toLowerCase();

        return optionIdNv === wantedIdNv;
      });

      if (ownOption) {
        ownOption.checked = true;
      }

      staffDropdownBtn.disabled = true;
      staffDropdownBtn.dataset.locTheoNhanVien = "false";
      staffDropdownBtn.title =
        "Bạn không có quyền lọc theo nhân viên khác.";
      staffDropdownMenu.classList.add("hidden");

      // Giao diện chỉ hiện TÊN NHÂN VIÊN.
      staffDropdownBtn.textContent =
        String(currentStaff.ten_nv || currentUser?.ten_nv || "").trim() ||
        "Nhân viên hiện tại";
    }

    function enableStaffFilterPermission() {
      duocLocTheoNhanVien = true;

      staffDropdownBtn.disabled = false;
      staffDropdownBtn.dataset.locTheoNhanVien = "true";
      staffDropdownBtn.title = "Chọn nhân viên để lọc";

      const allOption = document.querySelector(
        '.staff-option[value="all"]'
      );

      Array.from(getStaffOptions()).forEach(function (option) {
        option.checked = false;
      });

      if (allOption) {
        allOption.checked = true;
      }

      // Có quyền: trên nút hiện chữ, không hiện mã/id.
      staffDropdownBtn.textContent = "Tất cả nhân viên";
    }

    function permissionValueIsTrue(value) {
      if (value === true || value === 1) return true;

      const normalized = String(value ?? "")
        .trim()
        .toLowerCase();

      return normalized === "true" ||
             normalized === "1" ||
             normalized === "t" ||
             normalized === "yes";
    }

    async function apDungQuyenLocTheoNhanVien() {
      duocLocTheoNhanVien = false;

      try {
        const permissionModule = await import("/js/phan_quyen.js");
        const layDanhSachQuyenTrang =
          permissionModule.layDanhSachQuyenTrang;

        if (typeof layDanhSachQuyenTrang !== "function") {
          throw new Error(
            "phan_quyen.js không có hàm layDanhSachQuyenTrang"
          );
        }

        const danhSachQuyen =
          await layDanhSachQuyenTrang({
            batBuocTaiLai: true
          });

        // QUYỀN RIÊNG CỦA NÚT LỌC NHÂN VIÊN.
        // Không lấy quyền của chamsockhachhang nữa.
        const quyenLocNhanVien =
          (danhSachQuyen || []).find(function (item) {
            return normalizePermissionText(item?.id_chucnang) ===
                   normalizePermissionText("staffDropdownBtn");
          }) || null;

        // Ô "Xem" của dòng staffDropdownBtn chính là quyền cho phép lọc NV.
        duocLocTheoNhanVien =
          permissionValueIsTrue(quyenLocNhanVien?.duoc_xem);

        console.log("[PHÂN QUYỀN LỌC NHÂN VIÊN]", {
          ma_nv_dang_nhap: currentUser?.ma_nv || "",
          id_nv_dang_nhap: currentUser?.id_nv || "",
          ten_nv_dang_nhap: currentUser?.ten_nv || "",
          id_chucnang: "staffDropdownBtn",
          dong_quyen: quyenLocNhanVien,
          duoc_xem: quyenLocNhanVien?.duoc_xem,
          duoc_loc_nhan_vien: duocLocTheoNhanVien
        });
      } catch (error) {
        console.error(
          "[PHÂN QUYỀN] Không đọc được quyền staffDropdownBtn:",
          error
        );

        // Có lỗi thì không cho lọc sang NV khác.
        duocLocTheoNhanVien = false;
      }

      if (duocLocTheoNhanVien) {
        enableStaffFilterPermission();
      } else {
        forceStaffFilterToCurrentUser();
      }

      return duocLocTheoNhanVien;
    }

    window.addEventListener("message", handleChatwootMessage);

    if (selectAllRows) {
      selectAllRows.addEventListener("change", function () {
        setAllVisibleRowsSelected(selectAllRows.checked);
      });
    }
function normalizeBigintOrNull(value) {
      if (value === undefined || value === null) return null;

      const text = String(value).trim();
      if (!text) return null;

      const lowered = text.toLowerCase();
      if (lowered === "undefined" || lowered === "null" || lowered === "nan") {
        return null;
      }

      return /^\d+$/.test(text) ? text : null;
    }

    function normalizeTimestampOrNull(value) {
      if (value === undefined || value === null) return null;

      const text = String(value).trim();
      if (!text) return null;

      const lowered = text.toLowerCase();
      if (
        lowered === "undefined" ||
        lowered === "null" ||
        lowered === "nan"
      ) {
        return null;
      }

      const date = new Date(text);

      if (Number.isNaN(date.getTime())) {
        return null;
      }

      return date.toISOString();
    }

    async function syncSelectedCustomersToGuiTin(selectedRows) {
      if (!supabaseClient) {
        throw new Error("Supabase chưa sẵn sàng.");
      }

      // Lấy ma_nv đang chọn ở dropdown.
      // - Nếu đang chọn một/nhiều nhân viên: chỉ lấy các dòng ĐÃ CHECK thuộc ma_nv đó.
      // - Nếu đang chọn "Tất cả nhân viên": lấy toàn bộ các dòng ĐÃ CHECK, không lọc thêm ma_nv.
      // Không query lại theo ma_kh để tránh kéo thêm dòng cùng ma_kh nhưng không được check.
      const selectedStaffDbCodes = getSelectedStaffDbCodes();

      const selectedRowsToSync = (selectedRows || []).filter(function (row) {
        if (selectedStaffDbCodes.length === 0) return true;

        const rowMaNv = String(row.ma_nv || "").trim();
        return selectedStaffDbCodes.includes(rowMaNv);
      });

      if (selectedRowsToSync.length === 0) {
        throw new Error("Chưa chọn khách hàng nào phù hợp với nhân viên đang lọc.");
      }

      // Dùng trực tiếp chính các dòng đã check. Không đọc lại theo ma_kh.
      const customerIdRows = selectedRowsToSync;

      // Giữ nguyên map ma_kh + ma_nv cho phần mapping dữ liệu phía dưới.
      const customerIdMap = new Map();
      (customerIdRows || []).forEach(function (row) {
        const maKh = String(row.ma_kh || "").trim();
        const maNv = String(row.ma_nv || "").trim();
        customerIdMap.set(maKh + "|" + maNv, row);
      });

      const selectedMaNv = Array.from(new Set(
        []
          .concat(customerIdRows || [])
          .concat(selectedRowsToSync || [])
          .map(function (row) { return String(row.ma_nv || "").trim(); })
          .filter(Boolean)
      ));

      const staffNameMap = new Map();

      if (selectedMaNv.length > 0) {
        const { data: staffRowsForName, error: staffError } = await supabaseClient
          .from(TABLE_NHAN_VIEN)
          .select("ma_nv, ten_nv")
          .in("ma_nv", selectedMaNv);

        if (staffError) {
          throw staffError;
        }

        (staffRowsForName || []).forEach(function (staff) {
          staffNameMap.set(
            String(staff.ma_nv || "").trim(),
            String(staff.ten_nv || "").trim()
          );
        });
      }

      // Đọc reminderid + gio_hen hiện có từ bảng gửi tin để làm fallback.
      // View sql_khachhang_nhanvien hiện đã có 2 cột này và được ưu tiên khi INSERT.
      const existingConversationIds = Array.from(new Set(
        (selectedRowsToSync || [])
          .map(function (row) {
            return normalizeBigintOrNull(row.conversation_id);
          })
          .filter(Boolean)
      ));

      const reminderMap = new Map();

      if (existingConversationIds.length > 0) {
        const { data: reminderRows, error: reminderReadError } = await supabaseClient
          .from(TABLE_KHACH_HANG_NHANVIEN_GUITIN)
          .select("conversation_id, reminderid, gio_hen")
          .in("conversation_id", existingConversationIds);

        if (reminderReadError) {
          throw reminderReadError;
        }

        (reminderRows || []).forEach(function (item) {
          const key = normalizeBigintOrNull(item.conversation_id);
          if (!key) return;

          reminderMap.set(String(key), {
            reminderid: normalizeBigintOrNull(item.reminderid),
            gio_hen: normalizeTimestampOrNull(item.gio_hen)
          });
        });
      }

      // Xóa danh sách gửi tin cũ trước khi ghi danh sách mới.
      // Nếu dropdown đang lọc nhân viên thì chỉ xóa đúng ma_nv đó.
      let deleteQuery = supabaseClient
        .from(TABLE_KHACH_HANG_NHANVIEN_GUITIN)
        .delete()
        .not("conversation_id", "is", null);

      if (selectedStaffDbCodes.length > 0) {
        deleteQuery = deleteQuery.in("ma_nv", selectedStaffDbCodes);
      }

      const { error: deleteError } = await deleteQuery;

      if (deleteError) {
        throw deleteError;
      }

      const mappedRows = (selectedRowsToSync || []).map(function (row) {
        const maKh = String(row.ma_kh || "").trim();
        const rowMaNv = String(row.ma_nv || "").trim();
        const idRow = customerIdMap.get(maKh + "|" + rowMaNv) || {};

        const maNv = idRow.ma_nv
          ? String(idRow.ma_nv).trim()
          : (row.ma_nv ? String(row.ma_nv).trim() : null);

        const conversationId = normalizeBigintOrNull(
          row.conversation_id ?? idRow.conversation_id
        );

        const contactId = normalizeBigintOrNull(
          idRow.contact_id ?? row.contact_id
        );

        return {
  ma_kh: maKh,
  ten_kh: String(idRow.ten_kh ?? row.ten_kh ?? "").trim() || null,
  zalo_name: String(idRow.zalo_name ?? row.zalo_name ?? "").trim() || null,

  ma_nv: maNv,

  ten_nv: maNv
    ? (staffNameMap.get(maNv) || String(row.ten_nv || "").trim() || null)
    : null,

  dia_chi:
    String(idRow.dia_chi ?? row.dia_chi ?? "").trim() || null,

  khu_vuc:
    String(idRow.khu_vuc ?? row.khu_vuc ?? "").trim() || null,

  phuong_xa:
    String(idRow.phuong_xa ?? row.phuong_xa ?? "").trim() || null,

  dien_thoai:
    String(idRow.dien_thoai ?? row.dien_thoai ?? "").trim() || null,

  // Xưng hô được lấy từ sql_khachhang_nhanvien và ghi sang
  // kv_khachhang_nhanvien_guitin khi bấm Chạy.
  xung_ho:
    String(idRow.xung_ho ?? row.xung_ho ?? "").trim() || null,

  conversation_id: conversationId,
  contact_id: contactId,

  ngay_chat_cuoi:
    idRow.ngay_chat_cuoi ?? row.ngay_chat_cuoi ?? null,

  // uid_from là TEXT, có thể có dạng: 329078395489441443_291908697028
  // Không được ép bigint vì sẽ làm giá trị có dấu "_" thành null.
  uid_from:
    String(idRow.uid_from ?? row.uid_from ?? "").trim() || null,

  // reminderid + gio_hen:
  // ưu tiên dữ liệu nguồn sql_khachhang_nhanvien,
  // nếu nguồn chưa có thì giữ lại giá trị cũ trong bảng guitin.
  reminderid:
    normalizeBigintOrNull(
      idRow.reminderid ??
      row.reminderid ??
      reminderMap.get(String(conversationId || ""))?.reminderid
    ),

  gio_hen:
    normalizeTimestampOrNull(
      idRow.gio_hen ??
      row.gio_hen ??
      reminderMap.get(String(conversationId || ""))?.gio_hen
    ),

  check: true,

  trang_thai: null
};
      }).filter(function (row) {
        return !!row.ma_kh && row.conversation_id !== null;
      });

      const seenConversationIds = new Set();
      const rowsToInsert = mappedRows.filter(function (row) {
        const key = String(row.conversation_id);

        if (seenConversationIds.has(key)) {
          return false;
        }

        seenConversationIds.add(key);
        return true;
      });

      if (rowsToInsert.length === 0) {
        throw new Error("Không có khách nào có conversation_id hợp lệ.");
      }

      // Chốt an toàn lần cuối trước khi INSERT.
      // Các cột ID số vẫn chuẩn hóa bigint; riêng uid_from phải giữ dạng TEXT.
      rowsToInsert.forEach(function (item) {
        item.conversation_id = normalizeBigintOrNull(item.conversation_id);
        item.contact_id = normalizeBigintOrNull(item.contact_id);

        const uidText = String(item.uid_from ?? "").trim();
        item.uid_from =
          !uidText || ["chưa có nhân viên", "null", "nan"].includes(uidText.toLowerCase())
            ? null
            : uidText;

        item.reminderid = normalizeBigintOrNull(item.reminderid);
        item.gio_hen = normalizeTimestampOrNull(item.gio_hen);
      });

      console.log("[GUI_TIN] rowsToInsert:", rowsToInsert);
      console.table(rowsToInsert.map(function (item) {
        return {
          ma_kh: item.ma_kh,
          conversation_id: item.conversation_id,
          uid_from: item.uid_from,
          xung_ho: item.xung_ho,
          reminderid: item.reminderid,
          gio_hen: item.gio_hen
        };
      }));

      const { error: insertError } = await supabaseClient
        .from(TABLE_KHACH_HANG_NHANVIEN_GUITIN)
        .insert(rowsToInsert);

      if (insertError) {
        throw insertError;
      }

      return rowsToInsert.length;
    }

    async function runSelectedCustomers() {
      if (!runSelectedBtn) return;

      const selectedRows = getSelectedCustomerRows();

      if (!selectedRows.length) {
        showNotice(
          "Bạn chưa chọn khách hàng nào.",
          "error",
          2500
        );
        return;
      }

      /*
        QUAN TRỌNG:
        Mở popup NGAY trong sự kiện click, trước mọi await.
        Nếu mở sau await, Chrome có thể chặn popup.
      */
      const popupWidth = 1100;
      const popupHeight = 700;

      const popupLeft = Math.max(
        0,
        Math.round((window.screen.width - popupWidth) / 2)
      );

      const popupTop = Math.max(
        0,
        Math.round((window.screen.height - popupHeight) / 2)
      );

      const popupWindow = window.open(
        "about:blank",
        "guitinPopup",
        [
          "width=" + popupWidth,
          "height=" + popupHeight,
          "left=" + popupLeft,
          "top=" + popupTop,
          "resizable=yes",
          "scrollbars=yes"
        ].join(",")
      );

      if (!popupWindow) {
        showNotice(
          "Trình duyệt đang chặn popup. Hãy cho phép popup cho trang này.",
          "error",
          5000
        );
        return;
      }

      try {
        popupWindow.document.title = "Đang chuẩn bị gửi tin...";
        popupWindow.document.body.innerHTML =
          '<div style="font-family:Arial;padding:24px">Đang chuẩn bị dữ liệu gửi tin...</div>';
      } catch (e) {}

      runSelectedBtn.disabled = true;
      runSelectedBtn.textContent = "Đang mở...";

      try {
        /*
          Lấy id_nv của người đăng nhập.

          Ưu tiên currentUser.id_nv.
          Nếu currentUser chưa có id_nv thì lấy qua nhân viên
          đã được xác định trong staffRows.
        */
        let idNvDangNhap =
          normalizeKiotStaffId(
            currentUser?.id_nv || ""
          );

        if (!idNvDangNhap) {
          const currentStaff =
            findCurrentStaffForPermission();

          idNvDangNhap =
            normalizeKiotStaffId(
              currentStaff?.id_nv || ""
            );
        }

        if (!idNvDangNhap) {
          throw new Error(
            "Không lấy được id_nv của nhân viên đang đăng nhập."
          );
        }

        /*
          Đồng bộ các khách đã chọn sang bảng gửi tin.
        */
        const count =
          await syncSelectedCustomersToGuiTin(
            selectedRows
          );

        /*
          Truyền:
          - id_nv đăng nhập
          - quyền staffDropdownBtn.duoc_xem
        */
        const popupParams =
          new URLSearchParams();

        popupParams.set(
          "id_nv",
          idNvDangNhap
        );

        popupParams.set(
          "duoc_xem",
          duocLocTheoNhanVien === true
            ? "true"
            : "false"
        );

        const popupUrl =
          "./chamsockhachhang_guitin.html?" +
          popupParams.toString();

        /*
          Popup đã mở sẵn nên chỉ cần chuyển URL.
        */
        popupWindow.location.href =
          popupUrl;

        popupWindow.focus();

        console.log(
          "[MỞ FORM GỬI TIN]",
          {
            id_nv: idNvDangNhap,
            duoc_xem:
              duocLocTheoNhanVien === true,
            popupUrl: popupUrl,
            so_khach: count
          }
        );

        showNotice(
          "Đã cập nhật " +
          count +
          " khách. Đã mở form gửi tin.",
          "success",
          1800
        );

      } catch (error) {
        console.error(
          "Lỗi mở form gửi tin:",
          error
        );

        try {
          popupWindow.close();
        } catch (e) {}

        showNotice(
          "Không mở được form gửi tin: " +
          (
            error.message ||
            String(error)
          ),
          "error",
          5000
        );
      } finally {
        runSelectedBtn.disabled = false;
        runSelectedBtn.textContent = "▶ Chạy";
      }
    }

    if (runSelectedBtn) {
      runSelectedBtn.addEventListener("click", runSelectedCustomers);
    }

    if (selectedCountText) {
      selectedCountText.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        toggleSelectedOnlyFilter();
      });

      selectedCountText.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggleSelectedOnlyFilter();
        }
      });
    }

    (async function startPage() {
      let daXacThuc = false;

      try {
        /* =========================
           1. CHECK ĐĂNG NHẬP
              check_login.js kiểm tra:
              - ma_nv
              - mat_khau
        ========================= */
        if (typeof window.checkLogin !== "function") {
          throw new Error("Không tìm thấy check_login.js");
        }

        const loginOk = await window.checkLogin();

        if (!loginOk) {
          window.location.replace("./login.html");
          return;
        }

        daXacThuc = true;

        // Dùng chính tài khoản vừa được check Supabase.
        currentUser = loginOk;

        console.log(
          "[CHAM_SOC_KHACH_HANG] LOGIN OK:",
          loginOk.ma_nv,
          loginOk.ten_nv || ""
        );

        /* Chỉ hiện trang sau khi xác thực hợp lệ */
        document.body.classList.add("ready");

        /* =========================
           2. KHỞI TẠO SUPABASE
        ========================= */
        await initSupabase();

        /* =========================
           3. KHỞI TẠO CHATWOOT + TRANG
        ========================= */
        requestChatwootContext();
        setTimeout(requestChatwootContext, 500);
        setTimeout(requestChatwootContext, 1200);

        await initPage();
        initColumnDragAndDrop();
        enableColumnResize();
        initColumnVisibility();

        // Sau khi dữ liệu ban đầu tải xong, tự tìm và nhảy tới hội thoại đang mở.
        scheduleLocateCurrentChatwootRow(150);

      } catch (error) {
        console.error(
          "[CHAM_SOC_KHACH_HANG] Lỗi khởi tạo trang:",
          error
        );

        if (!daXacThuc) {
          if (typeof window.logoutCheck === "function") {
            window.logoutCheck(
              error?.message || "Không kiểm tra được đăng nhập"
            );
          } else {
            window.location.replace("./login.html");
          }

          return;
        }

        document.body.classList.add("ready");

        customerBody.innerHTML = `
          <tr>
            <td colspan="19">
              Lỗi khởi tạo: ${escapeHtml(error.message || String(error))}
            </td>
          </tr>
        `;
      }
    })();


    function getQueryParam(name) {
      const value = new URLSearchParams(window.location.search).get(name);
      if (!value || String(value).includes("{{")) {
        return null;
      }
      return value;
    }

    function tryParseJson(value) {
      if (typeof value !== "string") {
        return value;
      }

      let current = value;

      for (let i = 0; i < 4; i++) {
        if (typeof current !== "string") {
          return current;
        }

        const trimmed = current.trim();

        if (!trimmed || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) {
          return current;
        }

        try {
          current = JSON.parse(trimmed);
        } catch (error) {
          return value;
        }
      }

      return current;
    }

    function getRawText(value) {
      if (typeof value === "string") {
        return value;
      }

      try {
        return JSON.stringify(value || {});
      } catch (error) {
        return "";
      }
    }

    function extractFirstMatch(text, regex) {
      const match = String(text || "").match(regex);
      return match && match[1] ? String(match[1]) : null;
    }

    function extractIdsFromRawChatwootMessage(rawData) {
      const raw = getRawText(rawData);

      if (!raw || (raw.indexOf("appContext") === -1 && raw.indexOf("conversation_id") === -1)) {
        return null;
      }

      chatwootContextRaw = raw;
      window.__CHATWOOT_APP_CONTEXT_RAW__ = raw;

      const conversationId =
        extractFirstMatch(raw, /["']conversation_id["']\s*:\s*["']?(\d+)["']?/i) ||
        extractFirstMatch(raw, /conversation_id=(\d+)/i);

      // Trong context Chatwoot của anh, contact nằm ở conversation.sender.id.
      // Regex này cố tình tìm sender.id, tránh lấy nhầm id message.
      const senderBlock = raw.match(/["']sender["']\s*:\s*\{[\s\S]{0,2000}?\}/i);
      const contactId = senderBlock
        ? extractFirstMatch(senderBlock[0], /["']id["']\s*:\s*["']?(\d+)["']?/i)
        : null;

      if (conversationId) {
        chatwootFallbackConversationId = String(conversationId);
        window.__CHATWOOT_CONVERSATION_ID__ = String(conversationId);
      }

      if (contactId) {
        chatwootFallbackContactId = String(contactId);
        window.__CONTACT_ID__ = String(contactId);
      }

      if (conversationId || contactId) {
        console.log("✅ BẮT ID TỪ RAW CHATWOOT MESSAGE:", {
          conversation_id: conversationId || null,
          contact_id: contactId || null
        });
      }

      return {
        conversation_id: conversationId || null,
        contact_id: contactId || null
      };
    }

    function extractChatwootContextFromMessage(rawData) {
      extractIdsFromRawChatwootMessage(rawData);

      const payload = tryParseJson(rawData);

      if (!payload || typeof payload !== "object") {
        return null;
      }

      if (payload.event === "appContext") {
        return payload.data || null;
      }

      if (payload.data && payload.data.event === "appContext") {
        return payload.data.data || null;
      }

      if (payload.conversation && typeof payload.conversation === "object") {
        return payload;
      }

      if (payload.data && payload.data.conversation && typeof payload.data.conversation === "object") {
        return payload.data;
      }

      return null;
    }

    function resolveWaitingChatwootContext() {
      const resolvers = chatwootContextReadyResolvers;
      chatwootContextReadyResolvers = [];

      resolvers.forEach(function (resolve) {
        resolve(chatwootContext);
      });
    }

    function handleChatwootMessage(event) {
      const context = extractChatwootContextFromMessage(event.data);

      if (!context) {
        // Nếu không parse được context nhưng regex đã lấy được conversation_id, vẫn cho các nút chạy.
        if (getCurrentConversationId()) {
          resolveWaitingChatwootContext();
          scheduleLocateCurrentChatwootRow(80);
        }
        return;
      }

      chatwootContext = context;
      window.__CHATWOOT_APP_CONTEXT__ = context;

      const conversationId = getCurrentConversationId();
      const contactId = getCurrentContactId();

      console.log("✅ CHATWOOT APP CONTEXT ĐÃ NHẬN:", {
        conversation_id: conversationId,
        contact_id: contactId,
        conversation_field: context && context.conversation ? context.conversation : null,
        context: context
      });

      resolveWaitingChatwootContext();

      // Hội thoại Chatwoot thay đổi -> tự tìm đúng dòng mới.
      scheduleLocateCurrentChatwootRow(80);
    }

    function requestChatwootContext() {
      try {
        window.parent.postMessage(CHATWOOT_FETCH_INFO_EVENT, "*");
      } catch (error) {
        console.warn("Không gửi được yêu cầu lấy Chatwoot context:", error);
      }
    }

    function waitForChatwootContext(timeoutMs = 1500) {
      if (getCurrentConversationId()) {
        return Promise.resolve(chatwootContext);
      }

      requestChatwootContext();

      return new Promise(function (resolve) {
        const timeout = setTimeout(function () {
          chatwootContextReadyResolvers = chatwootContextReadyResolvers.filter(function (item) {
            return item !== done;
          });
          resolve(chatwootContext);
        }, timeoutMs);

        function done(context) {
          clearTimeout(timeout);
          resolve(context);
        }

        chatwootContextReadyResolvers.push(done);

        setTimeout(requestChatwootContext, 250);
        setTimeout(requestChatwootContext, 700);
        setTimeout(requestChatwootContext, 1400);
        setTimeout(requestChatwootContext, 2400);
      });
    }

    function getCurrentConversationId() {
      const queryId = getQueryParam("conversation_id");
      if (queryId) {
        return String(queryId);
      }

      const ctx = chatwootContext || window.__CHATWOOT_APP_CONTEXT__ || null;
      const c = ctx && ctx.conversation ? ctx.conversation : null;

      // Chatwoot Dashboard App bản anh đang dùng trả ID hội thoại ở conversation.conversation_id.
      // Không dùng conversation.id làm ưu tiên vì trường đó có thể là ID message.
      if (c && c.conversation_id) {
        return String(c.conversation_id);
      }

      if (ctx && ctx.conversation_id) {
        return String(ctx.conversation_id);
      }

      if (ctx && ctx.message && ctx.message.conversation_id) {
        return String(ctx.message.conversation_id);
      }

      if (chatwootFallbackConversationId) {
        return String(chatwootFallbackConversationId);
      }

      if (window.__CHATWOOT_CONVERSATION_ID__) {
        return String(window.__CHATWOOT_CONVERSATION_ID__);
      }

      if (chatwootContextRaw) {
        const rawId = extractFirstMatch(chatwootContextRaw, /["']conversation_id["']\s*:\s*["']?(\d+)["']?/i);
        if (rawId) return String(rawId);
      }

      return null;
    }

    function getCurrentContactId() {
      const queryId = getQueryParam("contact_id");
      if (queryId) {
        return String(queryId);
      }

      const ctx = chatwootContext || window.__CHATWOOT_APP_CONTEXT__ || null;
      const c = ctx && ctx.conversation ? ctx.conversation : null;

      const contactId =
        (ctx && ctx.contact && ctx.contact.id) ||
        (c && c.sender && c.sender.id) ||
        (c && c.contact && c.contact.id) ||
        (c && c.meta && c.meta.sender && c.meta.sender.id) ||
        chatwootFallbackContactId ||
        window.__CONTACT_ID__ ||
        null;

      return contactId ? String(contactId) : null;
    }

    function normalizeNullableMaNv(value) {
      const raw = String(value || "").trim();
      return raw ? raw : null;
    }

    function getZaloIdFromUidFrom(value) {
      const uidFrom = String(value || "").trim();

      if (!uidFrom || !uidFrom.includes("_")) {
        return "";
      }

      const idZalo = uidFrom.split("_").pop().trim();

      return /^\d+$/.test(idZalo) ? idZalo : "";
    }

    function hasValidUidFrom(value) {
      return !!getZaloIdFromUidFrom(value);
    }



    function normalizeConversationId(value) {
      const text = String(value ?? "").trim();
      return text ? text : null;
    }

    function scheduleLocateCurrentChatwootRow(delayMs = 120) {
      clearTimeout(chatwootLocateTimer);
      chatwootLocateTimer = setTimeout(function () {
        locateCurrentChatwootRow().catch(function (error) {
          console.error("Lỗi tự tìm dòng Chatwoot:", error);
        });
      }, delayMs);
    }

    function highlightAndScrollToConversation(conversationId, smooth = true) {
      const wantedId = normalizeConversationId(conversationId);

      document.querySelectorAll(".customer-main-row").forEach(function (row) {
        row.classList.remove("current-chatwoot-row");
      });

      if (!wantedId) return false;

      const rows = Array.from(document.querySelectorAll(".customer-main-row"));
      const row = rows.find(function (item) {
        return normalizeConversationId(item.dataset.conversationId) === wantedId;
      });

      if (!row) return false;

      row.classList.add("current-chatwoot-row");

      setTimeout(function () {
        row.scrollIntoView({
          behavior: smooth ? "smooth" : "auto",
          block: "center",
          inline: "nearest"
        });
      }, 80);

      return true;
    }

    function escapePostgrestSearchValue(value) {
      return String(value || "")
        .trim()
        .replaceAll("\\", "\\\\")
        .replaceAll("%", "\\%")
        .replaceAll("*", "\\*")
        .replaceAll(",", " ");
    }

    function applySearchAllColumns(query, rawKeyword) {
      const keyword = String(rawKeyword || "").trim();
      if (!keyword) return query;

      const safeKeyword = escapePostgrestSearchValue(keyword);
      const filters = [];

      /*
        CHỈ TÌM TRÊN NHỮNG CỘT ĐANG HIỂN THỊ Ở BẢNG:

        - Mã KH           -> ma_kh
        - Tên Zalo       -> zalo_name
        - Alias name      -> alias_name
        - Số điện thoại  -> dien_thoai
        - Công nợ         -> congno
        - Nhân viên       -> ten_nv / ma_nv
        - conversation_id -> conversation_id
        - Ngày            -> ngay_chat_cuoi

        KHÔNG tìm các cột ẩn như:
        id, contact_id, uid_from, content, zalo_name,
        nguoi_goi, zalo_kh, id_nv, ...
      */

      // Các cột text đang hiển thị.
      [
        "ma_kh",
        "zalo_name",
        "alias_name",
        "dien_thoai",
        "chan_dung_kh",
        "hoi_cham_soc",
        "ten_nv",
        "ma_nv"
      ].forEach(function (column) {
        filters.push(`${column}.ilike.%${safeKeyword}%`);
      });

      // Các cột số đang hiển thị.
      // Chỉ thêm điều kiện nếu từ khóa thực sự là số.
      if (/^-?\d+(?:\.\d+)?$/.test(keyword)) {
        filters.push(`congno.eq.${keyword}`);
        filters.push(`conversation_id.eq.${keyword}`);
      }

      // Cột Ngày đang hiển thị.
      // Nhập dạng YYYY-MM-DD, ví dụ 2026-08-09.
      if (/^\d{4}-\d{2}-\d{2}$/.test(keyword)) {
        const start = new Date(keyword + "T00:00:00");

        if (!Number.isNaN(start.getTime())) {
          const next = new Date(start);
          next.setDate(next.getDate() + 1);

          const nextDate = [
            next.getFullYear(),
            String(next.getMonth() + 1).padStart(2, "0"),
            String(next.getDate()).padStart(2, "0")
          ].join("-");

          filters.push(
            `and(ngay_chat_cuoi.gte.${keyword}T00:00:00,ngay_chat_cuoi.lt.${nextDate}T00:00:00)`
          );
        }
      }

      if (filters.length === 0) {
        return query;
      }

      return query.or(filters.join(","));
    }

    function applyCustomerListFiltersToQuery(query) {
      const keyword = searchInput ? searchInput.value.trim() : "";
      const selectedStaffDbCodes = getSelectedStaffDbCodes();

      query = applySearchAllColumns(query, keyword);

      if (selectedStaffDbCodes.length > 0) {
        query = query.in("ma_nv", selectedStaffDbCodes);
      }

      return query;
    }

    async function findConversationAbsoluteIndex(conversationId) {
      const wantedId = normalizeConversationId(conversationId);
      if (!wantedId || !supabaseClient) return -1;

      const dbSortField = getDbSortField();
      const ascending = getDbSortAscending();
      const batchSize = 1000;
      let offset = 0;

      while (true) {
        let query = supabaseClient
          .from(TABLE_KHACH_HANG)
          .select("ma_kh, conversation_id, ma_nv")
          .order(dbSortField, { ascending: ascending, nullsFirst: false });

        query = applyCustomerListFiltersToQuery(query);
        query = query.range(offset, offset + batchSize - 1);

        const { data, error } = await query;

        if (error) {
          // Một số view có thể không hỗ trợ ma_nv trong điều kiện hiện tại.
          // Khi đó thử lại mà không lọc nhân viên, vẫn giữ đúng conversation_id.
          console.warn("Không quét được vị trí conversation_id theo bộ lọc hiện tại:", error);
          return -1;
        }

        const rows = data || [];
        const localIndex = rows.findIndex(function (item) {
          return normalizeConversationId(item.conversation_id) === wantedId;
        });

        if (localIndex >= 0) {
          return offset + localIndex;
        }

        if (rows.length < batchSize) {
          return -1;
        }

        offset += batchSize;
      }
    }

    async function conversationExists(conversationId) {
      const wantedId = normalizeConversationId(conversationId);
      if (!wantedId || !supabaseClient) return false;

      const { data, error } = await supabaseClient
        .from(TABLE_KHACH_HANG)
        .select("conversation_id")
        .eq("conversation_id", wantedId)
        .limit(1);

      if (error) {
        console.warn("Lỗi kiểm tra conversation_id:", error);
        return false;
      }

      return Array.isArray(data) && data.length > 0;
    }

    async function resetCustomerFiltersForChatwootLocate() {
      if (searchInput) searchInput.value = "";

      // Không được bypass quyền lọc NV khi tự tìm conversation_id.
      if (duocLocTheoNhanVien) {
        const options = Array.from(getStaffOptions());
        options.forEach(function (option) {
          option.checked = option.value === "all";
        });

        updateStaffButtonText();
      } else {
        forceStaffFilterToCurrentUser();
      }
    }

    async function locateCurrentChatwootRow() {
      const conversationId = normalizeConversationId(getCurrentConversationId());

      if (!conversationId || !supabaseClient || !currentUser) {
        return;
      }

      // Nếu dòng đang ở ngay trang hiện tại thì chỉ cần tô và cuộn.
      if (highlightAndScrollToConversation(conversationId, true)) {
        lastLocatedConversationId = conversationId;
        return;
      }

      if (chatwootLocateBusy) {
        scheduleLocateCurrentChatwootRow(250);
        return;
      }

      chatwootLocateBusy = true;

      try {
        const exists = await conversationExists(conversationId);
        if (!exists) {
          console.log("Không có conversation_id trong bảng:", conversationId);
          return;
        }

        // Tìm vị trí trong danh sách hiện tại (có áp dụng tìm kiếm/nhân viên).
        let absoluteIndex = await findConversationAbsoluteIndex(conversationId);

        // Nếu bộ lọc hiện tại che mất khách đang chat thì bỏ bộ lọc để vẫn nhảy đúng dòng.
        if (absoluteIndex < 0) {
          await resetCustomerFiltersForChatwootLocate();
          absoluteIndex = await findConversationAbsoluteIndex(conversationId);
        }

        if (absoluteIndex < 0) {
          console.warn("Có conversation_id nhưng không xác định được vị trí:", conversationId);
          return;
        }

        const targetPage = Math.floor(absoluteIndex / pageSize) + 1;

        if (currentPage !== targetPage || !highlightAndScrollToConversation(conversationId, false)) {
          await loadCustomersFromSupabase(targetPage);
        }

        // renderCustomers() đã tạo data-conversation-id, nên giờ cuộn đúng dòng.
        if (highlightAndScrollToConversation(conversationId, true)) {
          lastLocatedConversationId = conversationId;
          console.log("✅ ĐÃ NHẢY ĐÚNG DÒNG CHATWOOT:", {
            conversation_id: conversationId,
            page: targetPage,
            absolute_index: absoluteIndex
          });
        }
      } finally {
        chatwootLocateBusy = false;
      }
    }


    function showNotice(message, type = "ok", timeoutMs = 10000) {
      noticeBox.classList.remove("hidden");
      noticeBox.innerHTML = escapeHtml(message);
      noticeBox.style.whiteSpace = "pre-wrap";
      noticeBox.style.lineHeight = "1.45";
      noticeBox.style.maxHeight = "45vh";
      noticeBox.style.overflowY = "auto";
      noticeBox.style.width = "520px";
      noticeBox.style.fontSize = "13px";

      if (type === "error") {
        noticeBox.style.borderColor = "#fecaca";
        noticeBox.style.background = "#fef2f2";
        noticeBox.style.color = "#991b1b";
      } else {
        noticeBox.style.borderColor = "#bbf7d0";
        noticeBox.style.background = "#f0fdf4";
        noticeBox.style.color = "#166534";
      }

      if (timeoutMs > 0) {
        setTimeout(function () {
          noticeBox.classList.add("hidden");
          noticeBox.innerHTML = "";
        }, timeoutMs);
      }
    }


    async function showAssignDebugStep(message, type = "ok", delayMs = 0) {
      // Ẩn toàn bộ debug gán KH trên giao diện.
      // Chỉ giữ console để soi kỹ thuật khi cần, không gọi showNotice().
      console.log("[DEBUG GÁN KH]", message);
    }

    function getCustomerByMaKh(maKh) {
      return customers.find(function (item) {
        return String(item.ma_kh || "") === String(maKh || "");
      }) || null;
    }

    function getMaNvForCustomer(maKh) {
      const found = getCustomerByMaKh(maKh);
      return normalizeNullableMaNv(found ? found.ma_nv : null);
    }

    function readMaKhFromObject(obj) {
      if (!obj || typeof obj !== "object") {
        return null;
      }

      const candidates = [
        obj.ma_kh,
        obj.makh,
        obj.customer_code,
        obj.custom_attributes && obj.custom_attributes.ma_kh,
        obj.custom_attributes && obj.custom_attributes.makh,
        obj.additional_attributes && obj.additional_attributes.ma_kh,
        obj.additional_attributes && obj.additional_attributes.makh
      ];

      for (const value of candidates) {
        const text = String(value || "").trim();
        if (text) {
          return text;
        }
      }

      return null;
    }

    function getWebhookDisplayMessage(result, fallbackMessage) {
      if (result && result.message) {
        return result.message;
      }

      const raw = result && result.raw ? String(result.raw).trim() : "";

      if (!raw || raw === "Workflow was started") {
        return fallbackMessage;
      }

      return raw;
    }

    function positionZaloPopover(buttonEl) {
      const rect = buttonEl && buttonEl.getBoundingClientRect
        ? buttonEl.getBoundingClientRect()
        : { left: 12, bottom: 12 };

      const left = Math.min(rect.left, window.innerWidth - 340);
      const top = Math.min(rect.bottom + 8, window.innerHeight - 220);

      zaloChatPopover.style.left = Math.max(8, left) + "px";
      zaloChatPopover.style.top = Math.max(8, top) + "px";
    }

    function setZaloChatMode(mode) {
      const attachRow = document.querySelector(".zalo-attach-row");
      const actionsRow = document.querySelector(".zalo-chat-actions");

      if (mode === "choose_sender") {
        zaloChatText.classList.add("hidden");
        if (attachRow) attachRow.classList.add("hidden");
        if (actionsRow) actionsRow.classList.add("hidden");
        zaloSenderInfo.classList.add("hidden");
        zaloSenderChooser.classList.remove("hidden");
        return;
      }

      zaloChatText.classList.remove("hidden");
      if (attachRow) attachRow.classList.remove("hidden");
      if (actionsRow) actionsRow.classList.remove("hidden");
      zaloSenderChooser.classList.add("hidden");
      zaloSenderInfo.classList.remove("hidden");
    }
    function openZaloChat(maKh, buttonEl) {
      // Lấy đúng dòng đang bấm Zalo khi một ma_kh có nhiều conversation_id.
      const clickedConversationId = normalizeConversationId(
        buttonEl?.closest(".customer-main-row")?.dataset.conversationId
      );
      const customer = clickedConversationId
        ? customers.find(function (item) {
            return String(item.ma_kh || "") === String(maKh || "") &&
              normalizeConversationId(item.conversation_id) === clickedConversationId;
          }) || null
        : getCustomerByMaKh(maKh);

      if (!customer) {
        showNotice("Không tìm thấy khách hàng để mở Zalo chat.", "error", 2200);
        return;
      }

      const rowStaff = getCustomerStaffRows(customer.ma_kh || maKh)[0] || null;

      const sender = rowStaff || {
        id_nv: currentUser?.id_nv || currentUser?.ma_nv || "",
        ma_nv: currentUser?.ma_nv || "",
        ten_nv: currentUser?.ten_nv || ""
      };

      console.log("[ZALO OPEN]", {
        ma_kh: customer.ma_kh,
        uid_from: customer.uid_from
      });

      openZaloChatWithSender(customer, [sender], sender, buttonEl);
    }

    function openZaloSenderChooser(customer, staffList, buttonEl) {
      // Bản đơn nhân viên không còn hộp chọn nhân viên gửi Zalo.
      const staff = staffList && staffList[0] ? staffList[0] : null;
      if (!staff) {
        showNotice("Khách này chưa được gán nhân viên phụ trách.", "error", 2600);
        return;
      }
      openZaloChatWithSender(customer, [staff], staff, buttonEl);
    }
    function openZaloChatWithSender(customer, staffList, selectedStaff, buttonEl) {
      const idNv = normalizeKiotStaffId(selectedStaff && selectedStaff.id_nv);
      const selectedTenNv = String((selectedStaff && (selectedStaff.ten_nv || selectedStaff.id_nv)) || "").trim();
      const selectedMaNv = String((selectedStaff && (selectedStaff.ma_nv || selectedStaff.id_nv)) || "").trim();

      const currentChatwootConversationId = normalizeConversationId(getCurrentConversationId());
      const rowConversationId = normalizeConversationId(customer.conversation_id);

      currentZaloChatRow = {
        ma_kh: customer.ma_kh || "",
        ten_kh: customer.ten_kh || "",
        alias_name: customer.alias_name || "",
        sdt: customer.sdt || "",
        uid_from: customer.uid_from || "",

        // conversation_id chỉ giữ làm dữ liệu phụ nếu hệ thống có sẵn.
        conversation_id: rowConversationId || currentChatwootConversationId || "",
        row_conversation_id: rowConversationId || "",
        contact_id: getCurrentContactId() || customer.contact_id || null,

        id_nv: idNv,
        ma_nv: selectedMaNv || idNv,
        ten_nv: selectedTenNv || idNv,

        selected_id_nv: idNv,
        selected_ma_nv: selectedMaNv || idNv,
        selected_ten_nv: selectedTenNv || idNv
      };

      zaloChatTitle.textContent =
        'KH: "' +
        (currentZaloChatRow.alias_name || currentZaloChatRow.ten_kh || currentZaloChatRow.ma_kh || "") +
        '"';
      zaloSenderInfo.textContent = "Nhân viên: " + currentZaloChatRow.selected_ten_nv;
      zaloChatText.value = "";
      zaloChatPopover.classList.remove("assign-staff-dropdown");
      setZaloChatMode("chat");
      zaloChatPopover.classList.remove("hidden");
      positionZaloPopover(buttonEl);

      setTimeout(function () {
        zaloChatText.focus();
      }, 50);
    }


    function resetZaloAttachment() {
      if (zaloAttachmentPreviewUrl) {
        URL.revokeObjectURL(zaloAttachmentPreviewUrl);
        zaloAttachmentPreviewUrl = "";
      }

      if (zaloAttachmentInput) {
        zaloAttachmentInput.value = "";
      }

      if (zaloAttachmentName) {
        zaloAttachmentName.textContent = "";
      }

      if (zaloAttachmentPreview) {
        zaloAttachmentPreview.innerHTML = "";
      }

      if (zaloAttachmentRemoveBtn) {
        zaloAttachmentRemoveBtn.classList.add("hidden");
      }
    }

    function handleZaloAttachmentChanged() {
      const file = zaloAttachmentInput && zaloAttachmentInput.files
        ? zaloAttachmentInput.files[0]
        : null;

      if (!file) {
        resetZaloAttachment();
        return;
      }

      const maxSizeMb = 50;
      const maxBytes = maxSizeMb * 1024 * 1024;

      if (file.size > maxBytes) {
        showNotice("File quá lớn. Tạm giới hạn " + maxSizeMb + "MB.", "error", 3000);
        resetZaloAttachment();
        return;
      }

      if (zaloAttachmentName) {
        zaloAttachmentName.textContent = file.name;
      }

      if (zaloAttachmentRemoveBtn) {
        zaloAttachmentRemoveBtn.classList.remove("hidden");
      }

      if (zaloAttachmentPreviewUrl) {
        URL.revokeObjectURL(zaloAttachmentPreviewUrl);
      }

      zaloAttachmentPreviewUrl = URL.createObjectURL(file);

      if (file.type.startsWith("image/")) {
        zaloAttachmentPreview.innerHTML = `
          <img src="${zaloAttachmentPreviewUrl}" alt="Ảnh đã chọn">
        `;
        return;
      }

      if (file.type.startsWith("video/")) {
        zaloAttachmentPreview.innerHTML = `
          <video src="${zaloAttachmentPreviewUrl}" controls></video>
        `;
        return;
      }

      zaloAttachmentPreview.innerHTML = `
        <div class="zalo-file-preview">
          📎 ${escapeHtml(file.name)}
        </div>
      `;
    }

    function closeZaloChat() {
      currentZaloChatRow = null;
      zaloChatPopover.classList.add("hidden");
      zaloChatPopover.classList.remove("assign-staff-dropdown");
      zaloChatText.value = "";
      zaloSenderInfo.textContent = "";
      zaloSenderInfo.classList.add("hidden");
      zaloSenderChooser.innerHTML = "";
      zaloSenderChooser.classList.add("hidden");
      setZaloChatMode("chat");
      resetZaloAttachment();
    }
    async function sendZaloChatMessage() {
      if (!currentZaloChatRow) {
        return;
      }

      let uidFrom = String(currentZaloChatRow.uid_from || "").trim();
      let idZalo = getZaloIdFromUidFrom(uidFrom);

      // Nếu dữ liệu trên dòng chưa có uid_from thì đọc lại trực tiếp từ
      // sql_khachhang_nhanvien theo ma_kh trước khi kết luận chưa có ID Zalo.
      if (!idZalo && supabaseClient && currentZaloChatRow.ma_kh) {
        try {
          const { data: zaloRows, error: zaloUidError } = await supabaseClient
            .from("sql_khachhang_nhanvien")
            .select("ma_kh, uid_from")
            .eq("ma_kh", currentZaloChatRow.ma_kh)
            .limit(1);

          if (zaloUidError) {
            console.error("[ZALO] Lỗi đọc lại uid_from:", zaloUidError);
          } else if (zaloRows && zaloRows.length > 0) {
            uidFrom = String(zaloRows[0].uid_from || "").trim();
            idZalo = getZaloIdFromUidFrom(uidFrom);

            currentZaloChatRow.uid_from = uidFrom;

            const customer = getCustomerByMaKh(currentZaloChatRow.ma_kh);
            if (customer) {
              customer.uid_from = uidFrom;
            }

            console.log("[ZALO] Đọc lại uid_from từ Supabase:", {
              ma_kh: currentZaloChatRow.ma_kh,
              uid_from: uidFrom,
              id_zalo: idZalo
            });
          }
        } catch (uidError) {
          console.error("[ZALO] Không đọc được uid_from:", uidError);
        }
      }

      if (!idZalo) {
        showNotice("Chưa có ID Zalo.", "error", 2600);
        return;
      }

      if (!currentZaloChatRow.selected_id_nv) {
        showNotice("Khách này chưa có nhân viên phụ trách.", "error", 2200);
        return;
      }

      const message = zaloChatText.value.trim();
      const file = zaloAttachmentInput && zaloAttachmentInput.files
        ? zaloAttachmentInput.files[0]
        : null;

      if (!message && !file) {
        showNotice("Chưa nhập nội dung hoặc chọn file.", "error", 1800);
        return;
      }

      zaloChatSendBtn.disabled = true;
      zaloChatSendBtn.textContent = "Đang gửi...";

      try {
        // Riêng ma_nv gửi webhook: bắt buộc lấy theo conversation_id đúng dòng.
        const conversationId = normalizeConversationId(
          currentZaloChatRow.row_conversation_id
        );
        if (!conversationId) {
          throw new Error("Thiếu conversation_id, không thể xác định nhân viên");
        }

        const { data: nvRows, error: nvError } = await supabaseClient
          .from("sql_khachhang_nhanvien")
          .select("ma_nv")
          .eq("conversation_id", conversationId)
          .eq("ma_kh", currentZaloChatRow.ma_kh)
          .limit(2);

        if (nvError) throw nvError;
        if (
          nvRows?.length !== 1 ||
          !String(nvRows[0].ma_nv || "").trim()
        ) {
          throw new Error("Không tìm thấy duy nhất ma_nv theo conversation_id");
        }
        const maNvSql = String(nvRows[0].ma_nv).trim();

        const formData = new FormData();

        formData.append("source", "zalo_chat_button");
        formData.append("nguon", "chamsockhachhang.html");
        formData.append("ma_kh", currentZaloChatRow.ma_kh || "");
        formData.append("ten_kh", currentZaloChatRow.ten_kh || "");
        formData.append("sdt", currentZaloChatRow.sdt || "");
        formData.append("conversation_id", currentZaloChatRow.conversation_id || "");
        formData.append("chatwoot_conversation_id", currentZaloChatRow.conversation_id || "");
        formData.append("row_conversation_id", currentZaloChatRow.row_conversation_id || "");
        formData.append("contact_id", currentZaloChatRow.contact_id || "");
        formData.append("uid_from", uidFrom);
        formData.append("id_zalo", idZalo);
        formData.append("message", message || "");

        // Bản đơn nhân viên: chỉ gửi 1 nhân viên phụ trách.
        formData.append("id_nv", currentZaloChatRow.id_nv || currentZaloChatRow.selected_id_nv || "");
        formData.append("ma_nv", maNvSql);
        formData.append("ten_nv", currentZaloChatRow.ten_nv || currentZaloChatRow.selected_ten_nv || "");
        formData.append("selected_id_nv", currentZaloChatRow.selected_id_nv || "");
        formData.append("selected_ma_nv", currentZaloChatRow.selected_ma_nv || "");
        formData.append("selected_ten_nv", currentZaloChatRow.selected_ten_nv || "");

        if (file) {
          // Gửi FILE THẬT trực tiếp tới Webhook n8n bằng multipart/form-data.
          // Tạo lại File từ byte thật để tránh blob URL / tham chiếu tạm.
          const bytes = await file.arrayBuffer();
          const freshFile = new File([bytes], file.name || "attachment", {
            type: file.type || "application/octet-stream",
            lastModified: Date.now()
          });

          formData.append("attachment_name", freshFile.name);
          formData.append("attachment_type", freshFile.type || "application/octet-stream");
          formData.append("attachment_size", String(freshFile.size || 0));

          if ((freshFile.type || "").startsWith("image/")) {
            // ẢNH => n8n nhận tại $binary.data
            formData.append("data", freshFile, freshFile.name);
            formData.append("attachment_kind", "image");
            formData.append("loaigui", "image");
          } else if ((freshFile.type || "").startsWith("video/")) {
            // VIDEO => n8n nhận tại $binary.data
            formData.append("data", freshFile, freshFile.name);
            formData.append("attachment_kind", "video");
            formData.append("loaigui", "video");
          } else {
            formData.append("attachment_kind", "text");
            formData.append("loaigui", "text");
          }

          console.log("[ZALO] FILE GỬI WEBHOOK:", {
            field: "data",
            name: freshFile.name,
            type: freshFile.type,
            size: freshFile.size
          });
        } else {
          formData.append("attachment_name", "");
          formData.append("attachment_type", "");
          formData.append("attachment_size", "0");
          formData.append("attachment_kind", "text");
          formData.append("loaigui", "text");
        }

        // VIDEO dùng XMLHttpRequest; TEXT / IMAGE dùng fetch.
        let responseStatus = 0;
        let responseText = "";

        if (file && String(file.type || "").startsWith("video/")) {
          const xhrResult = await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("POST", AUTO_TINNHAN_WEBHOOK_URL, true);
            xhr.timeout = 120000;

            xhr.onload = () => {
              const bodyText = xhr.responseText || "";
              if (xhr.status >= 200 && xhr.status < 300) {
                resolve({ status: xhr.status, text: bodyText });
              } else {
                reject(new Error("Webhook lỗi HTTP " + xhr.status + (bodyText ? ": " + bodyText : "")));
              }
            };

            xhr.onerror = () =>
              reject(new Error("Không kết nối được webhook guitin_autozalo khi gửi video."));

            xhr.ontimeout = () =>
              reject(new Error("Gửi video quá 120 giây chưa nhận được phản hồi."));

            xhr.send(formData);
          });

          responseStatus = xhrResult.status;
          responseText = xhrResult.text;
        } else {
          const resp = await fetch(AUTO_TINNHAN_WEBHOOK_URL, {
            method: "POST",
            body: formData
          });

          responseStatus = resp.status;
          responseText = await resp.text();

          if (!resp.ok) {
            throw new Error(responseText || "Webhook lỗi HTTP " + resp.status);
          }
        }

        let result = {};

        try {
          result = responseText ? JSON.parse(responseText) : {};
        } catch (error) {
          result = { raw: responseText };
        }

        console.log("ĐÃ GỬI WEBHOOK ZALO CHAT:", {
          ma_kh: currentZaloChatRow.ma_kh,
          conversation_id: currentZaloChatRow.conversation_id,
          id_nv: currentZaloChatRow.selected_id_nv,
          ten_nv: currentZaloChatRow.selected_ten_nv
        });

        showNotice(getWebhookDisplayMessage(result, "Đã gửi Zalo chat cho " + currentZaloChatRow.ma_kh));
        closeZaloChat();
      } catch (error) {
        console.error("Lỗi gửi Zalo chat:", error);
        showNotice("Lỗi gửi Zalo chat: " + (error.message || JSON.stringify(error)), "error", 3500);
      } finally {
        zaloChatSendBtn.disabled = false;
        zaloChatSendBtn.textContent = "Gửi";
      }
    }


    async function initSupabase() {
      try {
        console.log("Đang lấy cấu hình Supabase...");

        let supabaseUrl = "";
        let supabaseAnon = "";

        try {
          const resp = await fetch("/api/getConfig", {
            headers: {
              "x-internal-key": window.getInternalKey ? window.getInternalKey() : ""
            }
          });

          if (resp.ok) {
            const cfg = await resp.json();
            supabaseUrl = cfg.url || "";
            supabaseAnon = cfg.anon || cfg.key || "";
          }
        } catch (error) {
          console.warn("Không gọi được /api/getConfig trực tiếp:", error);
        }

        if ((!supabaseUrl || !supabaseAnon) && window.configReady) {
          await window.configReady;

          if (typeof window.getConfig === "function") {
            const urlValue = window.getConfig("url");
            const anonValue = window.getConfig("anon");

            if (typeof urlValue === "string") {
              supabaseUrl = supabaseUrl || urlValue;
            }

            if (typeof anonValue === "string") {
              supabaseAnon = supabaseAnon || anonValue;
            }
          }
        }

        if (!supabaseUrl || !supabaseAnon) {
          console.error("Chưa lấy được Supabase URL hoặc anon key.");
          return;
        }

        SUPABASE_REST_URL = supabaseUrl;
        SUPABASE_REST_ANON = supabaseAnon;

        supabaseClient = window.supabase.createClient(supabaseUrl, supabaseAnon);
      } catch (error) {
        console.error("Lỗi initSupabase:", error);
        console.error(error.message || "Không lấy được cấu hình.");
      }
    }


    function normalizeKiotStaffId(value) {
      if (value === null || value === undefined) {
        return "";
      }

      if (typeof value === "number") {
        if (!Number.isFinite(value)) {
          return "";
        }

        if (Number.isInteger(value)) {
          return String(value);
        }

        return String(value).trim().replace(/\.0$/, "");
      }

      return String(value || "").trim().replace(/\.0$/, "");
    }

    async function loadStaffFromSupabase() {
      if (!supabaseClient) {
        return;
      }

      const { data, error } = await supabaseClient
        .from(TABLE_NHAN_VIEN)
        .select("ma_nv, id_nv, ten_nv")
        .not("id_nv", "is", null)
        .not("ma_nv", "is", null)
        .order("ten_nv", { ascending: true });

      if (error) {
        console.error("Lỗi tải nhân viên:", error);

        if (typeof showNotice === "function") {
          showNotice("Lỗi tải nhân viên: " + (error.message || JSON.stringify(error)), "error", 3500);
        }

        return;
      }

      staffRows = (data || [])
        .map(function (item) {
          const maNv = String(item.ma_nv || "").trim();
          const idNv = normalizeKiotStaffId(item.id_nv);

          return {
            // ma_nv là mã nhân viên nội bộ để lưu vào kv_khachhang.ma_nv.
            ma_nv: maNv,

            // id_nv là ID nhân viên KiotViet, chỉ dùng để lọc và gửi kèm webhook.
            id_nv: idNv,

            ten_nv: String(item.ten_nv || maNv || idNv || "").trim()
          };
        })
        .filter(function (item) {
          // Chỉ hiện nhân viên đã có cả ma_nv và ID KiotViet id_nv.
          return item.ma_nv !== "" && item.id_nv !== "";
        });

      renderStaffDropdown();

      if (customers.length > 0) {
        renderCustomers();
      }
    }


    function renderStaffDropdown() {
      staffDropdownMenu.innerHTML = `
        <label>
          <input type="checkbox" class="staff-option" value="all" checked />
          Tất cả nhân viên
        </label>
      `;

      staffRows.forEach(function (staff) {
        if (!staff.id_nv) {
          return;
        }

        const label = document.createElement("label");

        label.innerHTML = `
          <input
            type="checkbox"
            class="staff-option"
            value="${escapeHtml(staff.id_nv)}"
            data-ma-nv="${escapeHtml(staff.ma_nv || "")}"
            data-id-nv="${escapeHtml(staff.id_nv || "")}"
            data-name="${escapeHtml(staff.ten_nv)}"
          />
          ${escapeHtml(staff.ten_nv)}
        `;

        staffDropdownMenu.appendChild(label);
      });

      bindStaffOptionEvents();
      updateStaffButtonText();
    }

    function bindStaffOptionEvents() {
      getStaffOptions().forEach(function (option) {
        option.addEventListener("change", function () {
          handleStaffChange(option);
          updateStaffButtonText();
          loadCustomersFromSupabase(1);
        });
      });
    }

    function getStaffByIdNv(idNv) {
      const code = normalizeKiotStaffId(idNv).toLowerCase();

      return staffRows.find(function (staff) {
        return normalizeKiotStaffId(staff.id_nv).toLowerCase() === code;
      }) || null;
    }

    function getStaffNameByIdNv(idNv) {
      const found = getStaffByIdNv(idNv);
      return found ? found.ten_nv : idNv;
    }

    function getStaffNameByCode(maNv) {
      const code = String(maNv || "").trim().toLowerCase();

      const found = staffRows.find(function (staff) {
        return String(staff.ma_nv || "").trim().toLowerCase() === code;
      });

      return found ? found.ten_nv : maNv;
    }

    function getStaffByAnyCode(value) {
      const code = normalizeKiotStaffId(value).toLowerCase();
      if (!code) {
        return null;
      }

      return staffRows.find(function (staff) {
        return normalizeKiotStaffId(staff.id_nv).toLowerCase() === code ||
               String(staff.ma_nv || "").trim().toLowerCase() === code;
      }) || null;
    }

    function getCustomerStaffIds(maKh) {
      const customer = getCustomerByMaKh(maKh);
      if (!customer) {
        return [];
      }

      const savedCode = normalizeKiotStaffId(customer.ma_nv || customer.id_nv);
      if (!savedCode) {
        return [];
      }

      const staff = getStaffByAnyCode(savedCode);
      return [staff ? normalizeKiotStaffId(staff.id_nv) : savedCode];
    }

    function getCustomerStaffRows(maKh) {
      const customer = getCustomerByMaKh(maKh);
      if (!customer) {
        return [];
      }

      const savedCode = normalizeKiotStaffId(customer.ma_nv || customer.id_nv);
      if (!savedCode) {
        return [];
      }

      const staff = getStaffByAnyCode(savedCode);
      const idNv = staff ? normalizeKiotStaffId(staff.id_nv) : savedCode;

      return [{
        id_nv: idNv,
        ma_nv: staff ? staff.ma_nv : savedCode,
        ten_nv: staff ? staff.ten_nv : savedCode
      }];
    }

    async function loadCustomerStaffAssignments(maKhList) {
      // Không dùng bảng kv_khachhang_nhanvien nữa.
      // Nhân viên phụ trách lấy trực tiếp từ kv_khachhang.ma_nv.
      customers.forEach(function (customer) {
        const savedCode = normalizeKiotStaffId(customer.ma_nv || customer.id_nv);
        const staff = getStaffByAnyCode(savedCode);
        const idNv = staff ? normalizeKiotStaffId(staff.id_nv) : savedCode;

        customer.id_nv = idNv || null;
        customer.ma_nv = savedCode || null;
        customer.ten_nv = staff ? staff.ten_nv : (savedCode || null);
      });
    }

    function renderStaffSelect(maKh) {
      const currentId = getCustomerStaffIds(maKh)[0] || "";

      const options = [
        `<option value=""> </option>`,
        ...staffRows.map(function (staff) {
          const idNv = normalizeKiotStaffId(staff.id_nv);
          const label = staff.ten_nv || idNv;
          const selected = idNv && idNv === currentId ? " selected" : "";

          return `<option value="${escapeHtml(idNv)}"${selected}>${escapeHtml(label)}</option>`;
        })
      ].join("");

      return `
        <select
          class="staff-cell-select"
          data-ma-kh="${escapeHtml(maKh || "")}"          
          onchange="saveCustomerStaffAssignment('${escapeJs(maKh)}', this.value)"
        >
          ${options}
        </select>
      `;
    }

    function updateCustomerStaffEditorUI(maKh) {
      const maKhText = String(maKh || "").trim();
      const currentId = getCustomerStaffIds(maKhText)[0] || "";

      document.querySelectorAll(`.staff-cell-select[data-ma-kh="${cssEscapeValue(maKhText)}"]`).forEach(function (select) {
        select.value = currentId;
      });
    }

    function cssEscapeValue(value) {
      if (window.CSS && typeof window.CSS.escape === "function") {
        return window.CSS.escape(String(value || ""));
      }

      return String(value || "").replaceAll("\\", "\\\\").replaceAll('"', '\"');
    }

    // Giữ tên hàm cũ để không phải đổi nhiều chỗ render.
    // Bản mới không dùng popup/chip nữa; dùng select native để nhẹ và nhanh hơn.
    function renderStaffChips(maKh) {
      const row = getCustomerStaffRows(maKh)[0] || null;
      return escapeHtml(row ? (row.ten_nv || row.ma_nv || row.id_nv || "") : "");
    }

    function closeCustomerStaffPicker() {
      const oldPicker = document.getElementById("staffChipPicker");
      if (oldPicker) {
        oldPicker.remove();
      }

      activeStaffPicker = null;
    }

    function openCustomerStaffPicker(maKh, anchorEl, event) {
      // Không dùng nữa. Nhân viên phụ trách đã chuyển sang select native.
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    async function removeCustomerStaff(maKh, idNv, event) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }

      await saveCustomerStaffAssignment(maKh, "");
    }
    async function saveCustomerStaffAssignment(maKh, selectedIdNv) {
      const maKhText = String(maKh || "").trim();
      const idNv = normalizeKiotStaffId(selectedIdNv);

      if (!maKhText) {
        return;
      }

      if (!supabaseClient) {
        showNotice("Supabase chưa sẵn sàng.", "error", 2500);
        return;
      }

      const found = getCustomerByMaKh(maKhText);
      const staff = idNv ? getStaffByAnyCode(idNv) : null;
      const valueToSave = idNv || null;

      try {
        const { error } = await supabaseClient
          .from(TABLE_KHACH_HANG_NHANVIEN)
          .update({ ma_nv: valueToSave })
          .eq("ma_kh", maKhText);

        if (error) {
          throw error;
        }

        if (found) {
          found.ma_nv = valueToSave;
          found.id_nv = staff ? normalizeKiotStaffId(staff.id_nv) : valueToSave;
          found.ten_nv = staff ? staff.ten_nv : null;
        }

        updateCustomerStaffEditorUI(maKhText);
        renderCustomers();

showNotice(valueToSave
          ? "Đã cập nhật nhân viên phụ trách cho " + maKhText
          : "Đã bỏ nhân viên phụ trách của " + maKhText,
          "ok",
          1800
        );
      } catch (error) {
        console.error("Lỗi lưu ma_nv vào kv_khachhang:", error);
        showNotice("Lỗi lưu nhân viên: " + (error.message || JSON.stringify(error)), "error", 4500);
        if (found) {
          updateCustomerStaffEditorUI(maKhText);
        }
      }
    }

    async function saveCustomerXungHo(uidFrom, value, selectEl) {
      const uidFromText = String(uidFrom || "").trim();
      const xungHo = String(value || "").trim();

      if (!uidFromText) {
        showNotice("Thiếu uid_from nên không thể cập nhật xưng hô.", "error", 3000);
        return;
      }

      if (!supabaseClient) {
        showNotice("Supabase chưa sẵn sàng.", "error", 2500);
        return;
      }

      if (selectEl) {
        selectEl.classList.add("saving");
        selectEl.disabled = true;
      }

      try {
        const { error } = await supabaseClient
          .from(TABLE_KHACH_HANG_NHANVIEN)
          .update({ xung_ho: xungHo || null })
          .eq("uid_from", uidFromText);

        if (error) {
          throw error;
        }

        customers.forEach(function (item) {
          if (String(item.uid_from || "").trim() === uidFromText) {
            item.xung_ho = xungHo;
          }
        });

        selectedCustomerRowsMap.forEach(function (item, key) {
          if (String(item.uid_from || "").trim() === uidFromText) {
            item.xung_ho = xungHo;
            selectedCustomerRowsMap.set(key, item);
          }
        });

        showNotice(
          xungHo ? "Đã cập nhật xưng hô: " + xungHo : "Đã xóa xưng hô.",
          "ok",
          1600
        );

      } catch (error) {
        console.error("[XUNG_HO UPDATE ERROR]", error);

        showNotice(
          "Lỗi cập nhật xưng hô: " +
          (error.message || JSON.stringify(error)),
          "error",
          4500
        );

        try {
          await loadCustomersFromSupabase(currentPage);
        } catch (e) {}

      } finally {
        if (selectEl) {
          selectEl.classList.remove("saving");
          selectEl.disabled = false;
        }
      }
    }

    window.saveCustomerXungHo = saveCustomerXungHo;

    // =========================================================
    // MÔ TẢ: NHẬP TRỰC TIẾP, RỜI Ô / ENTER THÌ TỰ LƯU
    // Dùng uid_from làm KEY duy nhất để xác định đúng dòng cần UPDATE.
    // =========================================================
    async function saveCustomerMoTa(uidFrom, value, inputEl) {
      const uidFromText = String(uidFrom || "").trim();
      const moTa = String(value || "").trim();
      const oldValue = String(inputEl?.dataset?.oldValue || "").trim();

      if (!uidFromText) {
        showNotice("Thiếu uid_from nên không thể cập nhật mô tả.", "error", 3000);
        if (inputEl) inputEl.value = oldValue;
        return;
      }

      if (!supabaseClient) {
        showNotice("Supabase chưa sẵn sàng.", "error", 2500);
        return;
      }

      // Không thay đổi thì không gửi UPDATE.
      if (oldValue === moTa) {
        return;
      }

      if (inputEl) {
        inputEl.classList.add("saving");
        inputEl.disabled = true;
      }

      try {
        const { error } = await supabaseClient
          .from(TABLE_KHACH_HANG_NHANVIEN)
          .update({ mo_ta: moTa || null })
          .eq("uid_from", uidFromText);

        if (error) {
          throw error;
        }

        // Đồng bộ dữ liệu đang hiển thị trong RAM theo đúng uid_from.
        customers.forEach(function (item) {
          if (String(item.uid_from || "").trim() === uidFromText) {
            item.mo_ta = moTa;
          }
        });

        // Đồng bộ cả danh sách khách đã tick chọn.
        selectedCustomerRowsMap.forEach(function (item, key) {
          if (String(item.uid_from || "").trim() === uidFromText) {
            item.mo_ta = moTa;
            selectedCustomerRowsMap.set(key, item);
          }
        });

        if (inputEl) {
          inputEl.dataset.oldValue = moTa;
          inputEl.title = moTa;
        }

        showNotice(
          moTa ? "Đã cập nhật mô tả." : "Đã xóa mô tả.",
          "ok",
          1400
        );

      } catch (error) {
        console.error("[MO_TA UPDATE ERROR]", error);

        if (inputEl) {
          inputEl.value = oldValue;
        }

        showNotice(
          "Lỗi cập nhật mô tả: " +
          (error.message || JSON.stringify(error)),
          "error",
          4500
        );

      } finally {
        if (inputEl) {
          inputEl.classList.remove("saving");
          inputEl.disabled = false;
        }
      }
    }

    window.saveCustomerMoTa = saveCustomerMoTa;

    // =========================================================
    // HỎI CHĂM SÓC: NHẬP TRỰC TIẾP, RỜI Ô / ENTER THÌ TỰ LƯU
    // Dùng uid_from làm KEY duy nhất, giống cột Mô tả.
    // =========================================================
    async function saveCustomerHoiChamSoc(uidFrom, value, inputEl) {
      const uidFromText = String(uidFrom || "").trim();
      const hoiChamSoc = String(value || "").trim();
      const oldValue = String(inputEl?.dataset?.oldValue || "").trim();

      if (!uidFromText) {
        showNotice("Thiếu uid_from nên không thể cập nhật hỏi chăm sóc.", "error", 3000);
        if (inputEl) inputEl.value = oldValue;
        return;
      }

      if (!supabaseClient) {
        showNotice("Supabase chưa sẵn sàng.", "error", 2500);
        return;
      }

      if (oldValue === hoiChamSoc) {
        return;
      }

      if (inputEl) {
        inputEl.classList.add("saving");
        inputEl.disabled = true;
      }

      try {
        const { error } = await supabaseClient
          .from(TABLE_KHACH_HANG_NHANVIEN)
          .update({ hoi_cham_soc: hoiChamSoc || null })
          .eq("uid_from", uidFromText);

        if (error) {
          throw error;
        }

        customers.forEach(function (item) {
          if (String(item.uid_from || "").trim() === uidFromText) {
            item.hoi_cham_soc = hoiChamSoc;
          }
        });

        selectedCustomerRowsMap.forEach(function (item, key) {
          if (String(item.uid_from || "").trim() === uidFromText) {
            item.hoi_cham_soc = hoiChamSoc;
            selectedCustomerRowsMap.set(key, item);
          }
        });

        if (inputEl) {
          inputEl.dataset.oldValue = hoiChamSoc;
          inputEl.title = hoiChamSoc;
        }

        showNotice(
          hoiChamSoc ? "Đã cập nhật hỏi chăm sóc." : "Đã xóa hỏi chăm sóc.",
          "ok",
          1400
        );

      } catch (error) {
        console.error("[HOI_CHAM_SOC UPDATE ERROR]", error);

        if (inputEl) {
          inputEl.value = oldValue;
        }

        showNotice(
          "Lỗi cập nhật hỏi chăm sóc: " +
          (error.message || JSON.stringify(error)),
          "error",
          4500
        );

      } finally {
        if (inputEl) {
          inputEl.classList.remove("saving");
          inputEl.disabled = false;
        }
      }
    }

    window.saveCustomerHoiChamSoc = saveCustomerHoiChamSoc;

    function toggleChanDungKhCell(cellEl, event) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }

      if (!cellEl) return;

      const wasExpanded = cellEl.classList.contains("expanded");

      document.querySelectorAll(".chan-dung-kh-cell.expanded").forEach(function (cell) {
        if (cell !== cellEl) {
          cell.classList.remove("expanded");
        }
      });

      cellEl.classList.toggle("expanded", !wasExpanded);
    }

    window.toggleChanDungKhCell = toggleChanDungKhCell;



    // =========================================================
    // FACEBOOK: NHẬP TRỰC TIẾP, RỜI Ô / ENTER THÌ TỰ LƯU
    // Dùng uid_from làm KEY duy nhất để xác định đúng dòng cần UPDATE.
    // =========================================================
    function normalizeFacebookUrl(value) {
      const text = String(value || "").trim();
      if (!text) return "";

      if (/^https?:\/\//i.test(text)) return text;
      return "https://" + text.replace(/^\/+/, "");
    }

    async function saveCustomerFacebook(uidFrom, value, inputEl) {
      const uidFromText = String(uidFrom || "").trim();
      const facebook = String(value || "").trim();
      const oldValue = String(inputEl?.dataset?.oldValue || "").trim();

      if (!uidFromText) {
        showNotice("Thiếu uid_from nên không thể cập nhật Facebook.", "error", 3000);
        if (inputEl) inputEl.value = oldValue;
        return;
      }

      if (!supabaseClient) {
        showNotice("Supabase chưa sẵn sàng.", "error", 2500);
        return;
      }

      if (oldValue === facebook) {
        updateFacebookViewButton(inputEl, facebook);
        return;
      }

      if (inputEl) {
        inputEl.classList.add("saving");
        inputEl.disabled = true;
      }

      try {
        const { error } = await supabaseClient
          .from(TABLE_KHACH_HANG_NHANVIEN)
          .update({ facebook: facebook || null })
          .eq("uid_from", uidFromText);

        if (error) throw error;

        customers.forEach(function (item) {
          if (String(item.uid_from || "").trim() === uidFromText) {
            item.facebook = facebook;
          }
        });

        selectedCustomerRowsMap.forEach(function (item, key) {
          if (String(item.uid_from || "").trim() === uidFromText) {
            item.facebook = facebook;
            selectedCustomerRowsMap.set(key, item);
          }
        });

        if (inputEl) {
          inputEl.dataset.oldValue = facebook;
          inputEl.title = facebook;
          updateFacebookViewButton(inputEl, facebook);
        }

        showNotice(
          facebook ? "Đã cập nhật Facebook." : "Đã xóa Facebook.",
          "ok",
          1400
        );

      } catch (error) {
        console.error("[FACEBOOK UPDATE ERROR]", error);

        if (inputEl) {
          inputEl.value = oldValue;
          updateFacebookViewButton(inputEl, oldValue);
        }

        showNotice(
          "Lỗi cập nhật Facebook: " +
          (error.message || JSON.stringify(error)),
          "error",
          4500
        );

      } finally {
        if (inputEl) {
          inputEl.classList.remove("saving");
          inputEl.disabled = false;
        }
      }
    }

    function updateFacebookViewButton(inputEl, value) {
      const wrap = inputEl?.closest(".facebook-cell-wrap");
      const link = wrap?.querySelector(".facebook-view-btn");
      if (!link) return;

      const url = normalizeFacebookUrl(value);
      link.href = url || "#";
      link.classList.toggle("disabled", !url);
      link.setAttribute("aria-disabled", url ? "false" : "true");
    }

    window.saveCustomerFacebook = saveCustomerFacebook;
    window.normalizeFacebookUrl = normalizeFacebookUrl;


    function updateFloatingSaveBar() {
      const count = Object.keys(pendingStaffChanges).length;

      if (count <= 0) {
        floatingSaveBar.classList.add("hidden");
        saveMessage.textContent = "";
        return;
      }

      floatingSaveBar.classList.remove("hidden");
      changedCountText.textContent = `${count} thay đổi`;
    }

    function getDbSortField() {
      // Map tên cột trên giao diện sang tên cột thật trong Supabase.
      // Quan trọng: Supabase phải order trước rồi mới range/phân trang.
      if (sortField === "cong_no") return "congno";
      if (sortField === "sdt") return "dien_thoai";
      if (sortField === "xung_ho") return "xung_ho";
      if (sortField === "ma_nv") return "ma_nv";
      if (sortField === "ngay_chat_cuoi") return "ngay_chat_cuoi";
      if (sortField === "conversation_id") return "conversation_id";
      if (sortField === "alias_name") return "alias_name";
      if (sortField === "zalo_name") return "zalo_name";
      if (sortField === "ten_kh") return "ten_kh";
      if (sortField === "ma_kh") return "ma_kh";
      if (sortField === "reminderid") return "reminderid";
      if (sortField === "gio_hen") return "gio_hen";

      return "ma_kh";
    }

    function getDbSortAscending() {
      return sortDirection !== "desc";
    }

    function setCustomerLoading(isLoading) {
      isLoadingCustomers = isLoading;

      if (isLoading) {
        customerBody.classList.add("loading");
        searchBtn.classList.add("loading");

        firstPageBtn.disabled = true;
        prevPageBtn.disabled = true;
        nextPageBtn.disabled = true;
        lastPageBtn.disabled = true;
        pageSizeSelect.disabled = true;
        pageInput.disabled = true;

        if (!customers || customers.length === 0) {
          customerBody.innerHTML = `
            <tr>
              <td colspan="19">Đang tải danh sách khách hàng...</td>
            </tr>
          `;
        }
      } else {
        customerBody.classList.remove("loading");
        searchBtn.classList.remove("loading");

        pageSizeSelect.disabled = false;
        pageInput.disabled = false;

        updatePagination();
      }
    }

    async function refreshCustomersSmooth() {
      customerProductCache = {};
      openedProductMaKh = "";

      if (isLoadingCustomers) {
        return;
      }

      if (!supabaseClient) {
        showNotice("Supabase chưa sẵn sàng.", "error", 2500);
        return;
      }

      if (refreshBtn) {
        refreshBtn.disabled = true;
        refreshBtn.classList.add("loading");
        refreshBtn.textContent = "Đang làm mới...";
      }

      try {
        await loadCustomersFromSupabase(currentPage);
        showNotice("Đã làm mới dữ liệu.");
      } catch (error) {
        console.error("Lỗi làm mới:", error);
        showNotice("Lỗi làm mới: " + (error.message || JSON.stringify(error)), "error", 3500);
      } finally {
        if (refreshBtn) {
          refreshBtn.disabled = false;
          refreshBtn.classList.remove("loading");
          refreshBtn.textContent = "↻ Làm mới";
        }
      }
    }

    async function loadCustomersFromSupabase(page = 1, options = {}) {
      const silent = options?.silent === true;

      if (isLoadingCustomers) {
        return;
      }

      if (!supabaseClient) {
        if (!silent) {
          customerBody.innerHTML = `
            <tr>
              <td colspan="19">Supabase chưa sẵn sàng.</td>
            </tr>
          `;
        }
        return;
      }

      currentPage = page;

      const from = (currentPage - 1) * pageSize;
      const to = from + pageSize - 1;
      const keyword = searchInput.value.trim();
      const selectedStaffDbCodes = getSelectedStaffDbCodes();

      if (silent) {
        isLoadingCustomers = true;
      } else {
        setCustomerLoading(true);
      }

      const dbSortField = getDbSortField();
      const ascending = getDbSortAscending();

      let query = supabaseClient
        .from(TABLE_KHACH_HANG)
        .select("ma_kh, ten_kh, zalo_name, alias_name, avatar, dien_thoai, xung_ho, congno, ma_nv, ngay_chat_cuoi, conversation_id, contact_id, uid_from, reminderid, gio_hen, chan_dung_kh, hoi_cham_soc", { count: "exact" })
        .order(dbSortField, { ascending: ascending, nullsFirst: false });

      query = applySearchAllColumns(query, keyword);

      if (selectedStaffDbCodes.length > 0) {
        query = query.in("ma_nv", selectedStaffDbCodes);
      }

      query = query.range(from, to);

      const { data, error, count } = await query;

      if (error) {
        if (String(error.message || "").includes("ma_nv")) {
          if (silent) {
            isLoadingCustomers = false;
          } else {
            setCustomerLoading(false);
          }
          return loadCustomersWithoutStaff(page, { silent });
        }

        customerBody.innerHTML = `
          <tr>
            <td colspan="19">
              Lỗi tải dữ liệu: ${escapeHtml(error.message || JSON.stringify(error))}
            </td>
          </tr>
        `;

        if (silent) {
          isLoadingCustomers = false;
        } else {
          setCustomerLoading(false);
        }
        return;
      }

      totalRows = count || 0;

      customers = (data || []).map(function (item) {
        return {
          ma_kh: item.ma_kh || "",
          ten_kh: item.ten_kh || "",
          zalo_name: item.zalo_name || "",
          alias_name: item.alias_name || "",
          avatar: item.avatar || "",
          sdt: item.dien_thoai || "",
          xung_ho: item.xung_ho || "",
          cong_no: item.congno || 0,
          ma_nv: normalizeNullableMaNv(item.ma_nv),
          ngay_chat_cuoi: item.ngay_chat_cuoi || null,
          conversation_id: item.conversation_id || null,
          contact_id: item.contact_id || null,
          uid_from: item.uid_from || null,
          reminderid: normalizeBigintOrNull(item.reminderid),
          gio_hen: normalizeTimestampOrNull(item.gio_hen),
          chan_dung_kh: item.chan_dung_kh == null ? "" : String(item.chan_dung_kh),
          hoi_cham_soc: item.hoi_cham_soc == null ? "" : String(item.hoi_cham_soc)
        };
      });

      await loadCustomerStaffAssignments(customers.map(function (item) { return item.ma_kh; }));
      await loadSalonInfoForCustomers(customers);
      await loadCustomerDescriptions(customers);
      await loadReminderInfoForCustomers(customers);
      rememberSelectedRowsFromCurrentPage();
      renderCustomers();

      if (silent) {
        isLoadingCustomers = false;
        updatePagination();
      } else {
        setCustomerLoading(false);
      }
    }



    async function loadSalonInfoForCustomers(customerRows) {
      if (!supabaseClient || !Array.isArray(customerRows) || customerRows.length === 0) {
        return;
      }

      const maKhList = Array.from(new Set(
        customerRows
          .map(function (item) { return String(item?.ma_kh || "").trim(); })
          .filter(Boolean)
      ));

      if (maKhList.length === 0) return;

      const { data, error } = await supabaseClient
        .from(VIEW_PHAN_TICH_SALON)
        .select("ma_kh, so_luong_guong_ghe, mo_ta")
        .in("ma_kh", maKhList);

      if (error) {
        console.warn("[PHAN_TICH_SALON] Không tải được dữ liệu:", error);
        return;
      }

      const salonMap = new Map();

      (data || []).forEach(function (row) {
        const key = String(row?.ma_kh || "").trim();
        if (!key) return;

        // Nếu một mã KH có nhiều dòng thì ưu tiên dòng đầu có dữ liệu.
        if (!salonMap.has(key)) {
          salonMap.set(key, row);
        } else {
          const old = salonMap.get(key) || {};
          salonMap.set(key, {
            ma_kh: key,
            so_luong_guong_ghe:
              old.so_luong_guong_ghe ?? row.so_luong_guong_ghe ?? null,
            mo_ta:
              String(old.mo_ta || "").trim()
                ? old.mo_ta
                : (row.mo_ta ?? null)
          });
        }
      });

      customerRows.forEach(function (item) {
        const key = String(item?.ma_kh || "").trim();
        const salon = salonMap.get(key);

        item.so_luong_guong_ghe = salon?.so_luong_guong_ghe ?? null;
        item.mo_ta = salon?.mo_ta ?? "";
      });
    }


    // Đọc mô tả đã chỉnh tay từ bảng thật kv_khachhang_nhanvien.
    // uid_from là KEY dùng để ghép đúng dòng, không ghép theo ma_kh/conversation_id/ma_nv.
    // Hàm này chạy SAU loadSalonInfoForCustomers để mô tả chỉnh tay luôn được ưu tiên.
    async function loadCustomerDescriptions(customerRows) {
      if (!supabaseClient || !Array.isArray(customerRows) || customerRows.length === 0) {
        return;
      }

      const uidFromList = Array.from(new Set(
        customerRows
          .map(function (item) { return String(item?.uid_from || "").trim(); })
          .filter(Boolean)
      ));

      if (uidFromList.length === 0) return;

      const { data, error } = await supabaseClient
        .from(TABLE_KHACH_HANG_NHANVIEN)
        .select("uid_from, mo_ta, facebook, hoi_cham_soc")
        .in("uid_from", uidFromList);

      if (error) {
        console.warn("[MO_TA] Không tải được mô tả từ kv_khachhang_nhanvien:", error);
        return;
      }

      const rowByUid = new Map();

      (data || []).forEach(function (row) {
        const uid = String(row?.uid_from || "").trim();
        if (!uid) return;
        rowByUid.set(uid, row);
      });

      customerRows.forEach(function (item) {
        const uid = String(item?.uid_from || "").trim();
        if (!uid || !rowByUid.has(uid)) return;

        const row = rowByUid.get(uid) || {};
        const moTaValue = row.mo_ta;

        // null nghĩa là chưa có mô tả chỉnh tay; giữ mô tả từ sql_phantich_salon.
        if (moTaValue !== undefined && moTaValue !== null) {
          item.mo_ta = String(moTaValue);
        }

        // Facebook lấy từ bảng thật kv_khachhang_nhanvien.
        item.facebook = row.facebook == null ? "" : String(row.facebook);
      });
    }


    async function loadReminderInfoForCustomers(customerRows) {
      if (!supabaseClient || !Array.isArray(customerRows) || customerRows.length === 0) {
        return;
      }

      const ids = Array.from(new Set(
        customerRows
          .map(function (item) {
            return normalizeBigintOrNull(item?.conversation_id);
          })
          .filter(Boolean)
      ));

      if (ids.length === 0) return;

      const { data, error } = await supabaseClient
        .from(TABLE_KHACH_HANG_NHANVIEN_GUITIN)
        .select("conversation_id, reminderid, gio_hen")
        .in("conversation_id", ids);

      if (error) {
        console.warn("[REMINDER] Không tải được reminderid/gio_hen:", error);
        return;
      }

      const map = new Map();

      (data || []).forEach(function (row) {
        const key = normalizeBigintOrNull(row.conversation_id);
        if (!key) return;

        map.set(String(key), {
          reminderid: normalizeBigintOrNull(row.reminderid),
          gio_hen: normalizeTimestampOrNull(row.gio_hen)
        });
      });

      customerRows.forEach(function (item) {
        const key = normalizeBigintOrNull(item?.conversation_id);
        const reminder = key ? map.get(String(key)) : null;

        if (item.reminderid == null) {
          item.reminderid = reminder?.reminderid ?? null;
        }

        if (item.gio_hen == null) {
          item.gio_hen = reminder?.gio_hen ?? null;
        }
      });
    }

    async function loadCustomersWithoutStaff(page = 1, options = {}) {
      const silent = options?.silent === true;

      if (isLoadingCustomers || !supabaseClient) {
        return;
      }

      currentPage = page;

      const from = (currentPage - 1) * pageSize;
      const to = from + pageSize - 1;
      const keyword = searchInput.value.trim();

      if (silent) {
        isLoadingCustomers = true;
      } else {
        setCustomerLoading(true);
      }

      const dbSortField = getDbSortField();
      const ascending = getDbSortAscending();

      let query = supabaseClient
        .from(TABLE_KHACH_HANG)
        .select("ma_kh, ten_kh, zalo_name, alias_name, avatar, dien_thoai, xung_ho, congno, ngay_chat_cuoi, conversation_id, contact_id, uid_from, reminderid, gio_hen, chan_dung_kh, hoi_cham_soc", { count: "exact" })
        .order(dbSortField, { ascending: ascending, nullsFirst: false })
        .range(from, to);

      query = applySearchAllColumns(query, keyword);

      const { data, error, count } = await query;

      if (error) {
        customerBody.innerHTML = `
          <tr>
            <td colspan="19">
              Lỗi tải dữ liệu: ${escapeHtml(error.message || JSON.stringify(error))}
            </td>
          </tr>
        `;

        if (silent) {
          isLoadingCustomers = false;
        } else {
          setCustomerLoading(false);
        }
        return;
      }

      totalRows = count || 0;

      customers = (data || []).map(function (item) {
        return {
          ma_kh: item.ma_kh || "",
          ten_kh: item.ten_kh || "",
          zalo_name: item.zalo_name || "",
          alias_name: item.alias_name || "",
          avatar: item.avatar || "",
          sdt: item.dien_thoai || "",
          xung_ho: item.xung_ho || "",
          cong_no: item.congno || 0,
          ma_nv: "",
          ngay_chat_cuoi: item.ngay_chat_cuoi || null,
          conversation_id: item.conversation_id || null,
          contact_id: item.contact_id || null,
          uid_from: item.uid_from || null,
          reminderid: normalizeBigintOrNull(item.reminderid),
          gio_hen: normalizeTimestampOrNull(item.gio_hen),
          chan_dung_kh: item.chan_dung_kh == null ? "" : String(item.chan_dung_kh),
          hoi_cham_soc: item.hoi_cham_soc == null ? "" : String(item.hoi_cham_soc)
        };
      });

      await loadCustomerStaffAssignments(customers.map(function (item) { return item.ma_kh; }));
      await loadSalonInfoForCustomers(customers);
      await loadCustomerDescriptions(customers);
      await loadReminderInfoForCustomers(customers);
      rememberSelectedRowsFromCurrentPage();
      renderCustomers();

      if (silent) {
        isLoadingCustomers = false;
        updatePagination();
      } else {
        setCustomerLoading(false);
      }
    }

    async function saveStaffChanges() {
      const changes = Object.values(pendingStaffChanges);

      if (changes.length === 0) {
        return;
      }

      if (!supabaseClient) {
        saveMessage.textContent = "Supabase chưa sẵn sàng.";
        return;
      }

      saveStaffBtn.disabled = true;
      saveStaffBtn.textContent = "Đang lưu...";
      saveMessage.textContent = "Đang cập nhật mã nhân viên...";

      try {
        for (const change of changes) {
          const { error } = await supabaseClient
            .from(TABLE_KHACH_HANG_NHANVIEN)
            .update({
              ma_nv: change.new_ma_nv || null
            })
            .eq("ma_kh", change.ma_kh);

          if (error) {
            throw error;
          }
        }

        pendingStaffChanges = {};
        saveMessage.textContent = "Đã lưu xong.";

        await loadCustomersFromSupabase(currentPage);

        setTimeout(function () {
          floatingSaveBar.classList.add("hidden");
          saveMessage.textContent = "";
        }, 800);
      } catch (error) {
        console.error("Lỗi lưu mã nhân viên:", error);
        saveMessage.textContent = "Lỗi lưu: " + (error.message || JSON.stringify(error));
      } finally {
        saveStaffBtn.disabled = false;
        saveStaffBtn.textContent = "Lưu";
      }
    }

    function updatePagination() {
      // Khi đang xem khách đã chọn: gom tất cả khách đã chọn về một danh sách,
      // không dùng phân trang Supabase nữa.
      if (showSelectedOnly) {
        const selectedCount = selectedCustomerRowsMap.size;

        pageInput.value = 1;
        pageInput.max = 1;
        pageInfo.textContent = selectedCount > 0
          ? `1 - ${selectedCount} trong ${selectedCount} khách đã chọn`
          : `0 - 0 trong 0 khách đã chọn`;

        firstPageBtn.disabled = true;
        prevPageBtn.disabled = true;
        nextPageBtn.disabled = true;
        lastPageBtn.disabled = true;
        pageInput.disabled = true;
        pageSizeSelect.disabled = true;
        return;
      }

      pageInput.disabled = false;
      pageSizeSelect.disabled = false;

      const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));

      const fromRow = totalRows === 0 ? 0 : ((currentPage - 1) * pageSize) + 1;
      const toRow = Math.min(currentPage * pageSize, totalRows);

      pageInput.value = currentPage;
      pageInput.max = totalPages;

      pageInfo.textContent = `${fromRow} - ${toRow} trong ${totalRows} khách hàng`;

      firstPageBtn.disabled = currentPage <= 1;
      prevPageBtn.disabled = currentPage <= 1;
      nextPageBtn.disabled = currentPage >= totalPages;
      lastPageBtn.disabled = currentPage >= totalPages;
    }

    function safeParseStorage(key, storage) {
      try {
        return JSON.parse(storage.getItem(key) || "null");
      } catch (error) {
        return null;
      }
    }

    function getLoginUser() {
      const nv =
        safeParseStorage("nv", localStorage) ||
        safeParseStorage("chatwoot_crm_user", localStorage) ||
        safeParseStorage("nv_ctx", sessionStorage) ||
        null;

      const maNv = String(nv?.ma_nv || "").trim();
      const tenNv = String(nv?.ten_nv || "").trim();

      if (!maNv) {
        return null;
      }

      return {
        ...(nv || {}),
        ma_nv: maNv,
        ten_nv: tenNv || maNv
      };
    }


    // =========================================================
    // REALTIME: CẬP NHẬT NGAY KHI kv_khachhang_nhanvien THAY ĐỔI
    // - Dùng conversation_id làm khóa chính để tìm đúng dòng.
    // - Nếu không có conversation_id thì fallback theo ma_kh.
    // - Sau event, đọc lại TABLE_KHACH_HANG để lấy dữ liệu hợp nhất mới nhất.
    // =========================================================
    function normalizeRealtimeText(value) {
      return String(value ?? "").trim();
    }

    function findCustomerIndexForRealtime(row) {
      const conversationId = normalizeConversationId(row?.conversation_id);

      if (conversationId) {
        const byConversation = customers.findIndex(function (item) {
          return normalizeConversationId(item?.conversation_id) === conversationId;
        });

        if (byConversation >= 0) {
          return byConversation;
        }
      }

      const maKh = normalizeRealtimeText(row?.ma_kh).toUpperCase();

      if (maKh) {
        return customers.findIndex(function (item) {
          return normalizeRealtimeText(item?.ma_kh).toUpperCase() === maKh;
        });
      }

      return -1;
    }

    async function fetchLatestCustomerForRealtime(row) {
      if (!supabaseClient) return null;

      const conversationId = normalizeConversationId(row?.conversation_id);
      const maKh = normalizeRealtimeText(row?.ma_kh);

      let query = supabaseClient
        .from(TABLE_KHACH_HANG)
        .select(
          "ma_kh, ten_kh, alias_name, avatar, dien_thoai, xung_ho, congno, ma_nv, ngay_chat_cuoi, conversation_id, contact_id, uid_from, reminderid, gio_hen, chan_dung_kh, hoi_cham_soc"
        )
        .limit(1);

      if (conversationId) {
        query = query.eq("conversation_id", conversationId);
      } else if (maKh) {
        query = query.eq("ma_kh", maKh);
      } else {
        return null;
      }

      const { data, error } = await query;

      if (error) {
        console.warn("[REALTIME KH] Không đọc lại được dòng mới nhất:", error);
        return null;
      }

      const item = Array.isArray(data) ? data[0] : null;
      if (!item) return null;

      return {
        ma_kh: item.ma_kh || "",
        ten_kh: item.ten_kh || "",
        alias_name: item.alias_name || "",
        avatar: item.avatar || "",
        sdt: item.dien_thoai || "",
        xung_ho: item.xung_ho || "",
        cong_no: item.congno || 0,
        ma_nv: normalizeNullableMaNv(item.ma_nv),
        ngay_chat_cuoi: item.ngay_chat_cuoi || null,
        conversation_id: item.conversation_id || null,
        contact_id: item.contact_id || null,
        uid_from: item.uid_from || null,
        reminderid: normalizeBigintOrNull(item.reminderid),
        gio_hen: normalizeTimestampOrNull(item.gio_hen),
        chan_dung_kh: item.chan_dung_kh == null ? "" : String(item.chan_dung_kh),
        hoi_cham_soc: item.hoi_cham_soc == null ? "" : String(item.hoi_cham_soc)
      };
    }

    async function applyCustomerRealtimeChange(payload) {
      const eventType = String(payload?.eventType || "").toUpperCase();
      const newRow = payload?.new || {};
      const oldRow = payload?.old || {};
      const lookupRow = eventType === "DELETE" ? oldRow : newRow;

      console.log("[REALTIME KH]", eventType, lookupRow);

      if (eventType === "DELETE") {
        const index = findCustomerIndexForRealtime(lookupRow);

        if (index >= 0) {
          customers.splice(index, 1);
          totalRows = Math.max(0, totalRows - 1);
          renderCustomers();
          updatePagination();
        }

        return;
      }

      // Mỗi thay đổi ở bảng khách hàng/nhân viên sẽ đọc lại dòng mới nhất
      // từ TABLE_KHACH_HANG để cập nhật TOÀN BỘ các cột đang hiển thị.
      const latest = await fetchLatestCustomerForRealtime(lookupRow);

      if (latest) {
        const latestIndex = findCustomerIndexForRealtime(latest);

        if (latestIndex >= 0) {
          const current = customers[latestIndex] || {};

          customers[latestIndex] = {
            ...current,
            ...latest,
            id_nv: current.id_nv || latest.id_nv || null,
            ten_nv: current.ten_nv || latest.ten_nv || null
          };

          rememberSelectedRowsFromCurrentPage();
          renderCustomers();
          return;
        }
      }

      // Nếu dòng mới chưa có trên trang hiện tại thì tải lại đúng bộ lọc/sort/phân trang.
      clearTimeout(customerRealtimeRefreshTimer);
      customerRealtimeRefreshTimer = setTimeout(function () {
        if (!isLoadingCustomers) {
          loadCustomersFromSupabase(currentPage, { silent: true }).catch(function (error) {
            isLoadingCustomers = false;
            console.warn("[REALTIME KH] Không tải lại được danh sách:", error);
          });
        }
      }, 250);
    }

    function applyReminderRealtimeChange(payload) {
      const eventType = String(payload?.eventType || "").toUpperCase();
      const row = eventType === "DELETE" ? (payload?.old || {}) : (payload?.new || {});
      const conversationId = normalizeBigintOrNull(row?.conversation_id);

      if (!conversationId) return;

      let changed = false;

      customers.forEach(function (item) {
        if (String(normalizeBigintOrNull(item?.conversation_id) || "") !== String(conversationId)) {
          return;
        }

        if (eventType === "DELETE") {
          item.reminderid = null;
          item.gio_hen = null;
        } else {
          item.reminderid = normalizeBigintOrNull(row?.reminderid);
          item.gio_hen = normalizeTimestampOrNull(row?.gio_hen);
        }

        changed = true;
      });

      if (changed) {
        rememberSelectedRowsFromCurrentPage();
        renderCustomers();
      }
    }

    function subscribeCustomerRealtime() {
      if (!supabaseClient) {
        console.warn("[REALTIME KH] Supabase chưa sẵn sàng.");
        return;
      }

      // Tránh subscribe trùng khi init lại.
      if (customerRealtimeChannel) {
        try {
          supabaseClient.removeChannel(customerRealtimeChannel);
        } catch (error) {
          console.warn("[REALTIME KH] Không remove được channel cũ:", error);
        }

        customerRealtimeChannel = null;
      }

      // Một channel nghe cả 2 bảng:
      // 1) kv_khachhang_nhanvien -> toàn bộ dữ liệu khách/nhân viên
      // 2) kv_khachhang_nhanvien_guitin -> reminderid + gio_hen
      customerRealtimeChannel = supabaseClient
        .channel("realtime_khachhang_tatca_cot")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: TABLE_KHACH_HANG_NHANVIEN
          },
          function (payload) {
            applyCustomerRealtimeChange(payload).catch(function (error) {
              console.error("[REALTIME KH] Lỗi xử lý event:", error);
            });
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: TABLE_KHACH_HANG_NHANVIEN_GUITIN
          },
          function (payload) {
            try {
              applyReminderRealtimeChange(payload);
            } catch (error) {
              console.error("[REALTIME REMINDER] Lỗi xử lý event:", error);
            }
          }
        )
        .subscribe(function (status, error) {
          console.log("[REALTIME KH SUBSCRIBE]", status, error || "");

          if (status === "SUBSCRIBED") {
            console.log(
              "✅ Đã kết nối Realtime toàn bộ cột:",
              TABLE_KHACH_HANG_NHANVIEN,
              TABLE_KHACH_HANG_NHANVIEN_GUITIN
            );
          }
        });
    }

    async function initPage() {
      if (!currentUser || !currentUser.ma_nv) {
        alert("Không tìm thấy tài khoản đăng nhập.");
        window.location.replace("./login.html");
        return;
      }

      showUserInfo();
      await loadStaffFromSupabase();

      // Phân quyền nút lọc NV trước khi tải khách hàng.
      // id_chucnang = staffDropdownBtn
      // duoc_xem = true  -> được chọn/lọc nhân viên.
      // duoc_xem = false -> khóa lọc và chỉ xem NV đang đăng nhập.
      await apDungQuyenLocTheoNhanVien();

      await loadCustomersFromSupabase(1);

      // Bắt thay đổi từ kv_khachhang_nhanvien ngay lập tức.
      // Khi alias_name / conversation_id / dữ liệu chat thay đổi,
      // giao diện tự cập nhật mà không cần bấm Làm mới.
      console.log("[TABLE DEBUG]", {
        TABLE_KHACH_HANG,
        TABLE_KHACH_HANG_NHANVIEN
      });

      subscribeCustomerRealtime();
    }

    function showUserInfo() {
      userInfo.textContent = `${currentUser.ten_nv || currentUser.ma_nv} - ${currentUser.ma_nv}`;
    }
logoutBtn.addEventListener("click", function () {
      window.location.assign("./main.html");
    });

    searchBtn.addEventListener("click", function () {
      loadCustomersFromSupabase(1);
    });

    if (refreshBtn) {
      refreshBtn.addEventListener("click", refreshCustomersSmooth);
    }

    if (columnToggleBtn && columnToggleMenu) {
      columnToggleBtn.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        columnToggleMenu.classList.toggle("hidden");
      });

      columnToggleMenu.addEventListener("click", function (event) {
        event.stopPropagation();
      });

      document.addEventListener("click", function (event) {
        if (!columnToggleMenu.classList.contains("hidden")) {
          const clickedInside = columnToggleMenu.contains(event.target) || columnToggleBtn.contains(event.target);
          if (!clickedInside) {
            columnToggleMenu.classList.add("hidden");
          }
        }
      });
    }

    searchInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        loadCustomersFromSupabase(1);
      }
    });

    if (saveStaffBtn) saveStaffBtn.addEventListener("click", saveStaffChanges);

    zaloChatCloseBtn.addEventListener("click", closeZaloChat);
    zaloChatSendBtn.addEventListener("click", sendZaloChatMessage);

    if (zaloAttachmentInput) {
      zaloAttachmentInput.addEventListener("change", handleZaloAttachmentChanged);
    }

    if (zaloAttachmentRemoveBtn) {
      zaloAttachmentRemoveBtn.addEventListener("click", resetZaloAttachment);
    }

    zaloChatText.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendZaloChatMessage();
      }
    });

    firstPageBtn.addEventListener("click", function () {
      loadCustomersFromSupabase(1);
    });

    prevPageBtn.addEventListener("click", function () {
      if (currentPage > 1) {
        loadCustomersFromSupabase(currentPage - 1);
      }
    });

    nextPageBtn.addEventListener("click", function () {
      const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));

      if (currentPage < totalPages) {
        loadCustomersFromSupabase(currentPage + 1);
      }
    });

    lastPageBtn.addEventListener("click", function () {
      const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
      loadCustomersFromSupabase(totalPages);
    });

    pageInput.addEventListener("keydown", function (event) {
      if (event.key !== "Enter") {
        return;
      }

      const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
      let page = Number(pageInput.value || 1);

      if (page < 1) page = 1;
      if (page > totalPages) page = totalPages;

      loadCustomersFromSupabase(page);
    });

    pageSizeSelect.addEventListener("change", function () {
      pageSize = Number(pageSizeSelect.value || 100);
      loadCustomersFromSupabase(1);
    });

    staffDropdownBtn.addEventListener("click", function () {
      if (!duocLocTheoNhanVien || staffDropdownBtn.disabled) {
        staffDropdownMenu.classList.add("hidden");
        return;
      }

      staffDropdownMenu.classList.toggle("hidden");
    });

    document.addEventListener("pointerdown", function (event) {
      const target = event.target;

      const clickedInsideStaffFilter =
        staffDropdownBtn.contains(target) ||
        staffDropdownMenu.contains(target);

      if (!clickedInsideStaffFilter) {
        staffDropdownMenu.classList.add("hidden");
      }

      const picker = document.getElementById("staffChipPicker");
      const clickedInsideStaffChipPicker =
        (picker && picker.contains(target)) ||
        false;

      if (!clickedInsideStaffChipPicker) {
        closeCustomerStaffPicker();
      }

      const isZaloPopoverOpen =
        zaloChatPopover &&
        !zaloChatPopover.classList.contains("hidden");

      const clickedInsideZaloPopover =
        zaloChatPopover && zaloChatPopover.contains(target);

      const clickedZaloChatButton =
        target.closest && target.closest(".zalo-chat-btn");

      const clickedAssignButton =
        target.closest && target.closest(".assign-btn");

      if (
        isZaloPopoverOpen &&
        !clickedInsideZaloPopover &&
        !clickedZaloChatButton &&
        !clickedAssignButton
      ) {
        closeZaloChat();
      }
    }, true);

    document.querySelectorAll(".sortable").forEach(function (th) {
      th.addEventListener("click", function () {
        const field = th.dataset.sort;

        if (sortField === field) {
          sortDirection = sortDirection === "asc" ? "desc" : "asc";
        } else {
          sortField = field;
          sortDirection = "asc";
        }

        updateSortIcons();

        // Tải lại từ Supabase để order trên toàn bộ bảng trước khi phân trang.
        // Như vậy bấm Công nợ xuống sẽ ra khách nợ cao nhất toàn bộ database, không chỉ 100 dòng đang xem.
        loadCustomersFromSupabase(1);
      });
    });

    function handleStaffChange(changedOption) {
      const staffOptions = getStaffOptions();
      const allOption = document.querySelector('.staff-option[value="all"]');

      const normalOptions = Array.from(staffOptions).filter(function (option) {
        return option.value !== "all";
      });

      if (changedOption.value === "all" && changedOption.checked) {
        normalOptions.forEach(function (option) {
          option.checked = false;
        });
        return;
      }

      if (changedOption.value !== "all" && changedOption.checked) {
        allOption.checked = false;
      }

      const hasAnyNormalChecked = normalOptions.some(function (option) {
        return option.checked;
      });

      if (!hasAnyNormalChecked) {
        allOption.checked = true;
      }
    }

    function getSelectedStaffList() {
      const selected = Array.from(getStaffOptions())
        .filter(function (option) {
          return option.checked;
        })
        .map(function (option) {
          return option.value.toLowerCase();
        });

      if (selected.length === 0 || selected.includes("all")) {
        return [];
      }

      return selected;
    }

    function getSelectedStaffDbCodes() {
      return getSelectedStaffList()
        .map(function (idNv) {
          const staff = getStaffByIdNv(idNv) || getStaffByAnyCode(idNv);

          return [
            staff ? String(staff.ma_nv || "").trim() : "",
            staff ? normalizeKiotStaffId(staff.id_nv) : normalizeKiotStaffId(idNv)
          ];
        })
        .flat()
        .filter(function (value, index, arr) {
          return value && arr.indexOf(value) === index;
        });
    }

    function updateStaffButtonText() {
      const selectedOptions = Array.from(getStaffOptions())
        .filter(function (option) {
          return option.checked;
        });

      const selectedValues = selectedOptions.map(function (option) {
        return option.value;
      });

      if (selectedValues.length === 0 || selectedValues.includes("all")) {
        staffDropdownBtn.textContent = "Tất cả nhân viên";
        return;
      }

      const selectedNames = selectedOptions
        .map(function (option) {
          const nameFromData =
            String(option.dataset.name || "").trim();

          if (nameFromData) {
            return nameFromData;
          }

          const staff =
            getStaffByIdNv(option.dataset.idNv || option.value) ||
            getStaffByAnyCode(option.dataset.maNv || option.value);

          return staff
            ? String(staff.ten_nv || "").trim()
            : "";
        })
        .filter(Boolean);

      // Không bao giờ lấy ma_nv / id_nv làm chữ hiển thị.
      staffDropdownBtn.textContent =
        selectedNames.length > 0
          ? selectedNames.join(", ")
          : "Nhân viên";
    }
    function renderCustomers() {
      if (!currentUser) {
        return;
      }

      const staffList = getSelectedStaffList();

      // Khi bấm "Đã chọn", lấy từ Map đã lưu nên sẽ gom được
      // khách đã tick ở TẤT CẢ các trang, không chỉ trang hiện tại.
      const list = showSelectedOnly
        ? Array.from(selectedCustomerRowsMap.values())
        : customers;

      // Lọc theo CHÍNH DÒNG hiện tại.
      // Không lookup lại bằng ma_kh vì một ma_kh có thể có nhiều conversation_id,
      // nếu lookup bằng ma_kh sẽ luôn lấy dòng đầu và làm sai bộ lọc.
      const filtered = list.filter(function (item) {
        // "Tất cả nhân viên":
        // - nếu đang bấm "Đã chọn" thì list phía trên đã chỉ gồm các dòng đã check
        // - không lọc thêm theo nhân viên.
        if (staffList.length === 0) {
          return true;
        }

        // Có chọn nhân viên:
        // chỉ giữ các dòng thuộc nhân viên đang lọc.
        // Nếu đang ở chế độ "Đã chọn", kết quả = dòng đã check + đúng nhân viên.
        const itemStaff = getStaffByAnyCode(item.id_nv || item.ma_nv);

        const itemIdNv = normalizeKiotStaffId(
          itemStaff ? itemStaff.id_nv : item.id_nv
        ).toLowerCase();

        const itemMaNv = String(
          itemStaff ? itemStaff.ma_nv : item.ma_nv
        ).trim().toLowerCase();

        return staffList.some(function (staffIdNv) {
          const selectedStaff = getStaffByIdNv(staffIdNv) || getStaffByAnyCode(staffIdNv);

          const selectedIdNv = normalizeKiotStaffId(
            selectedStaff ? selectedStaff.id_nv : staffIdNv
          ).toLowerCase();

          const selectedMaNv = String(
            selectedStaff ? selectedStaff.ma_nv : staffIdNv
          ).trim().toLowerCase();

          return (
            (itemIdNv && selectedIdNv && itemIdNv === selectedIdNv) ||
            (itemMaNv && selectedMaNv && itemMaNv === selectedMaNv)
          );
        });
      });

      // Không sort cục bộ ở đây.
      // Dữ liệu đã được Supabase order theo toàn bộ bảng trước khi .range() phân trang.

      if (filtered.length === 0) {
        customerBody.innerHTML = `
          <tr>
            <td colspan="19">Không có dữ liệu.</td>
          </tr>
        `;
        syncSelectionUi();
        updatePagination();
        return;
      }

      customerBody.innerHTML = filtered.map(function (item) {
        const rowStaff = getStaffByAnyCode(item.id_nv || item.ma_nv);
        const rawStaffTitle = String(
          item.ten_nv ||
          (rowStaff ? rowStaff.ten_nv : "") ||
          ""
        ).trim();

        const staffTitle =
          !rawStaffTitle ||
          rawStaffTitle.toLowerCase() === "undefined" ||
          rawStaffTitle.toLowerCase() === "null"
            ? ""
            : rawStaffTitle;

        const hasZaloUid = true;
        const maKh = String(item.ma_kh || "");
        const selectionKey = getCustomerSelectionKey(item);
        const safeMaKh = escapeJs(maKh);
        const productRowId = getCustomerProductRowId(maKh);

        return `
          <tr
            class="customer-main-row"
            data-ma-kh="${escapeHtml(maKh)}"
            data-conversation-id="${escapeHtml(normalizeConversationId(item.conversation_id) || "")}"
            onclick="toggleCustomerProducts('${safeMaKh}', event)"
          >
            <td class="select-col-cell" data-col="select" onclick="event.stopPropagation()">
              <input
                class="row-select-checkbox"
                type="checkbox"
                data-ma-kh="${escapeHtml(maKh)}"
                data-selection-key="${escapeHtml(selectionKey)}"
                ${selectedCustomerKeys.has(selectionKey) ? "checked" : ""}
                onchange="handleRowSelectionChange(this)"
                onclick="event.stopPropagation()"
              >
            </td>
            <td class="avatar-col-cell" data-col="avatar" onclick="event.stopPropagation()">
              ${String(item.avatar || "").trim()
                ? `<img
                    class="customer-avatar"
                    src="${escapeHtml(String(item.avatar || "").trim())}"
                    alt="Avatar"
                    loading="lazy"
                    referrerpolicy="no-referrer"
                    onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex';"
                  ><span class="customer-avatar-placeholder" style="display:none;">?</span>`
                : `<span class="customer-avatar-placeholder">?</span>`
              }
            </td>
            <td data-col="ma_kh" title="${escapeHtml(item.ma_kh || "")}">${escapeHtml(item.ma_kh || "")}</td>
            <td data-col="ten_kh" title="${escapeHtml(item.zalo_name || "")}">${escapeHtml(item.zalo_name || "")}</td>
            <td data-col="alias_name" title="${escapeHtml(item.alias_name || "")}">${escapeHtml(item.alias_name || "")}</td>
            <td data-col="sdt" title="${escapeHtml(item.sdt || "")}">${escapeHtml(item.sdt || "")}</td>
            <td data-col="xung_ho" onclick="event.stopPropagation()">
              <select
                class="xung-ho-select"
                onchange="saveCustomerXungHo(
                  '${escapeJs(String(item.uid_from || ""))}',
                  this.value,
                  this
                )"
                onclick="event.stopPropagation()"
              >
                <option value="" ${!String(item.xung_ho || "").trim() ? "selected" : ""}>--</option>
                <option value="cháu" ${String(item.xung_ho || "").trim().toLowerCase() === "cháu" ? "selected" : ""}>cháu</option>
                <option value="em" ${String(item.xung_ho || "").trim().toLowerCase() === "em" ? "selected" : ""}>em</option>
                <option value="bạn" ${String(item.xung_ho || "").trim().toLowerCase() === "bạn" ? "selected" : ""}>bạn</option>
                <option value="anh" ${String(item.xung_ho || "").trim().toLowerCase() === "anh" ? "selected" : ""}>anh</option>
                <option value="chị" ${String(item.xung_ho || "").trim().toLowerCase() === "chị" ? "selected" : ""}>chị</option>
                <option value="cô" ${String(item.xung_ho || "").trim().toLowerCase() === "cô" ? "selected" : ""}>cô</option>
                <option value="chú" ${String(item.xung_ho || "").trim().toLowerCase() === "chú" ? "selected" : ""}>chú</option>
                <option value="bác" ${String(item.xung_ho || "").trim().toLowerCase() === "bác" ? "selected" : ""}>bác</option>
              </select>
            </td>
            <td data-col="cong_no" title="${formatMoney(item.cong_no)}">${formatMoney(item.cong_no)}</td>
            <td data-col="so_luong_guong_ghe" title="${escapeHtml(item.so_luong_guong_ghe ?? "")}">
              ${escapeHtml(item.so_luong_guong_ghe ?? "")}
            </td>
            <td data-col="mo_ta" onclick="event.stopPropagation()">
              <input
                type="text"
                class="mo-ta-input"
                value="${escapeHtml(item.mo_ta || "")}"
                data-old-value="${escapeHtml(item.mo_ta || "")}"
                title="${escapeHtml(item.mo_ta || "")}"
                placeholder="Nhập mô tả..."
                onfocus="this.dataset.oldValue = this.value"
                onblur="saveCustomerMoTa(
                  '${escapeJs(String(item.uid_from || ""))}',
                  this.value,
                  this
                )"
                onkeydown="
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    this.blur();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    this.value = this.dataset.oldValue || '';
                    this.blur();
                  }
                "
                onclick="event.stopPropagation()"
              >
            </td>
            <td
              data-col="chan_dung_kh"
              class="chan-dung-kh-cell"
              title="Bấm để mở rộng / thu gọn"
              onclick="toggleChanDungKhCell(this, event)"
            >
              <div class="chan-dung-kh-content">${escapeHtml(item.chan_dung_kh || "")}</div>
            </td>
            <td data-col="hoi_cham_soc" onclick="event.stopPropagation()">
              <input
                type="text"
                class="hoi-cham-soc-input"
                value="${escapeHtml(item.hoi_cham_soc || "")}"
                data-old-value="${escapeHtml(item.hoi_cham_soc || "")}"
                title="${escapeHtml(item.hoi_cham_soc || "")}"
                placeholder="Nhập nội dung chăm sóc..."
                onfocus="this.dataset.oldValue = this.value"
                onblur="saveCustomerHoiChamSoc(
                  '${escapeJs(String(item.uid_from || ""))}',
                  this.value,
                  this
                )"
                onkeydown="
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    this.blur();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    this.value = this.dataset.oldValue || '';
                    this.blur();
                  }
                "
                onclick="event.stopPropagation()"
              >
            </td>
            <td data-col="facebook" onclick="event.stopPropagation()">
              <div class="facebook-cell-wrap">
                <input
                  type="text"
                  class="facebook-input"
                  value="${escapeHtml(item.facebook || "")}"
                  data-old-value="${escapeHtml(item.facebook || "")}"
                  title="${escapeHtml(item.facebook || "")}"
                  placeholder="facebook.com/... hoặc link Facebook"
                  onfocus="this.dataset.oldValue = this.value"
                  onblur="saveCustomerFacebook(
                    '${escapeJs(String(item.uid_from || ""))}',
                    this.value,
                    this
                  )"
                  oninput="updateFacebookViewButton(this, this.value)"
                  onkeydown="
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      this.blur();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      this.value = this.dataset.oldValue || '';
                      updateFacebookViewButton(this, this.value);
                      this.blur();
                    }
                  "
                  onclick="event.stopPropagation()"
                >
                <a
                  class="facebook-view-btn ${String(item.facebook || '').trim() ? '' : 'disabled'}"
                  href="${escapeHtml(String(item.facebook || '').trim() ? normalizeFacebookUrl(item.facebook) : '#')}"
                  target="_blank"
                  rel="noopener noreferrer"
                  onclick="event.stopPropagation()"
                  aria-disabled="${String(item.facebook || '').trim() ? 'false' : 'true'}"
                >Xem Face</a>
              </div>
            </td>
            <td data-col="ma_nv" title="${escapeHtml(staffTitle)}">
              ${escapeHtml(staffTitle || "")}
            </td>
            <td data-col="conversation_id" title="${escapeHtml(item.conversation_id || "")}">
              ${escapeHtml(item.conversation_id || "")}
            </td>
            <td data-col="ngay_chat_cuoi" title="${escapeHtml(formatDateOnlySafe(item.ngay_chat_cuoi))}">
              ${escapeHtml(formatDateOnlySafe(item.ngay_chat_cuoi))}
            </td>
            <td data-col="reminderid" title="${escapeHtml(item.reminderid || "")}">
              ${escapeHtml(item.reminderid || "")}
            </td>
            <td data-col="gio_hen" title="${escapeHtml(item.gio_hen ? formatDateTime(item.gio_hen) : "")}">
              ${escapeHtml(item.gio_hen ? formatDateTime(item.gio_hen) : "")}
            </td>
            <td data-col="action">
              <div class="row-actions">
                ${hasZaloUid ? `
                  <button
                    class="zalo-chat-btn"
                    title="Zalo chat"
                    onclick="event.stopPropagation(); openZaloChat('${safeMaKh}', this)"
                  >
                    Zalo chat
                  </button>
                ` : ""}
              </div>
            </td>
          </tr>

          <tr
            id="${escapeHtml(productRowId)}"
            class="customer-product-row hidden"
            data-product-for="${escapeHtml(maKh)}"
          >
            <td colspan="19">
              <div class="customer-product-box">
                <div class="customer-product-head">
                  <div>
                    <div class="customer-product-title">
                      Hàng hóa theo khách: ${escapeHtml(item.ten_kh || item.ma_kh || "")}
                    </div>

                    <div class="customer-product-subtitle">
                      Mã KH: <b>${escapeHtml(maKh)}</b>
                    </div>

                    <div id="${escapeHtml(productRowId)}_status" class="customer-product-status">
                      Chưa tải dữ liệu.
                    </div>
                  </div>

                  <div class="customer-product-tools">
                    <input
                      id="${escapeHtml(productRowId)}_search"
                      class="customer-product-search"
                      type="search"
                      placeholder="Lọc mã hàng, tên hàng..."
                      oninput="filterCustomerProducts('${safeMaKh}')"
                      onclick="event.stopPropagation()"
                    />

                    <button
                      type="button"
                      class="customer-product-close"
                      onclick="event.stopPropagation(); closeCustomerProducts('${safeMaKh}')"
                    >
                      Đóng
                    </button>
                  </div>
                </div>

                <div class="customer-product-table-wrap">
                  <table class="customer-product-table">
                    <thead>
                      <tr>
                        <th
                          class="product-sortable"
                          onclick="event.stopPropagation(); sortCustomerProducts('${safeMaKh}', 'ma_hang')"
                        >
                          Mã hàng <span id="${escapeHtml(productRowId)}_sort_ma_hang" class="product-sort-icon"></span>
                        </th>

                        <th
                          class="product-sortable"
                          onclick="event.stopPropagation(); sortCustomerProducts('${safeMaKh}', 'ten_hang')"
                        >
                          Tên hàng <span id="${escapeHtml(productRowId)}_sort_ten_hang" class="product-sort-icon"></span>
                        </th>

                        <th
                          class="product-sortable right"
                          onclick="event.stopPropagation(); sortCustomerProducts('${safeMaKh}', 'so_luong')"
                        >
                          Tổng số lượng <span id="${escapeHtml(productRowId)}_sort_so_luong" class="product-sort-icon">▼</span>
                        </th>
                      </tr>
                    </thead>

                    <tbody id="${escapeHtml(productRowId)}_body">
                      <tr>
                        <td colspan="3" class="customer-product-empty">Bấm dòng để tải hàng hóa.</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div id="${escapeHtml(productRowId)}_footer" class="customer-product-footer"></div>
              </div>
            </td>
          </tr>
        `;
      }).join("");

      applyColumnOrder();
      applyColumnVisibility();
      syncSelectionUi();

      // Sau mỗi lần render, giữ đúng 1 dòng theo conversation_id Chatwoot được tô màu.
      const activeConversationId = normalizeConversationId(getCurrentConversationId());
      if (activeConversationId) {
        highlightAndScrollToConversation(activeConversationId, false);
      }

      if (openedProductMaKh) {
        const row = document.getElementById(getCustomerProductRowId(openedProductMaKh));
        const mainRow = document.querySelector('.customer-main-row[data-ma-kh="' + cssEscapeValue(openedProductMaKh) + '"]');

        if (row) {
          row.classList.remove("hidden");
          if (mainRow) mainRow.classList.add("expanded");
          renderCustomerProductRows(openedProductMaKh);
        }
      }
    }


    function getVisibleCustomerCheckboxes() {
      return Array.from(document.querySelectorAll("#customerBody .row-select-checkbox"));
    }

    // Mỗi dòng phải có khóa riêng.
    // Ưu tiên conversation_id để các dòng cùng ma_kh không bị chọn dính nhau.
    function getCustomerSelectionKey(item) {
      const conversationId = normalizeConversationId(item?.conversation_id);

      if (conversationId) {
        return "conversation:" + conversationId;
      }

      const maKh = String(item?.ma_kh || "").trim();
      const maNv = String(item?.ma_nv || item?.id_nv || "").trim();
      const uidFrom = String(item?.uid_from || "").trim();

      return "customer:" + maKh + "|staff:" + maNv + "|uid:" + uidFrom;
    }

    function getCheckboxSelectionKey(box) {
      return String(
        box?.dataset?.selectionKey ||
        ("customer:" + String(box?.dataset?.maKh || "").trim())
      ).trim();
    }

    function rememberSelectedRowsFromCurrentPage() {
      customers.forEach(function (item) {
        const key = getCustomerSelectionKey(item);
        if (selectedCustomerKeys.has(key)) {
          selectedCustomerRowsMap.set(key, { ...item });
        }
      });
    }

    function updateSelectedCountText() {
      const count = selectedCustomerKeys.size;

      if (selectedCountText) {
        selectedCountText.textContent = showSelectedOnly
          ? "Đang xem: " + count
          : "Đã chọn: " + count;

        selectedCountText.classList.toggle(
          "selected-filter-active",
          showSelectedOnly
        );

        selectedCountText.title = showSelectedOnly
          ? "Đang chỉ xem khách đã chọn. Bấm để hiện lại tất cả."
          : "Bấm để chỉ xem các khách đã chọn";
      }

      if (runSelectedBtn) {
        runSelectedBtn.textContent = count > 0
          ? "▶ Chạy (" + count + ")"
          : "▶ Chạy";
      }
    }

    function syncSelectionUi() {
      const boxes = getVisibleCustomerCheckboxes();

      boxes.forEach(function (box) {
        const selectionKey = getCheckboxSelectionKey(box);
        box.checked = selectedCustomerKeys.has(selectionKey);

        const row = box.closest(".customer-main-row");
        if (row) row.classList.toggle("row-selected", box.checked);
      });

      const checkedCount = boxes.filter(function (box) {
        return box.checked;
      }).length;

      if (selectAllRows) {
        selectAllRows.checked =
          boxes.length > 0 && checkedCount === boxes.length;

        selectAllRows.indeterminate =
          checkedCount > 0 && checkedCount < boxes.length;
      }

      updateSelectedCountText();
    }

    function toggleSelectedOnlyFilter() {
      if (!showSelectedOnly && selectedCustomerKeys.size === 0) {
        if (typeof showNotice === "function") {
          showNotice("Chưa chọn khách hàng nào.", "error", 2200);
        }
        updateSelectedCountText();
        return;
      }

      showSelectedOnly = !showSelectedOnly;
      openedProductMaKh = "";

      // Trước khi chuyển chế độ, chắc chắn các lựa chọn trên trang hiện tại
      // đã được lưu vào Map.
      rememberSelectedRowsFromCurrentPage();

      renderCustomers();
      updateSelectedCountText();
      updatePagination();
    }

    function handleRowSelectionChange(box) {
      const selectionKey = getCheckboxSelectionKey(box);
      if (!selectionKey) return;

      if (box.checked) {
        selectedCustomerKeys.add(selectionKey);

        const item = customers.find(function (row) {
          return getCustomerSelectionKey(row) === selectionKey;
        }) || selectedCustomerRowsMap.get(selectionKey);

        if (item) {
          selectedCustomerRowsMap.set(selectionKey, { ...item });
        }
      } else {
        selectedCustomerKeys.delete(selectionKey);
        selectedCustomerRowsMap.delete(selectionKey);
      }

      if (showSelectedOnly && !box.checked) {
        renderCustomers();
        updatePagination();
      } else {
        syncSelectionUi();
      }
    }

    function setAllVisibleRowsSelected(checked) {
      getVisibleCustomerCheckboxes().forEach(function (box) {
        const selectionKey = getCheckboxSelectionKey(box);
        if (!selectionKey) return;

        if (checked) {
          selectedCustomerKeys.add(selectionKey);

          const item = customers.find(function (row) {
            return getCustomerSelectionKey(row) === selectionKey;
          }) || selectedCustomerRowsMap.get(selectionKey);

          if (item) {
            selectedCustomerRowsMap.set(selectionKey, { ...item });
          }
        } else {
          selectedCustomerKeys.delete(selectionKey);
          selectedCustomerRowsMap.delete(selectionKey);
        }
      });

      if (showSelectedOnly && !checked) {
        renderCustomers();
        updatePagination();
      } else {
        syncSelectionUi();
      }
    }

    function getSelectedCustomerRows() {
      // Trả đủ khách đã chọn ở mọi trang, không phụ thuộc customers trang hiện tại.
      return Array.from(selectedCustomerRowsMap.values());
    }

    window.handleRowSelectionChange = handleRowSelectionChange;
    window.toggleSelectedOnlyFilter = toggleSelectedOnlyFilter;

    function getCustomerProductRowId(maKh) {
      return "product_row_" + String(maKh || "").replace(/[^a-zA-Z0-9_-]/g, "_");
    }

    async function toggleCustomerProducts(maKh, event) {
      if (
        event &&
        event.target &&
        event.target.closest("button, select, input, textarea, label, .staff-cell-select, .zalo-chat-popover, .confirm-assign-modal")
      ) {
        return;
      }

      const cleanMaKh = String(maKh || "").trim();
      const detailId = getCustomerProductRowId(cleanMaKh);
      const detailRow = document.getElementById(detailId);
      const mainRow = document.querySelector('.customer-main-row[data-ma-kh="' + cssEscapeValue(cleanMaKh) + '"]');

      if (!detailRow) {
        return;
      }

      const isOpening = detailRow.classList.contains("hidden");

      document.querySelectorAll(".customer-product-row").forEach(function (row) {
        row.classList.add("hidden");
      });

      document.querySelectorAll(".customer-main-row").forEach(function (row) {
        row.classList.remove("expanded");
      });

      if (!isOpening) {
        openedProductMaKh = "";
        return;
      }

      openedProductMaKh = cleanMaKh;
      detailRow.classList.remove("hidden");

      if (mainRow) {
        mainRow.classList.add("expanded");
      }

      await loadCustomerProducts(cleanMaKh);
    }

    function closeCustomerProducts(maKh) {
      const cleanMaKh = String(maKh || "").trim();
      const detailId = getCustomerProductRowId(cleanMaKh);
      const detailRow = document.getElementById(detailId);
      const mainRow = document.querySelector('.customer-main-row[data-ma-kh="' + cssEscapeValue(cleanMaKh) + '"]');

      if (detailRow) {
        detailRow.classList.add("hidden");
      }

      if (mainRow) {
        mainRow.classList.remove("expanded");
      }

      if (openedProductMaKh === cleanMaKh) {
        openedProductMaKh = "";
      }
    }

    async function loadCustomerProducts(maKh, forceReload = false) {
      const cleanMaKh = String(maKh || "").trim();
      const detailId = getCustomerProductRowId(cleanMaKh);
      const bodyEl = document.getElementById(detailId + "_body");
      const statusEl = document.getElementById(detailId + "_status");

      if (!cleanMaKh || !bodyEl) {
        return;
      }

      if (!forceReload && customerProductCache[cleanMaKh]) {
        renderCustomerProductRows(cleanMaKh);
        return;
      }

      if (!supabaseClient) {
        bodyEl.innerHTML = `
          <tr>
            <td colspan="3" class="customer-product-empty">Supabase chưa sẵn sàng.</td>
          </tr>
        `;
        return;
      }

      customerProductCache[cleanMaKh] = {
        rows: [],
        sortField: "so_luong",
        sortDirection: "desc"
      };

      bodyEl.innerHTML = `
        <tr>
          <td colspan="3" class="customer-product-empty">Đang tải hàng hóa...</td>
        </tr>
      `;

      if (statusEl) {
        statusEl.textContent = "Đang lọc theo mã KH: " + cleanMaKh;
      }

      try {
        const { data, error } = await supabaseClient
          .from(VIEW_HANG_HOA_THEO_KHACH)
          .select("ma_hang, ten_hang, so_luong")
          .eq("makh", cleanMaKh)
          .order("so_luong", { ascending: false })
          .limit(PRODUCT_DETAIL_MAX_ROWS);

        if (error) {
          throw error;
        }

        customerProductCache[cleanMaKh] = {
          rows: data || [],
          sortField: "so_luong",
          sortDirection: "desc"
        };

        renderCustomerProductRows(cleanMaKh);
      } catch (error) {
        console.error("Lỗi tải hàng hóa theo khách:", error);

        bodyEl.innerHTML = `
          <tr>
            <td colspan="3" class="customer-product-empty">
              Lỗi tải hàng hóa: ${escapeHtml(error.message || JSON.stringify(error))}
            </td>
          </tr>
        `;

        if (statusEl) {
          statusEl.textContent = "Lỗi tải dữ liệu.";
        }
      }
    }

    function filterCustomerProducts(maKh) {
      renderCustomerProductRows(maKh);
    }

    function sortCustomerProducts(maKh, field) {
      const cleanMaKh = String(maKh || "").trim();
      const cache = customerProductCache[cleanMaKh];

      if (!cache) {
        return;
      }

      if (cache.sortField === field) {
        cache.sortDirection = cache.sortDirection === "asc" ? "desc" : "asc";
      } else {
        cache.sortField = field;
        cache.sortDirection = field === "so_luong" ? "desc" : "asc";
      }

      renderCustomerProductRows(cleanMaKh);
    }

    function renderCustomerProductRows(maKh) {
      const cleanMaKh = String(maKh || "").trim();
      const detailId = getCustomerProductRowId(cleanMaKh);
      const bodyEl = document.getElementById(detailId + "_body");
      const searchEl = document.getElementById(detailId + "_search");
      const statusEl = document.getElementById(detailId + "_status");
      const footerEl = document.getElementById(detailId + "_footer");
      const cache = customerProductCache[cleanMaKh];

      if (!bodyEl || !cache) {
        return;
      }

      const keyword = normalizeProductText(searchEl ? searchEl.value : "");

      let rows = (cache.rows || []).filter(function (item) {
        if (!keyword) return true;

        const text = normalizeProductText(
          String(item.ma_hang || "") + " " + String(item.ten_hang || "")
        );

        return text.includes(keyword);
      });

      rows.sort(function (a, b) {
        let va = a[cache.sortField];
        let vb = b[cache.sortField];

        if (cache.sortField === "so_luong") {
          va = Number(va || 0);
          vb = Number(vb || 0);
        } else {
          va = normalizeProductText(va);
          vb = normalizeProductText(vb);
        }

        if (va < vb) return cache.sortDirection === "asc" ? -1 : 1;
        if (va > vb) return cache.sortDirection === "asc" ? 1 : -1;
        return 0;
      });

      updateCustomerProductSortIcons(cleanMaKh);

      if (!cache.rows.length) {
        bodyEl.innerHTML = `
          <tr>
            <td colspan="3" class="customer-product-empty">
              Khách này chưa có hàng hóa trong view ${escapeHtml(VIEW_HANG_HOA_THEO_KHACH)}.
            </td>
          </tr>
        `;

        if (statusEl) statusEl.textContent = "0 mặt hàng.";
        if (footerEl) footerEl.textContent = "";
        return;
      }

      if (!rows.length) {
        bodyEl.innerHTML = `
          <tr>
            <td colspan="3" class="customer-product-empty">
              Không có mặt hàng nào khớp từ khóa lọc.
            </td>
          </tr>
        `;

        if (statusEl) {
          statusEl.textContent = "0 / " + cache.rows.length + " mặt hàng.";
        }

        if (footerEl) {
          footerEl.textContent = "Tổng: " + cache.rows.length + " mặt hàng.";
        }

        return;
      }

      bodyEl.innerHTML = rows.map(function (item) {
        return `
          <tr>
            <td title="${escapeHtml(item.ma_hang || "")}">${escapeHtml(item.ma_hang || "")}</td>
            <td title="${escapeHtml(item.ten_hang || "")}">${escapeHtml(item.ten_hang || "")}</td>
            <td class="right" title="${escapeHtml(formatNumberSafe(item.so_luong))}">
              ${escapeHtml(formatNumberSafe(item.so_luong))}
            </td>
          </tr>
        `;
      }).join("");

      const suffix = keyword
        ? rows.length + " / " + cache.rows.length + " mặt hàng"
        : rows.length + " mặt hàng";

      if (statusEl) {
        statusEl.textContent = suffix + ".";
      }

      if (footerEl) {
        footerEl.textContent = "Đang lọc theo mã KH: " + cleanMaKh;
      }
    }

    function updateCustomerProductSortIcons(maKh) {
      const cleanMaKh = String(maKh || "").trim();
      const detailId = getCustomerProductRowId(cleanMaKh);
      const cache = customerProductCache[cleanMaKh];

      if (!cache) {
        return;
      }

      ["ma_hang", "ten_hang", "so_luong"].forEach(function (field) {
        const icon = document.getElementById(detailId + "_sort_" + field);

        if (!icon) {
          return;
        }

        icon.textContent = cache.sortField === field
          ? (cache.sortDirection === "asc" ? "▲" : "▼")
          : "";
      });
    }

    function normalizeProductText(value) {
      return String(value || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
    }

    function formatDateOnlySafe(value) {
      if (!value) return "";

      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";

      return date.toLocaleDateString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      });
    }

    function formatNumberSafe(value) {
      const number = Number(value || 0);
      return Number.isFinite(number) ? number.toLocaleString("vi-VN") : "0";
    }


    function updateSortIcons() {
      document.querySelectorAll(".sortable").forEach(function (th) {
        const icon = th.querySelector(".sort-icon");
        const field = th.dataset.sort;

        if (!icon) {
          return;
        }

        if (field === sortField) {
          icon.textContent = sortDirection === "asc" ? "▲" : "▼";
        } else {
          icon.textContent = "";
        }
      });
    }

    function formatMoney(value) {
      const number = Number(value || 0);
      return number.toLocaleString("vi-VN");
    }

    function formatDateTime(value) {
      if (!value) return "";

      const date = new Date(value);
      if (isNaN(date.getTime())) return "";

      return date.toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    }


    function escapeHtml(value) {
      return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
    }

    function escapeJs(value) {
      return String(value)
        .replaceAll("\\", "\\\\")
        .replaceAll("'", "\\'");
    }

    function getHiddenColumnsFromStorage() {
      try {
        const parsed = JSON.parse(localStorage.getItem(COLUMN_VISIBILITY_STORAGE_KEY) || "[]");
        return Array.isArray(parsed) ? parsed.map(String) : [];
      } catch (error) {
        return [];
      }
    }

    function saveHiddenColumnsToStorage() {
      localStorage.setItem(COLUMN_VISIBILITY_STORAGE_KEY, JSON.stringify(hiddenColumns));
    }

    function isColumnHidden(columnKey) {
      return hiddenColumns.includes(columnKey);
    }


    // =========================
    // DI CHUYỂN CỘT BẰNG KÉO / THẢ
    // - Giữ cột checkbox cố định ở đầu.
    // - Các cột còn lại có thể kéo sang trái / phải.
    // - Lưu thứ tự vào localStorage.
    // =========================
    const COLUMN_ORDER_STORAGE_KEY = "chatwoot_crm_customer_table_column_order_v3";
    let draggedColumnKey = "";

    function getDefaultCustomerColumnOrder() {
      return [
        "select",
        ...CUSTOMER_TABLE_COLUMNS.map(function (item) {
          return item.key;
        })
      ];
    }

    function getSavedCustomerColumnOrder() {
      const defaults = getDefaultCustomerColumnOrder();

      try {
        const saved = JSON.parse(
          localStorage.getItem(COLUMN_ORDER_STORAGE_KEY) || "[]"
        );

        if (!Array.isArray(saved)) {
          return defaults;
        }

        // Chỉ giữ các cột còn tồn tại.
        const valid = saved.filter(function (key) {
          return defaults.includes(key);
        });

        // Bổ sung cột mới chưa từng được lưu.
        defaults.forEach(function (key) {
          if (!valid.includes(key)) {
            valid.push(key);
          }
        });

        // Checkbox luôn cố định ở đầu.
        return ["select"].concat(
          valid.filter(function (key) {
            return key !== "select";
          })
        );
      } catch (error) {
        return defaults;
      }
    }

    function saveCustomerColumnOrder(order) {
      const safeOrder = ["select"].concat(
        (order || []).filter(function (key) {
          return key && key !== "select";
        })
      );

      localStorage.setItem(
        COLUMN_ORDER_STORAGE_KEY,
        JSON.stringify(safeOrder)
      );
    }

    function applyColumnOrder() {
      const table = document.querySelector(".customer-table");
      if (!table) return;

      const order = getSavedCustomerColumnOrder();
      const colgroup = table.querySelector("colgroup");
      const headerRow = table.querySelector("thead tr");

      if (colgroup) {
        const colMap = new Map(
          Array.from(colgroup.querySelectorAll("col[data-col]")).map(function (col) {
            return [String(col.dataset.col || ""), col];
          })
        );

        order.forEach(function (key) {
          const col = colMap.get(key);
          if (col) colgroup.appendChild(col);
        });
      }

      if (headerRow) {
        const thMap = new Map(
          Array.from(headerRow.querySelectorAll("th[data-col]")).map(function (th) {
            return [String(th.dataset.col || ""), th];
          })
        );

        order.forEach(function (key, index) {
          const th = thMap.get(key);
          if (!th) return;

          headerRow.appendChild(th);

          // data-col-index luôn khớp vị trí hiện tại để resize đúng.
          th.dataset.colIndex = String(index);
        });
      }

      // Chỉ sắp xếp các dòng dữ liệu chính.
      // Dòng xổ "Hàng hóa theo khách" dùng colspan nên giữ nguyên.
      table.querySelectorAll("tbody tr.customer-main-row").forEach(function (row) {
        const tdMap = new Map(
          Array.from(row.querySelectorAll(":scope > td[data-col]")).map(function (td) {
            return [String(td.dataset.col || ""), td];
          })
        );

        order.forEach(function (key) {
          const td = tdMap.get(key);
          if (td) row.appendChild(td);
        });
      });

      recalculateCustomerTableWidth();
    }

    function moveCustomerColumn(sourceKey, targetKey) {
      if (!sourceKey || !targetKey) return;
      if (sourceKey === targetKey) return;
      if (sourceKey === "select" || targetKey === "select") return;

      const order = getSavedCustomerColumnOrder();
      const sourceIndex = order.indexOf(sourceKey);
      const targetIndex = order.indexOf(targetKey);

      if (sourceIndex < 0 || targetIndex < 0) return;

      order.splice(sourceIndex, 1);
      order.splice(targetIndex, 0, sourceKey);

      saveCustomerColumnOrder(order);
      applyColumnOrder();
      applyColumnVisibility();
    }

    function initColumnDragAndDrop() {
      const table = document.querySelector(".customer-table");
      if (!table) return;

      applyColumnOrder();

      const headers = Array.from(
        table.querySelectorAll('thead th[data-col]')
      );

      headers.forEach(function (th) {
        const key = String(th.dataset.col || "");

        if (!key || key === "select") {
          th.draggable = false;
          return;
        }

        th.draggable = true;
        th.classList.add("column-draggable");

        th.addEventListener("dragstart", function (event) {
          // Không bắt đầu kéo nếu người dùng đang kéo nút resize.
          if (event.target && event.target.closest(".col-resizer")) {
            event.preventDefault();
            return;
          }

          draggedColumnKey = key;
          th.classList.add("column-dragging");

          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", key);
          }
        });

        th.addEventListener("dragend", function () {
          draggedColumnKey = "";
          th.classList.remove("column-dragging");

          table
            .querySelectorAll("th.column-drag-over")
            .forEach(function (item) {
              item.classList.remove("column-drag-over");
            });
        });

        th.addEventListener("dragover", function (event) {
          if (!draggedColumnKey || draggedColumnKey === key) return;
          if (key === "select") return;

          event.preventDefault();
          th.classList.add("column-drag-over");

          if (event.dataTransfer) {
            event.dataTransfer.dropEffect = "move";
          }
        });

        th.addEventListener("dragleave", function () {
          th.classList.remove("column-drag-over");
        });

        th.addEventListener("drop", function (event) {
          event.preventDefault();
          th.classList.remove("column-drag-over");

          const sourceKey =
            draggedColumnKey ||
            (event.dataTransfer
              ? event.dataTransfer.getData("text/plain")
              : "");

          moveCustomerColumn(sourceKey, key);
        });
      });
    }

    function recalculateCustomerTableWidth() {
      const table = document.querySelector(".customer-table");

      if (!table) {
        return;
      }

      const colList = Array.from(table.querySelectorAll("col"));
      const totalWidth = colList.reduce(function (sum, col) {
        if (col.classList.contains("col-hidden")) {
          return sum;
        }

        const width = parseInt(col.style.width, 10);
        return sum + (!Number.isNaN(width) && width > 0 ? width : 100);
      }, 0);

      table.style.width = Math.max(totalWidth, 320) + "px";
      table.style.minWidth = Math.max(totalWidth, 320) + "px";
    }

    function applyColumnVisibility() {
      const table = document.querySelector(".customer-table");

      if (!table) {
        return;
      }

      CUSTOMER_TABLE_COLUMNS.forEach(function (column) {
        const shouldHide = isColumnHidden(column.key) && !column.required;
        const cells = table.querySelectorAll('[data-col="' + column.key + '"]');

        cells.forEach(function (cell) {
          cell.classList.toggle("col-hidden", shouldHide);
        });
      });

      recalculateCustomerTableWidth();
    }

    function buildColumnToggleMenu() {
      if (!columnToggleMenu) {
        return;
      }

      columnToggleMenu.innerHTML = CUSTOMER_TABLE_COLUMNS.map(function (column) {
        const checked = !isColumnHidden(column.key);
        const disabled = column.required ? "disabled" : "";
        const note = column.required ? " <span style=\"color:#9ca3af;font-size:11px;\">(cố định)</span>" : "";

        return `
          <label>
            <input
              type="checkbox"
              class="column-toggle-option"
              value="${escapeHtml(column.key)}"
              ${checked ? "checked" : ""}
              ${disabled}
            />
            <span>${escapeHtml(column.label)}${note}</span>
          </label>
        `;
      }).join("");

      columnToggleMenu.querySelectorAll(".column-toggle-option").forEach(function (input) {
        input.addEventListener("change", function () {
          const columnKey = String(input.value || "");
          const column = CUSTOMER_TABLE_COLUMNS.find(function (item) {
            return item.key === columnKey;
          });

          if (!column || column.required) {
            input.checked = true;
            return;
          }

          if (input.checked) {
            hiddenColumns = hiddenColumns.filter(function (item) {
              return item !== columnKey;
            });
          } else if (!hiddenColumns.includes(columnKey)) {
            hiddenColumns.push(columnKey);
          }

          saveHiddenColumnsToStorage();
          applyColumnVisibility();
        });
      });
    }

    function initColumnVisibility() {
      hiddenColumns = getHiddenColumnsFromStorage().filter(function (columnKey) {
        const column = CUSTOMER_TABLE_COLUMNS.find(function (item) {
          return item.key === columnKey;
        });

        return column && !column.required;
      });

      buildColumnToggleMenu();
      applyColumnOrder();
      applyColumnVisibility();
    }

    function enableColumnResize() {
      const table = document.querySelector(".customer-table");

      if (!table) {
        return;
      }

      const storageKey = "chatwoot_crm_customer_table_widths_v2";

      const defaultWidths = {
        select: 44,
        avatar: 58,
        ma_kh: 130,
        ten_kh: 240,
        alias_name: 220,
        sdt: 150,
        xung_ho: 84,
        cong_no: 130,
        so_luong_guong_ghe: 160,
        mo_ta: 280,
        chan_dung_kh: 420,
        hoi_cham_soc: 420,
        facebook: 1200,
        ma_nv: 190,
        conversation_id: 150,
        ngay_chat_cuoi: 160,
        reminderid: 150,
        gio_hen: 190,
        action: 190
      };

      function getCol(columnKey) {
        return table.querySelector(
          'colgroup col[data-col="' + cssEscapeValue(columnKey) + '"]'
        );
      }

      function getColWidth(columnKey) {
        const col = getCol(columnKey);

        if (!col) {
          return defaultWidths[columnKey] || 100;
        }

        const styleWidth = parseInt(col.style.width, 10);

        if (!Number.isNaN(styleWidth) && styleWidth > 0) {
          return styleWidth;
        }

        return defaultWidths[columnKey] || 100;
      }

      function setColWidth(columnKey, width) {
        const col = getCol(columnKey);

        if (!col) {
          return;
        }

        const minWidth = columnKey === "select" ? 44 : 58;
        const safeWidth = Math.max(minWidth, Math.round(width));
        col.style.width = safeWidth + "px";
      }

      function applyTableWidth() {
        recalculateCustomerTableWidth();
      }

      let savedWidths = {};

      try {
        savedWidths = JSON.parse(
          localStorage.getItem(storageKey) || "{}"
        ) || {};
      } catch (error) {
        savedWidths = {};
      }

      Array.from(table.querySelectorAll("colgroup col[data-col]")).forEach(function (col) {
        const key = String(col.dataset.col || "");
        const width = Number(savedWidths[key]);

        if (width && width >= 44) {
          setColWidth(key, width);
        } else {
          setColWidth(key, defaultWidths[key] || 100);
        }
      });

      applyTableWidth();

      Array.from(table.querySelectorAll("th.resizable[data-col]")).forEach(function (th) {
        const resizer = th.querySelector(".col-resizer");

        if (!resizer || resizer.dataset.resizeReady === "1") {
          return;
        }

        resizer.dataset.resizeReady = "1";

        let startX = 0;
        let startWidth = 0;
        let activeColumnKey = "";

        resizer.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
        });

        resizer.addEventListener("mousedown", function (event) {
          startResize(event.pageX, event);
        });

        resizer.addEventListener("touchstart", function (event) {
          if (!event.touches || !event.touches[0]) {
            return;
          }

          startResize(event.touches[0].pageX, event);
        }, { passive: false });

        function startResize(pageX, event) {
          event.preventDefault();
          event.stopPropagation();

          activeColumnKey = String(th.dataset.col || "");
          if (!activeColumnKey) return;

          startX = pageX;
          startWidth = getColWidth(activeColumnKey);

          resizer.classList.add("active");
          document.body.classList.add("resizing-column");

          document.addEventListener("mousemove", resizeWithMouse);
          document.addEventListener("mouseup", stopResize);

          document.addEventListener("touchmove", resizeWithTouch, { passive: false });
          document.addEventListener("touchend", stopResize);
        }

        function resizeWithMouse(event) {
          resizeColumn(event.pageX);
        }

        function resizeWithTouch(event) {
          if (!event.touches || !event.touches[0]) {
            return;
          }

          event.preventDefault();
          resizeColumn(event.touches[0].pageX);
        }

        function resizeColumn(pageX) {
          if (!activeColumnKey) return;

          const newWidth = startWidth + (pageX - startX);

          if (newWidth < 58 && activeColumnKey !== "select") {
            return;
          }

          setColWidth(activeColumnKey, newWidth);
          applyTableWidth();
        }

        function stopResize() {
          resizer.classList.remove("active");
          document.body.classList.remove("resizing-column");

          document.removeEventListener("mousemove", resizeWithMouse);
          document.removeEventListener("mouseup", stopResize);

          document.removeEventListener("touchmove", resizeWithTouch);
          document.removeEventListener("touchend", stopResize);

          saveColumnWidths();
          activeColumnKey = "";
        }
      });

      function saveColumnWidths() {
        const widths = {};

        Array.from(table.querySelectorAll("colgroup col[data-col]")).forEach(function (col) {
          const key = String(col.dataset.col || "");
          if (!key) return;

          widths[key] = getColWidth(key);
        });

        localStorage.setItem(storageKey, JSON.stringify(widths));
      }
    }

    window.addEventListener("beforeunload", function () {
      if (supabaseClient && customerRealtimeChannel) {
        try {
          supabaseClient.removeChannel(customerRealtimeChannel);
        } catch (error) {}
      }
    });

  