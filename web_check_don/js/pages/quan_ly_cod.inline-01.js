
    (() => {
      'use strict';

      /* =========================
         NẠP FILE JS CHÍNH
         SAU KHI LOGIN HỢP LỆ
      ========================= */
      function loadAppScript() {
        return new Promise((resolve, reject) => {
          const script =
            document.createElement('script');

          script.src =
            './js/Quan_ly_cod.js';

          script.onload =
            () => resolve();

          script.onerror =
            () => reject(
              new Error(
                'Không tải được ./js/Quan_ly_cod.js'
              )
            );

          document.body.appendChild(
            script
          );
        });
      }


      /* =========================
         KHỞI TẠO TRANG
      ========================= */
      document.addEventListener(
        'DOMContentLoaded',
        async () => {
          try {

            /* =========================
               1. CHECK LOGIN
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


            console.log(
              '[QUAN_LY_COD] LOGIN OK:',
              loginOk.ma_nv,
              loginOk.ten_nv || ''
            );


            /* =========================
               2. LOGIN ĐÚNG
               MỚI HIỆN GIAO DIỆN
            ========================= */

            document.body.classList.add(
              'ready'
            );


            /* =========================
               3. MỚI NẠP APP JS
            ========================= */

            await loadAppScript();


          } catch (error) {

            console.error(
              '[QUAN_LY_COD] ERROR:',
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

              return;
            }


            window.location.replace(
              './login.html'
            );

          }
        }
      );

    })();
  