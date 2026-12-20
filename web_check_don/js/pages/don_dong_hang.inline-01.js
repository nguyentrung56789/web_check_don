
(function notifInit(){
  const bell = document.getElementById('notifyBell');
  const panel = document.getElementById('notifyPanel');
  const list = document.getElementById('notifyList');
  if (!bell || !panel) return;

  bell.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'block' ? 'none' : 'block';
    panel.setAttribute('aria-hidden', String(panel.style.display !== 'block'));
    bell.setAttribute('aria-expanded', String(panel.style.display === 'block'));
  });

  document.addEventListener('click', (e) => {
    if (panel.style.display !== 'block') return;
    if (panel.contains(e.target) || bell.contains(e.target)) return;
    panel.style.display = 'none';
    panel.setAttribute('aria-hidden','true');
    bell.setAttribute('aria-expanded','false');
  });

  if (list) {
    list.innerHTML = `<div class="np-empty">Chưa có thông báo.</div>`;
  }
})();
