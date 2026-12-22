
    import {
      quyen_duocxem,
      layDanhSachQuyenTrang
    } from '/js/phan_quyen.js';

    const $ = selector =>
      document.querySelector(selector);

    const permissionButtons = [
      ...document.querySelectorAll(
        '[data-phan-quyen]'
      )
    ];

    const emptyNote = $('#emptyNote');
    const errorNote = $('#errorNote');

    function readLoginUser() {
      const storageKeys = [
        'nv',
        'chatwoot_crm_user'
      ];

      for (const key of storageKeys) {
        try {
          const raw =
            localStorage.getItem(key);

          if (!raw) {
            continue;
          }

          const data = JSON.parse(raw);

          if (
            data &&
            typeof data === 'object'
          ) {
            return data;
          }
        } catch (error) {
          console.warn(
            `Không đọc được localStorage ${key}`,
            error
          );
        }
      }

      return null;
    }

    function goPage(url) {
      const target = new URL(url, location.href);
      location.href = target.toString();
    }

    function anTatCaNut() {
      for (
        const button
        of permissionButtons
      ) {
        button.classList.add(
          'hidden'
        );

        button.style.display =
          'none';

        button.dataset.duocXem =
          'false';
      }
    }

    async function apDungQuyen() {
      anTatCaNut();

      const permissionMenu =
        $('#permissionMenu');

      permissionMenu?.classList.remove(
        'loaded'
      );

      const danhSachQuyen =
        await layDanhSachQuyenTrang({
          batBuocTaiLai: true
        });

      const quyenMap = new Map(
        danhSachQuyen.map(item => [
          item.id_chucnang,
          item
        ])
      );

      let soNutDuocHien = 0;
      const results = [];

      for (const button of permissionButtons) {
        const idChucNang =
          String(
            button.dataset.idChucnang ||
            button.id ||
            ''
          )
            .trim()
            .toLowerCase();

        const quyen =
          quyenMap.get(idChucNang);

        const duocXem =
          quyen?.duoc_xem === true;

        button.dataset.duocXem =
          String(duocXem);

        button.dataset.tenChucnang =
          quyen?.ten_chucnang || '';

        const nameElement =
          button.querySelector(
            '.permission-name'
          );

        if (
          nameElement &&
          quyen?.ten_chucnang
        ) {
          nameElement.textContent =
            quyen.ten_chucnang;
        }

        if (duocXem) {
          button.classList.remove(
            'hidden'
          );

          button.classList.add(
            'permission-show'
          );

          button.style.display = '';

          button.style.animationDelay =
            `${soNutDuocHien * 45}ms`;

          soNutDuocHien += 1;
        }

        results.push({
          id_chucnang:
            idChucNang,
          ten_chucnang:
            quyen?.ten_chucnang || '',
          duoc_xem:
            duocXem
        });
      }

      emptyNote.style.display =
        soNutDuocHien === 0
          ? 'block'
          : 'none';

      requestAnimationFrame(() => {
        permissionMenu?.classList.add(
          'loaded'
        );
      });

      console.table(results);

      return results;
    }

    function ganSuKienNut() {
      for (
        const button
        of permissionButtons
      ) {
        button.addEventListener(
          'click',
          async () => {
            const idChucNang =
              String(
                button.dataset.idChucnang ||
                button.id ||
                ''
              )
                .trim()
                .toLowerCase();

            const url =
              button.dataset.url;

            /*
             * Kiểm tra lại quyền
             * ngay trước khi chuyển trang.
             */
            if (!await window.checkLogin(true)) return;
            const duocXem =
              await quyen_duocxem(
                idChucNang
              );

            if (!duocXem) {
              button.classList.add(
                'hidden'
              );

              button.style.display =
                'none';

              alert(
                'Bạn không có quyền sử dụng chức năng này.'
              );

              return;
            }

            if (!url) {
              alert(
                `Chưa đặt đường dẫn cho chức năng ${idChucNang}.`
              );

              return;
            }

            goPage(url);
          }
        );
      }
    }

    function khoiTaoTaiKhoan() {
      const loginUser =
        readLoginUser();

      if (!loginUser) {
        alert(
          'Không tìm thấy tài khoản đăng nhập.'
        );

        location.replace(
          './login.html'
        );

        return false;
      }

      const maNv =
        String(
          loginUser.ma_nv ||
          loginUser.id_nv ||
          ''
        ).trim();

      if (!maNv) {
        alert(
          'Tài khoản đăng nhập không có ma_nv.'
        );

        location.replace(
          './login.html'
        );

        return false;
      }

      $('#ten_nv').textContent =
        loginUser.ten_nv ||
        loginUser.name ||
        maNv;

      return true;
    }

    function khoiTaoMenuTaiKhoan() {
      const userBtn =
        $('#userBtn');

      const userMenu =
        $('#userMenu');

      userBtn.addEventListener(
        'click',
        event => {
          event.stopPropagation();

          const isOpen =
            userMenu.classList.toggle(
              'open'
            );

          userBtn.setAttribute(
            'aria-expanded',
            String(isOpen)
          );
        }
      );

      document.addEventListener(
        'click',
        event => {
          if (
            !userBtn.contains(
              event.target
            ) &&
            !userMenu.contains(
              event.target
            )
          ) {
            userMenu.classList.remove(
              'open'
            );

            userBtn.setAttribute(
              'aria-expanded',
              'false'
            );
          }
        }
      );

      $('#btnLogout').addEventListener('click', () => window.logoutSession());
    }

    function xoaPhienVaVeDangNhap() { window.logoutSession(); }

    document.addEventListener(
      'DOMContentLoaded',
      async () => {
        let daXacThuc = false;

        try {
          /*
           * 1) CHECK LOGIN TRƯỚC KHI HIỆN FORM.
           * check_login.js sẽ đối chiếu:
           *   - ma_nv
           *   - mat_khau
           *   - hoat_dong = true
           * với bảng kv_nhan_vien trên Supabase.
           */
          if (typeof window.checkLogin !== 'function') {
            throw new Error('Không tìm thấy check_login.js');
          }

          // Show only the non-sensitive home shell while the server validates the cookie.
          // Never enable permission buttons from cached identity.
          if (readLoginUser()?.ma_nv) {
            document.body.classList.add('ready');
            anTatCaNut();
          }
          const loginOk = await window.checkLogin();

          if (!loginOk) {
            return;
          }

          daXacThuc = true;

          /* 2) Sau khi đăng nhập hợp lệ mới khởi tạo tài khoản trên giao diện. */
          if (!khoiTaoTaiKhoan()) {
            return;
          }

          /* 3) Sau đó mới tải menu phân quyền. */
          khoiTaoMenuTaiKhoan();
          ganSuKienNut();

          document.getElementById('mainBootText').textContent='Đang tải menu theo quyền nhân viên…';
          document.body.classList.add('ready');
          await apDungQuyen();
        } catch (error) {
          console.error(
            'MAIN_INIT_ERROR:',
            error
          );

          if(!daXacThuc)document.getElementById('mainBootText').textContent='Không kiểm tra được đăng nhập. Vui lòng thử lại.';
          errorNote.style.display =
            'block';

          errorNote.textContent =
            [
              'Không thể tải phân quyền.',
              '',
              error?.message || String(error),
              '',
              'Mở F12 → Console để xem chi tiết.'
            ].join('\n');
        } finally {
          // Chỉ hiện giao diện sau khi check login đã hợp lệ.
          if (daXacThuc) {
            document.body.classList.add(
              'ready'
            );
          }
        }
      }
    );
  