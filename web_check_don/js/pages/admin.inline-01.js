
    (() => {

      'use strict';


      /* =========================
         ELEMENT
      ========================= */

      const yearElement =
        document.getElementById(
          'year'
        );

      const linkQuanLyNhanVien =
        document.getElementById(
          'linkQuanLyNhanVien'
        );

      const linkDanhSachQuyen =
        document.getElementById(
          'linkDanhSachQuyen'
        );

      const btnBack =
        document.getElementById(
          'btnBack'
        );


      /* =========================
         CHUYỂN TRANG
         KHÔNG TOKEN
      ========================= */

      function goPage(url) {

        window.location.assign(
          url
        );

      }


      /* =========================
         KHỞI TẠO TRANG
      ========================= */

      document.addEventListener(
        'DOMContentLoaded',
        async () => {

          try {


            /* =========================
               1. KIỂM TRA LOGIN

               check_login.js
               sẽ kiểm tra:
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


            /* =========================
               2. LOGIN SAI
            ========================= */

            if (!loginOk) {

              return;

            }


            console.log(
              '[ADMIN] LOGIN OK:',
              loginOk.ma_nv,
              loginOk.ten_nv || ''
            );


            /* =========================
               3. LOGIN ĐÚNG
               MỚI HIỆN TRANG
            ========================= */

            document.body.classList.add(
              'ready'
            );


            /* =========================
               4. NĂM HIỆN TẠI
            ========================= */

            if (yearElement) {

              yearElement.textContent =
                new Date()
                  .getFullYear();

            }


            /* =========================
               5. QUẢN LÝ NHÂN VIÊN
            ========================= */

            if (linkQuanLyNhanVien) {

              linkQuanLyNhanVien.href =
                './qly_nhanvien.html';


              linkQuanLyNhanVien
                .addEventListener(
                  'click',
                  event => {

                    event.preventDefault();


                    goPage(
                      './qly_nhanvien.html'
                    );

                  }
                );

            }


            /* =========================
               6. DANH SÁCH QUYỀN
            ========================= */

            if (linkDanhSachQuyen) {

              linkDanhSachQuyen.href =
                './danh_sach_quyen.html';


              linkDanhSachQuyen
                .addEventListener(
                  'click',
                  event => {

                    event.preventDefault();


                    goPage(
                      './danh_sach_quyen.html'
                    );

                  }
                );

            }


            /* =========================
               7. QUAY LẠI MAIN
            ========================= */

            if (btnBack) {

              btnBack.addEventListener(
                'click',
                () => {

                  goPage(
                    './main.html'
                  );

                }
              );

            }


          } catch (error) {


            console.error(
              '[ADMIN] ERROR:',
              error
            );


            /* =========================
               LỖI LOGIN
               VỀ TRANG ĐĂNG NHẬP
            ========================= */

            try {

              localStorage.removeItem(
                'nv'
              );

              sessionStorage.removeItem(
                'nv_ctx'
              );

            } catch {}


            location.replace(
              './login.html'
            );

          }

        }
      );

    })();
  