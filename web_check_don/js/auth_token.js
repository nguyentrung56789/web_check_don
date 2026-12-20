// ===================== auth_token.js =====================

// Sinh token mới (khi đăng nhập)
window.makeAccess = function () {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  const token = Array.from(arr, b => b.toString(16).padStart(2,'0')).join('');
  sessionStorage.setItem('APP_ACCESS', token);
  return token;
};

// Legacy navigation marker only; actual access is checked by the server cookie
// middleware and the shared Realtime session guard. It is not a credential.
window.checkAccess = function () {
  const url = new URL(location.href);
  const token = url.searchParams.get('token') || sessionStorage.getItem('APP_ACCESS') || window.makeAccess();
  sessionStorage.setItem('APP_ACCESS',token);
  if(!url.searchParams.get('token')){
    url.searchParams.set('token',token);
    history.replaceState({},'',url.toString());
  }
  return true;
};
