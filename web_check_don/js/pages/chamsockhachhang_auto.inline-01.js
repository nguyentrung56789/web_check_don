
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
    const TABLE_KHACH_HANG = getConfiguredTableName("kh", "sql_khachhang_nhanvien");
    const TABLE_KHACH_HANG_NHANVIEN = getConfiguredTableName("kh", "kv_khachhang_nhanvien");
    const TABLE_KHACH_HANG_NHANVIEN_GUITIN = "kv_khachhang_nhanvien_guitin";
    const VIEW_HANG_HOA_THEO_KHACH = "sql_hanghoa_theokhach";
    const PRODUCT_DETAIL_MAX_ROWS = 500;
    const UPDATE_CHATWOOT_WEBHOOK_URL = "https://n8n.clawbot.io.vn/webhook/capnhat-chatwoot";
    const ZALO_CHAT_WEBHOOK_URL = "https://n8n.clawbot.io.vn/webhook/my-zalo-chatwoot";

    // Giữ alias để các đoạn code cũ không bị lỗi, nhưng tất cả cập nhật KH/NV đều đi vào capnhat-chatwoot.
    const UPDATE_STAFF_WEBHOOK_URL = UPDATE_CHATWOOT_WEBHOOK_URL;

    let currentUser = getLoginUser();
    const COLUMN_VISIBILITY_STORAGE_KEY = "ds_khachhang_hidden_columns";
    const CUSTOMER_TABLE_COLUMNS = [
      { key: "ma_kh", label: "Mã KH", required: true },
      { key: "ten_kh", label: "Tên khách hàng", required: true },
      { key: "alias_name", label: "Alias name" },
      { key: "sdt", label: "Số điện thoại" },
      { key: "cong_no", label: "Công nợ" },
      { key: "ma_nv", label: "Nhân viên" },
      { key: "conversation_id", label: "conversation_id" },
      { key: "ngay_chat_cuoi", label: "Ngày" },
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

    window.addEventListener("message", handleChatwootMessage);

    if (selectAllRows) {
      selectAllRows.addEventListener("change", function () {
        setAllVisibleRowsSelected(selectAllRows.checked);
      });
    }
async function syncSelectedCustomersToGuiTin(selectedRows) {
      if (!supabaseClient) {
        throw new Error("Supabase chưa sẵn sàng.");
      }

      const selectedMaKh = Array.from(new Set(
        (selectedRows || [])
          .map(function (row) { return String(row.ma_kh || "").trim(); })
          .filter(Boolean)
      ));

      if (selectedMaKh.length === 0) {
        throw new Error("Chưa chọn khách hàng nào.");
      }

      const { data: customerIdRows, error: customerIdError } = await supabaseClient
        .from(TABLE_KHACH_HANG)
        .select("ma_kh, ten_kh, ma_nv, dia_chi, khu_vuc, phuong_xa, dien_thoai, conversation_id, contact_id, ngay_chat_cuoi, uid_from")
        .in("ma_kh", selectedMaKh);

      if (customerIdError) {
        throw customerIdError;
      }

      const customerIdMap = new Map();
      (customerIdRows || []).forEach(function (row) {
        customerIdMap.set(String(row.ma_kh || "").trim(), row);
      });

      const selectedMaNv = Array.from(new Set(
        []
          .concat(customerIdRows || [])
          .concat(selectedRows || [])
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

      // Xóa danh sách gửi tin cũ trước khi ghi danh sách mới.
      const { error: deleteError } = await supabaseClient
        .from(TABLE_KHACH_HANG_NHANVIEN_GUITIN)
        .delete()
        .not("conversation_id", "is", null);

      if (deleteError) {
        throw deleteError;
      }

      const mappedRows = (selectedRows || []).map(function (row) {
        const maKh = String(row.ma_kh || "").trim();
        const idRow = customerIdMap.get(maKh) || {};

        const maNv = idRow.ma_nv
          ? String(idRow.ma_nv).trim()
          : (row.ma_nv ? String(row.ma_nv).trim() : null);

        const rawConversationId =
          row.conversation_id ?? idRow.conversation_id ?? null;

        const conversationId =
          rawConversationId == null
            ? null
            : String(rawConversationId).trim();

        return {
          ma_kh: maKh,
          ten_kh: String(idRow.ten_kh ?? row.ten_kh ?? "").trim() || null,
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

          conversation_id: conversationId || null,
          contact_id: idRow.contact_id ?? row.contact_id ?? null,
          ngay_chat_cuoi: idRow.ngay_chat_cuoi ?? row.ngay_chat_cuoi ?? null,
          uid_from: idRow.uid_from ?? row.uid_from ?? null,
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

      const { error: insertError } = await supabaseClient
        .from(TABLE_KHACH_HANG_NHANVIEN_GUITIN)
        .insert(rowsToInsert);

      if (insertError) {
        throw insertError;
      }

      return rowsToInsert.length;
    }

    async function runSelectedCustomers() {
      const selectedRows = getSelectedCustomerRows();

      if (!selectedRows || selectedRows.length === 0) {
        showNotice("Chưa chọn dòng nào để chạy.", "error", 3000);
        return;
      }

      try {
        runSelectedBtn.disabled = true;
        runSelectedBtn.textContent = "Đang cập nhật...";

        const count = await syncSelectedCustomersToGuiTin(selectedRows);

        runSelectedBtn.textContent = "Đang mở...";

        const popupUrl = "./chamsockhachhang_guitin.html";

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
          popupUrl,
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
          throw new Error("Trình duyệt đang chặn popup.");
        }

        popupWindow.focus();

        showNotice(
          "Đã cập nhật " + count + " khách. Đã mở form gửi tin.",
          "success",
          1800
        );

      } catch (error) {
        console.error("Lỗi mở form gửi tin:", error);

        showNotice(
          "Không mở được form gửi tin: " +
          (error.message || String(error)),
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

    initSupabase().then(async function () {
      requestChatwootContext();
      setTimeout(requestChatwootContext, 500);
      setTimeout(requestChatwootContext, 1200);

      await initPage();
      enableColumnResize();
      initColumnVisibility();

      // Sau khi dữ liệu ban đầu tải xong, tự tìm và nhảy tới hội thoại đang mở.
      scheduleLocateCurrentChatwootRow(150);
    }).catch(function (error) {
      console.error("Lỗi khởi tạo trang:", error);
      customerBody.innerHTML = `
        <tr>
          <td colspan="10">Lỗi khởi tạo: ${escapeHtml(error.message || String(error))}</td>
        </tr>
      `;
    });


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
        - Tên khách hàng -> ten_kh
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
        "ten_kh",
        "alias_name",
        "dien_thoai",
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

      const options = Array.from(getStaffOptions());
      options.forEach(function (option) {
        option.checked = option.value === "all";
      });

      updateStaffButtonText();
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

    async function buildWebhookPayload(action, maKh, maNv, extra) {
      const data = extra || {};

      const contextConversationId = data.conversation_id || data.chatwoot_conversation_id
        ? String(data.conversation_id || data.chatwoot_conversation_id)
        : null;

      if (!contextConversationId) {
        await waitForChatwootContext();
      }

      const conversationId = contextConversationId || getCurrentConversationId();
      const contactId = data.contact_id || getCurrentContactId();

      return {
        action: action,
        ma_kh: maKh,
        ma_nv: normalizeNullableMaNv(maNv),
        conversation_id: conversationId ? String(conversationId) : null,
        chatwoot_conversation_id: conversationId ? String(conversationId) : null,
        contact_id: contactId ? String(contactId) : null,
        source: data.source || "",
        ...data
      };
    }

    async function sendCustomerWebhook(action, maKh, maNv, extra, options) {
      const opts = options || {};
      const payload = await buildWebhookPayload(action, maKh, maNv, extra || {});

      if (opts.requireConversation && !payload.conversation_id) {
        console.error("Thiếu conversation_id khi gửi webhook:", {
          payload: payload,
          chatwootContext: chatwootContext,
          iframe_url: window.location.href,
          referrer: document.referrer
        });

        throw new Error("Chưa lấy được ID hội thoại từ Chatwoot appContext.");
      }

      const webhookUrl = opts.webhookUrl || UPDATE_STAFF_WEBHOOK_URL;
      console.log("SEND WEBHOOK PAYLOAD:", payload, "URL:", webhookUrl);

      const resp = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const text = await resp.text();
      let result = {};

      try {
        result = text ? JSON.parse(text) : {};
      } catch (error) {
        result = { raw: text };
      }

      if (!resp.ok) {
        throw new Error(result.message || text || "Webhook lỗi");
      }

      return {
        payload: payload,
        result: result
      };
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
      const customer = getCustomerByMaKh(maKh);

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

      zaloChatTitle.textContent = "Zalo chat - " + currentZaloChatRow.ma_kh;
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
        const formData = new FormData();

        formData.append("action", "zalo_chat");
        formData.append("source", "zalo_chat_button");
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
        formData.append("ma_nv", currentZaloChatRow.ma_nv || currentZaloChatRow.selected_ma_nv || "");
        formData.append("ten_nv", currentZaloChatRow.ten_nv || currentZaloChatRow.selected_ten_nv || "");
        formData.append("selected_id_nv", currentZaloChatRow.selected_id_nv || "");
        formData.append("selected_ma_nv", currentZaloChatRow.selected_ma_nv || "");
        formData.append("selected_ten_nv", currentZaloChatRow.selected_ten_nv || "");

        if (file) {
          formData.append("attachment", file, file.name);
          formData.append("attachment_name", file.name);
          formData.append("attachment_type", file.type || "");
          formData.append("attachment_size", String(file.size || 0));

          if (file.type.startsWith("image/")) {
            formData.append("attachment_kind", "image");
          } else if (file.type.startsWith("video/")) {
            formData.append("attachment_kind", "video");
          } else {
            formData.append("attachment_kind", "file");
          }
        } else {
          formData.append("attachment_kind", "text");
        }

        const resp = await fetch(ZALO_CHAT_WEBHOOK_URL, {
          method: "POST",
          body: formData
        });

        const text = await resp.text();
        let result = {};

        try {
          result = text ? JSON.parse(text) : {};
        } catch (error) {
          result = { raw: text };
        }

        if (!resp.ok) {
          throw new Error(result.message || text || "Webhook lỗi");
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

        await sendCustomerWebhook(
          "set_khachhang_nhanvien",
          maKhText,
          valueToSave,
          {
            table: TABLE_KHACH_HANG,
            source: "kv_khachhang_ma_nv_select",
            mode: "single_staff_kv_khachhang_only",
            id_nv: staff ? normalizeKiotStaffId(staff.id_nv) : valueToSave,
            ma_nv: valueToSave,
            selected_id_nv: staff ? normalizeKiotStaffId(staff.id_nv) : valueToSave,
            selected_ma_nv: valueToSave,
            selected_ten_nv: staff ? staff.ten_nv : ""
          },
          { requireConversation: false, webhookUrl: UPDATE_CHATWOOT_WEBHOOK_URL }
        ).catch(function (webhookError) {
          console.warn("Webhook cập nhật nhân viên lỗi:", webhookError);
        });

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
      if (sortField === "ma_nv") return "ma_nv";
      if (sortField === "ngay_chat_cuoi") return "ngay_chat_cuoi";
      if (sortField === "conversation_id") return "conversation_id";
      if (sortField === "alias_name") return "alias_name";
      if (sortField === "ten_kh") return "ten_kh";
      if (sortField === "ma_kh") return "ma_kh";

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
              <td colspan="8">Đang tải danh sách khách hàng...</td>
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

    async function loadCustomersFromSupabase(page = 1) {
      if (isLoadingCustomers) {
        return;
      }

      if (!supabaseClient) {
        customerBody.innerHTML = `
          <tr>
            <td colspan="10">Supabase chưa sẵn sàng.</td>
          </tr>
        `;
        return;
      }

      currentPage = page;

      const from = (currentPage - 1) * pageSize;
      const to = from + pageSize - 1;
      const keyword = searchInput.value.trim();
      const selectedStaffDbCodes = getSelectedStaffDbCodes();

      setCustomerLoading(true);

      const dbSortField = getDbSortField();
      const ascending = getDbSortAscending();

      let query = supabaseClient
        .from(TABLE_KHACH_HANG)
        .select("ma_kh, ten_kh, alias_name, dien_thoai, congno, ma_nv, ngay_chat_cuoi, conversation_id, contact_id, uid_from", { count: "exact" })
        .order(dbSortField, { ascending: ascending, nullsFirst: false });

      query = applySearchAllColumns(query, keyword);

      if (selectedStaffDbCodes.length > 0) {
        query = query.in("ma_nv", selectedStaffDbCodes);
      }

      query = query.range(from, to);

      const { data, error, count } = await query;

      if (error) {
        if (String(error.message || "").includes("ma_nv")) {
          setCustomerLoading(false);
          return loadCustomersWithoutStaff(page);
        }

        customerBody.innerHTML = `
          <tr>
            <td colspan="10">
              Lỗi tải dữ liệu: ${escapeHtml(error.message || JSON.stringify(error))}
            </td>
          </tr>
        `;

        setCustomerLoading(false);
        return;
      }

      totalRows = count || 0;

      customers = (data || []).map(function (item) {
        return {
          ma_kh: item.ma_kh || "",
          ten_kh: item.ten_kh || "",
          alias_name: item.alias_name || "",
          sdt: item.dien_thoai || "",
          cong_no: item.congno || 0,
          ma_nv: normalizeNullableMaNv(item.ma_nv),
          ngay_chat_cuoi: item.ngay_chat_cuoi || null,
          conversation_id: item.conversation_id || null,
          contact_id: item.contact_id || null,
          uid_from: item.uid_from || null
        };
      });

      await loadCustomerStaffAssignments(customers.map(function (item) { return item.ma_kh; }));
      renderCustomers();
      setCustomerLoading(false);
    }

    async function loadCustomersWithoutStaff(page = 1) {
      if (isLoadingCustomers || !supabaseClient) {
        return;
      }

      currentPage = page;

      const from = (currentPage - 1) * pageSize;
      const to = from + pageSize - 1;
      const keyword = searchInput.value.trim();

      setCustomerLoading(true);

      const dbSortField = getDbSortField();
      const ascending = getDbSortAscending();

      let query = supabaseClient
        .from(TABLE_KHACH_HANG)
        .select("ma_kh, ten_kh, alias_name, dien_thoai, congno, ngay_chat_cuoi, conversation_id, contact_id, uid_from", { count: "exact" })
        .order(dbSortField, { ascending: ascending, nullsFirst: false })
        .range(from, to);

      query = applySearchAllColumns(query, keyword);

      const { data, error, count } = await query;

      if (error) {
        customerBody.innerHTML = `
          <tr>
            <td colspan="10">
              Lỗi tải dữ liệu: ${escapeHtml(error.message || JSON.stringify(error))}
            </td>
          </tr>
        `;

        setCustomerLoading(false);
        return;
      }

      totalRows = count || 0;

      customers = (data || []).map(function (item) {
        return {
          ma_kh: item.ma_kh || "",
          ten_kh: item.ten_kh || "",
          alias_name: item.alias_name || "",
          sdt: item.dien_thoai || "",
          cong_no: item.congno || 0,
          ma_nv: "",
          ngay_chat_cuoi: item.ngay_chat_cuoi || null,
          conversation_id: item.conversation_id || null,
          contact_id: item.contact_id || null,
          uid_from: item.uid_from || null
        };
      });

      await loadCustomerStaffAssignments(customers.map(function (item) { return item.ma_kh; }));
      renderCustomers();
      setCustomerLoading(false);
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
      const params = new URLSearchParams(window.location.search);

      const nv =
        safeParseStorage("nv", localStorage) ||
        safeParseStorage("chatwoot_crm_user", localStorage) ||
        safeParseStorage("nv_ctx", sessionStorage) ||
        null;

      const maNvUrl = String(params.get("ma_nv") || "").trim();
      const tenNvUrl = String(params.get("ten_nv") || "").trim();

      const maNv = maNvUrl || String(nv?.ma_nv || "").trim();
      const tenNv = tenNvUrl || String(nv?.ten_nv || "").trim();

      if (!maNv) {
        return null;
      }

      return {
        ...(nv || {}),
        ma_nv: maNv,
        ten_nv: tenNv || maNv
      };
    }

    async function initPage() {
      currentUser = getLoginUser();

      if (!currentUser || !currentUser.ma_nv) {
        alert("Không tìm thấy mã nhân viên. Vui lòng vào từ Trang chính.");
        window.location.replace("./main.html");
        return;
      }

      showUserInfo();
      await loadStaffFromSupabase();
      await loadCustomersFromSupabase(1);
    }

    function showUserInfo() {
      userInfo.textContent = `${currentUser.ten_nv || currentUser.ma_nv} - ${currentUser.ma_nv}`;
    }
logoutBtn.addEventListener("click", function () {
      const target = new URL("./main.html", window.location.href);
      const token = new URLSearchParams(window.location.search).get("token");
      if (token) target.searchParams.set("token", token);
      window.location.assign(target.toString());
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

      const selectedNames = selectedOptions.map(function (option) {
        return option.dataset.name || getStaffNameByCode(option.value);
      });

      staffDropdownBtn.textContent = selectedNames.join(", ");
    }
    function renderCustomers() {
      if (!currentUser) {
        return;
      }

      const staffList = getSelectedStaffList();
      const list = customers;

      // Lọc theo CHÍNH DÒNG hiện tại.
      // Không lookup lại bằng ma_kh vì một ma_kh có thể có nhiều conversation_id,
      // nếu lookup bằng ma_kh sẽ luôn lấy dòng đầu và làm sai bộ lọc.
      const filtered = list.filter(function (item) {
        if (staffList.length === 0) {
          return true;
        }

        const itemStaff = getStaffByAnyCode(item.id_nv || item.ma_nv);
        const itemIdNv = normalizeKiotStaffId(
          itemStaff ? itemStaff.id_nv : (item.id_nv || item.ma_nv)
        ).toLowerCase();

        return staffList.some(function (staffIdNv) {
          return itemIdNv === normalizeKiotStaffId(staffIdNv).toLowerCase();
        });
      });

      // Không sort cục bộ ở đây.
      // Dữ liệu đã được Supabase order theo toàn bộ bảng trước khi .range() phân trang.

      if (filtered.length === 0) {
        customerBody.innerHTML = `
          <tr>
            <td colspan="10">Không có dữ liệu.</td>
          </tr>
        `;
        return;
      }

      customerBody.innerHTML = filtered.map(function (item) {
        const rowStaff = getStaffByAnyCode(item.id_nv || item.ma_nv);
        const staffTitle = String(
          item.ten_nv ||
          (rowStaff ? rowStaff.ten_nv : "") ||
          item.ma_nv ||
          item.id_nv ||
          ""
        ).trim();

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
            <td data-col="ma_kh" title="${escapeHtml(item.ma_kh || "")}">${escapeHtml(item.ma_kh || "")}</td>
            <td data-col="ten_kh" title="${escapeHtml(item.ten_kh || "")}">${escapeHtml(item.ten_kh || "")}</td>
            <td data-col="alias_name" title="${escapeHtml(item.alias_name || "")}">${escapeHtml(item.alias_name || "")}</td>
            <td data-col="sdt" title="${escapeHtml(item.sdt || "")}">${escapeHtml(item.sdt || "")}</td>
            <td data-col="cong_no" title="${formatMoney(item.cong_no)}">${formatMoney(item.cong_no)}</td>
            <td data-col="ma_nv" title="${escapeHtml(staffTitle)}">
              ${escapeHtml(staffTitle || "")}
            </td>
            <td data-col="conversation_id" title="${escapeHtml(item.conversation_id || "")}">
              ${escapeHtml(item.conversation_id || "")}
            </td>
            <td data-col="ngay_chat_cuoi" title="${escapeHtml(formatDateOnlySafe(item.ngay_chat_cuoi))}">
              ${escapeHtml(formatDateOnlySafe(item.ngay_chat_cuoi))}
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
            <td colspan="10">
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

    function updateSelectedCountText() {
      const count = selectedCustomerKeys.size;

      if (selectedCountText) {
        selectedCountText.textContent = "Đã chọn: " + count;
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

    function handleRowSelectionChange(box) {
      const selectionKey = getCheckboxSelectionKey(box);
      if (!selectionKey) return;

      if (box.checked) {
        selectedCustomerKeys.add(selectionKey);
      } else {
        selectedCustomerKeys.delete(selectionKey);
      }

      syncSelectionUi();
    }

    function setAllVisibleRowsSelected(checked) {
      getVisibleCustomerCheckboxes().forEach(function (box) {
        const selectionKey = getCheckboxSelectionKey(box);
        if (!selectionKey) return;

        if (checked) {
          selectedCustomerKeys.add(selectionKey);
        } else {
          selectedCustomerKeys.delete(selectionKey);
        }
      });

      syncSelectionUi();
    }

    function getSelectedCustomerRows() {
      return customers.filter(function (item) {
        return selectedCustomerKeys.has(getCustomerSelectionKey(item));
      });
    }


    window.handleRowSelectionChange = handleRowSelectionChange;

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
      applyColumnVisibility();
    }

    function enableColumnResize() {
      const table = document.querySelector(".customer-table");

      if (!table) {
        return;
      }

      const storageKey = "chatwoot_crm_customer_table_widths";
      const colList = Array.from(table.querySelectorAll("col"));
      const thList = Array.from(table.querySelectorAll("th.resizable"));
      const defaultWidths = [44, 130, 240, 150, 130, 160, 150, 160, 190];

      function getColWidth(index) {
        const col = colList[index];

        if (!col) {
          return defaultWidths[index] || 100;
        }

        const styleWidth = parseInt(col.style.width, 10);

        if (!Number.isNaN(styleWidth) && styleWidth > 0) {
          return styleWidth;
        }

        return defaultWidths[index] || 100;
      }

      function setColWidth(index, width) {
        const col = colList[index];

        if (!col) {
          return;
        }

        const safeWidth = Math.max(70, Math.round(width));
        col.style.width = safeWidth + "px";
      }

      function applyTableWidth() {
        recalculateCustomerTableWidth();
      }

      try {
        const savedWidths = JSON.parse(localStorage.getItem(storageKey) || "{}");

        colList.forEach(function (col, index) {
          const width = Number(savedWidths[index]);

          if (width && width >= 70) {
            setColWidth(index, width);
          } else {
            setColWidth(index, defaultWidths[index] || 100);
          }
        });
      } catch (error) {
        colList.forEach(function (col, index) {
          setColWidth(index, defaultWidths[index] || 100);
        });
      }

      applyTableWidth();

      thList.forEach(function (th) {
        const resizer = th.querySelector(".col-resizer");

        if (!resizer) {
          return;
        }

        const colIndex = Number(th.dataset.colIndex || 0);

        let startX = 0;
        let startWidth = 0;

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

          startX = pageX;
          startWidth = getColWidth(colIndex);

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
          const newWidth = startWidth + (pageX - startX);

          if (newWidth < 70) {
            return;
          }

          setColWidth(colIndex, newWidth);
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
        }
      });

      function saveColumnWidths() {
        const widths = {};

        colList.forEach(function (col, index) {
          widths[index] = getColWidth(index);
        });

        localStorage.setItem(storageKey, JSON.stringify(widths));
      }
    }
  