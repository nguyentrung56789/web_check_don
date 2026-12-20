
(function setApiBase(){
  const q = new URLSearchParams(location.search);
  const override = q.get('apiBase');

  let base = override || (location.origin.startsWith('http') ? location.origin : '');
  if (!override && /localhost|127\.0\.0\.1/.test(location.hostname)) {
    if (!base || (location.port && location.port !== '3000')) {
      base = 'http://localhost:3000';
    }
  }

  window.API_BASE = base.replace(/\/+$/,'');
})();
