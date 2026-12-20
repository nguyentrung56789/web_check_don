

const LOGIN_STORAGE_KEY = 'nv';

export function readUser() {
  const raw = localStorage.getItem(LOGIN_STORAGE_KEY);
  if (!raw) {
    location.replace('./login.html' + location.search);
    throw new Error('Chưa đăng nhập');
  }

  try {
    return JSON.parse(raw);
  } catch {
    localStorage.removeItem(LOGIN_STORAGE_KEY);
    location.replace('./login.html' + location.search);
    throw new Error('Dữ liệu đăng nhập không hợp lệ');
  }
}

export function getAccessToken() {
  const params = new URLSearchParams(location.search);

  return (
    params.get('token') ||
    params.get('access_token') ||
    params.get('auth_token') ||
    sessionStorage.getItem('access_token') ||
    localStorage.getItem('access_token') ||
    ''
  );
}

export function rememberToken() {
  const token = getAccessToken();
  if (token) sessionStorage.setItem('access_token', token);
  return token;
}

export function openWithToken(path) {
  const url = new URL(path, location.href);

  // Giữ toàn bộ tham số hiện có, bao gồm token.
  new URLSearchParams(location.search).forEach((value, key) => {
    url.searchParams.set(key, value);
  });

  const token = getAccessToken();
  if (token && !url.searchParams.has('token')) {
    url.searchParams.set('token', token);
  }

  location.assign(url.href);
}

export function logout() { void window.logoutSession(); }

export function initPage(title) {
  const user = readUser();
  const token = rememberToken();

  document.querySelector('[data-page-title]').textContent = title;
  document.querySelector('[data-user-name]').textContent =
    user?.ten_nv || user?.ma_nv || 'Nhân viên';

  document.querySelector('[data-token-state]').textContent =
    token ? `Token đã được giữ khi mở trang: ${token.slice(0, 10)}••••••` :
            'Không tìm thấy token trên URL hoặc bộ nhớ trình duyệt.';

  document.querySelector('[data-back]')?.addEventListener('click', () => {
    openWithToken('./main.html');
  });

  document.querySelector('[data-logout]')?.addEventListener('click', logout);

  document.querySelectorAll('[data-open]').forEach(button => {
    button.addEventListener('click', () => openWithToken(button.dataset.open));
  });

  document.querySelector('[data-year]').textContent = new Date().getFullYear();
  document.body.classList.remove('loading');
}


initPage('KHO');

