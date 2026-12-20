
(async function protectedInit(){
  let daXacThuc = false;

  try {
    if (typeof window.checkLogin !== 'function') {
      throw new Error('Không tìm thấy check_login.js');
    }

    const loginOk = await window.checkLogin();
    if (!loginOk) return;

    daXacThuc = true;

    console.log(
      '[CHECK_DON] LOGIN OK:',
      loginOk.ma_nv,
      loginOk.ten_nv || ''
    );

    document.body.classList.add('ready');

    if (typeof init !== 'function') {
      throw new Error('Không tìm thấy hàm init()');
    }

    await init();

  } catch (error) {
    console.error('[CHECK_DON] INIT ERROR:', error);

    if (!daXacThuc) {
      if (typeof window.logoutCheck === 'function') {
        window.logoutCheck(
          error?.message || 'Không kiểm tra được đăng nhập'
        );
      } else {
        location.replace('./login.html');
      }
      return;
    }

    document.body.classList.add('ready');

    const sbMsg = document.getElementById('sbMsg');
    if (sbMsg) {
      sbMsg.textContent =
        'Lỗi khởi tạo: ' + (error?.message || error);
      sbMsg.className = 'err';
    }
  }
})();
