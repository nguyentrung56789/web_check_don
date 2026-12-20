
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

    function getToken() {
      return (
        new URLSearchParams(
          window.location.search
        ).get('token') ||
        sessionStorage.getItem(
          'APP_ACCESS'
        ) ||
        ''
      );
    }

    function openWithToken(url) {
      const target =
        new URL(
          url,
          window.location.href
        );

      const token =
        getToken();

      if (token) {
        target.searchParams.set(
          'token',
          token
        );
      }

      window.location.assign(
        target.toString()
      );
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
          '[KIEM_TRA_DON_HANG] Không lấy được tên nhân viên:',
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

        if (nameElement) {
          if (idChucNang === 'donghang') {
            nameElement.textContent = 'Đơn đóng hàng';
          } else if (quyen?.ten_chucnang) {
            nameElement.textContent = quyen.ten_chucnang;
          }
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

            openWithToken(url);
          }
        );
      }
    }

    document
      .querySelector('#btnBack')
      .addEventListener(
        'click',
        () => {
          if (
            document.referrer &&
            window.history.length > 1
          ) {
            window.history.back();
            return;
          }

          openWithToken(
            './main.html'
          );
        }
      );

    document.addEventListener(
      'DOMContentLoaded',
      async () => {
        try {
          bindButtons();

          await Promise.all([
            loadEmployeeName(),
            applyPermissions()
          ]);
        } catch (error) {
          console.error(
            '[KIEM_TRA_DON_HANG_INIT]',
            error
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
  