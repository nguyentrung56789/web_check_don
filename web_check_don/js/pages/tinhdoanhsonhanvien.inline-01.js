
    (() => {
      'use strict';

      // =========================
      // CẤU HÌNH
      // =========================
      const WEBHOOK_TINH_DOANH_SO =
        'https://n8n.clawbot.io.vn/webhook/tinh_doanh_so';

      const FORM_XEM_DOANH_SO =
        './doanh_so_nhan_vien.html';

      const FORM_QUAY_LAI =
        './kinh_doanh.html';

      // =========================
      // ELEMENTS
      // =========================
      const btn =
        document.getElementById('btn');

      const ymInp =
        document.getElementById('ym');

      const toast =
        document.getElementById('toast');

      const spin =
        document.getElementById('spin');

      const btnXemDoanhSo =
        document.getElementById('btnXemDoanhSo');

      const btnBack =
        document.getElementById('btnBack');

      // =========================
      // UI HELPER
      // =========================
      function showToast(msg, ok = false) {
        toast.textContent = msg;
        toast.className =
          'toast ' + (ok ? 'ok' : 'err');
        toast.style.display = 'block';
      }

      function hideToast() {
        toast.style.display = 'none';
        toast.textContent = '';
      }

      function setLoading(isLoading) {
        btn.disabled = isLoading;
        spin.style.display =
          isLoading ? 'inline-block' : 'none';
      }

      function openPage(path) {
        window.location.assign(path);
      }

      // =========================
      // MẶC ĐỊNH THÁNG HIỆN TẠI
      // =========================
      function setDefaultMonth() {
        const d = new Date();
        const y = d.getFullYear();
        const m =
          String(d.getMonth() + 1).padStart(2, '0');

        ymInp.value = `${y}-${m}`;
      }

      // =========================
      // VALIDATE
      // =========================
      function validateMonth(v) {
        return /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
      }

      // =========================
      // LÀM SẠCH PHẢN HỒI N8N
      // =========================
      function cleanWebhookResponse(text) {
        return String(text || '')
          .trim()
          .replace(/^=\s*/, '')
          .replace(/<\/?div[^>]*>/gi, '')
          .replace(/<\/?h[1-6][^>]*>/gi, '')
          .replace(/<\/?p[^>]*>/gi, '')
          .replace(/<\/?b[^>]*>/gi, '')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/&nbsp;/gi, ' ')
          .replace(/&lt;/gi, '<')
          .replace(/&gt;/gi, '>')
          .replace(/&amp;/gi, '&')
          .replace(/\s+\n/g, '\n')
          .replace(/\n\s+/g, '\n')
          .replace(/[ \t]{2,}/g, ' ')
          .trim();
      }

      // =========================
      // GỌI WEBHOOK N8N
      // =========================
      async function callWebhook(month) {
        const formData =
          new URLSearchParams();

        formData.append(
          'month',
          month
        );

        const resp =
          await fetch(
            WEBHOOK_TINH_DOANH_SO,
            {
              method: 'POST',
              body: formData
            }
          );

        let detail = '';

        try {
          detail =
            await resp.text();
        } catch {}

        if (!resp.ok) {
          throw new Error(
            `HTTP ${resp.status} — ${
              detail ||
              'Gọi webhook thất bại'
            }`
          );
        }

        return detail;
      }

      // =========================
      // EVENTS
      // =========================
      function bindEvents() {
        btn.addEventListener(
          'click',
          async () => {
            hideToast();

            const month =
              (ymInp.value || '').trim();

            if (!validateMonth(month)) {
              showToast(
                '❌ Lỗi tháng! Vui lòng chọn đúng định dạng YYYY-MM.',
                false
              );

              ymInp.focus();
              return;
            }

            setLoading(true);

            showToast(
              `⏳ Đang tính doanh số tháng ${month}...`,
              true
            );

            try {
              const resultText =
                await callWebhook(month);

              const cleanText =
                cleanWebhookResponse(
                  resultText
                );

              showToast(
                cleanText ||
                `✅ Đã tính doanh số xong tháng ${month}`,
                true
              );

            } catch (err) {
              showToast(
                `❌ Gọi webhook lỗi: ${err.message}`,
                false
              );

            } finally {
              setLoading(false);
            }
          }
        );

        btnXemDoanhSo.addEventListener(
          'click',
          () => {
            openPage(
              FORM_XEM_DOANH_SO
            );
          }
        );

        btnBack.addEventListener(
          'click',
          () => {
            openPage(
              FORM_QUAY_LAI
            );
          }
        );

        ymInp.addEventListener(
          'keydown',
          e => {
            if (e.key === 'Enter') {
              btn.click();
            }
          }
        );
      }

      // =========================
      // KHỞI TẠO
      // =========================
      document.addEventListener(
        'DOMContentLoaded',
        async () => {
          try {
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

            console.log(
              '[TINH_DOANH_SO] LOGIN OK:',
              loginOk.ma_nv,
              loginOk.ten_nv || ''
            );

            setDefaultMonth();
            bindEvents();

            document.body.classList.add(
              'ready'
            );

          } catch (error) {
            console.error(
              '[TINH_DOANH_SO] ERROR:',
              error
            );

            if (
              typeof window.logoutCheck ===
              'function'
            ) {
              window.logoutCheck(
                error?.message ||
                'Không kiểm tra được đăng nhập'
              );
            } else {
              window.location.replace(
                './login.html'
              );
            }
          }
        }
      );
    })();
  