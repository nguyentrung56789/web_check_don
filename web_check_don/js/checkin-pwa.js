(() => {
  'use strict';
  const button = document.getElementById('ncPwaInstall');
  const guide = document.getElementById('ncPwaGuide');
  const standalone = window.matchMedia('(display-mode: standalone)');
  let installPrompt = null;
  const isInstalled = () => navigator.standalone === true || standalone.matches;
  const syncButton = () => {
    if (button) button.hidden = isInstalled();
  };
  try {
    if (isInstalled() || new URLSearchParams(location.search).get('pwa') === 'checkin') {
      sessionStorage.setItem('nc_checkin_pwa', '1');
    }
  } catch {}
  syncButton();
  standalone.addEventListener?.('change', syncButton);
  window.addEventListener('beforeinstallprompt', event => {
    if (!button) return;
    event.preventDefault();
    installPrompt = event;
    syncButton();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    if (button) button.hidden = true;
    if (guide?.open) guide.close();
  });
  button?.addEventListener('click', async () => {
    if (isInstalled()) return;
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      button.disabled = true;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice.outcome === 'accepted') button.hidden = true;
        return;
      } catch {
        // If the browser cannot show its own prompt, show manual instructions.
      } finally { button.disabled = false; }
    }
    if (guide && typeof guide.showModal === 'function') {
      if (!guide.open) guide.showModal();
    } else {
      window.alert('Safari: Chia sẻ → Thêm vào màn hình chính. Chrome: menu ⋮ → Cài đặt ứng dụng.');
    }
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/checkin-sw.js', { scope: '/checkin_khach_hang.html', updateViaCache: 'none' })
      .catch(error => console.warn('Không đăng ký được PWA Check-in:', error));
  }
})();
