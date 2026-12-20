
    import {
      quyen_duocxem,
      layDanhSachQuyenTrang,
      layNhanVienVaVaiTro
    } from '/js/phan_quyen.js';

    const buttons = [
      ...document.querySelectorAll(
        '[data-phan-quyen]'
      )
    ];

    const permissionMenu =
      document.querySelector(
        '#permissionMenu'
      );

    const emptyNote =
      document.querySelector(
        '#emptyNote'
      );

    const errorNote =
      document.querySelector(
        '#errorNote'
      );

    function openPage(url) {
      window.location.assign(url);
    }

    function hideAllButtons() {
      for (const button of buttons) {
        button.classList.add(
          'hidden'
        );

        button.classList.remove(
          'permission-show'
        );

        button.style.display =
          'none';

        button.dataset.duocXem =
          'false';
      }
    }

    async function loadEmployeeName() {
      try {
        const nhanVien =
          await layNhanVienVaVaiTro();

        document.querySelector(
          '#tenNhanVien'
        ).textContent =
          nhanVien.ten_nv ||
          nhanVien.ma_nv ||
          'Nhân viên';
      } catch (error) {
        console.error(
          '[KINH_DOANH] Không lấy được tên nhân viên:',
          error
        );

        document.querySelector(
          '#tenNhanVien'
        ).textContent =
          'Nhân viên';
      }
    }

    async function applyPermissions() {
      hideAllButtons();

      permissionMenu.classList.remove(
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

      let visibleCount = 0;
      const results = [];

      for (const button of buttons) {
        const idChucNang =
          String(
            button.dataset.idChucnang ||
            button.id ||
            ''
          )
            .trim()
            .toLowerCase();

        const quyen =
          quyenMap.get(
            idChucNang
          );

        const allowed =
          quyen?.duoc_xem === true;

        button.dataset.duocXem =
          String(allowed);

        button.dataset.tenChucnang =
          quyen?.ten_chucnang || '';

        const nameElement =
          button.querySelector(
            '.permission-name'
          );

        if (
          nameElement &&
          button.dataset.fixedName !== 'true' &&
          quyen?.ten_chucnang
        ) {
          nameElement.textContent =
            quyen.ten_chucnang;
        }

        if (allowed) {
          button.classList.remove(
            'hidden'
          );

          button.classList.add(
            'permission-show'
          );

          button.style.display = '';

          button.style.animationDelay =
            `${visibleCount * 45}ms`;

          visibleCount += 1;
        }

        results.push({
          id_chucnang:
            idChucNang,
          ten_chucnang:
            quyen?.ten_chucnang || '',
          duoc_xem:
            allowed
        });
      }

      emptyNote.style.display =
        visibleCount === 0
          ? 'block'
          : 'none';

      requestAnimationFrame(() => {
        permissionMenu.classList.add(
          'loaded'
        );
      });

      console.table(results);
    }

    function bindButtons() {
      for (const button of buttons) {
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

            const allowed =
              await quyen_duocxem(
                idChucNang
              );

            if (!allowed) {
              button.classList.add(
                'hidden'
              );

              alert(
                'Bạn không có quyền sử dụng chức năng này.'
              );

              return;
            }

            const url =
              button.dataset.url;

            if (!url) {
              alert(
                `Chưa đặt đường dẫn cho chức năng ${idChucNang}.`
              );

              return;
            }

            openPage(url);
          }
        );
      }
    }

    document
      .querySelector('#btnBack')
      .addEventListener(
        'click',
        () => {
          openPage(
            './main.html'
          );
        }
      );

    document.addEventListener(
      'DOMContentLoaded',
      async () => {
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
            '[KINH_DOANH] LOGIN OK:',
            loginOk.ma_nv,
            loginOk.ten_nv || ''
          );

          /* Chỉ hiện giao diện sau khi login hợp lệ */
          document.body.classList.add(
            'ready'
          );

          /* =========================
             2. GẮN SỰ KIỆN
             3. TẢI TÊN NHÂN VIÊN
             4. TẢI PHÂN QUYỀN
          ========================= */
          bindButtons();

          await Promise.all([
            loadEmployeeName(),
            applyPermissions()
          ]);

        } catch (error) {
          console.error(
            '[KINH_DOANH_INIT]',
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

          permissionMenu.classList.add(
            'loaded'
          );

          errorNote.style.display =
            'block';

          errorNote.textContent =
            error?.message ||
            String(error);
        }
      }
    );
  