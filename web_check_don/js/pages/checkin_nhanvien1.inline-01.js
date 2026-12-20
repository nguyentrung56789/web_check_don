
    function getToken() {
      return (
        new URLSearchParams(location.search).get('token') ||
        sessionStorage.getItem('APP_ACCESS') ||
        ''
      );
    }

    function openPage(url) {
      const target = new URL(url, location.href);
      const token = getToken();

      if (token) {
        target.searchParams.set('token', token);
      }

      location.assign(target.toString());
    }

    document
      .querySelectorAll('[data-url]')
      .forEach((button) => {
        button.addEventListener('click', () => {
          const url = button.dataset.url;

          if (!url) {
            alert('Chưa đặt đường dẫn cho chức năng này.');
            return;
          }

          openPage(url);
        });
      });

    document
      .getElementById('btnBack')
      .addEventListener('click', () => {
        if (document.referrer && history.length > 1) {
          history.back();
          return;
        }

        openPage('./main.html');
      });
  