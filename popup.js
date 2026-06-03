let countdownInterval = null;

function updatePopup() {
  chrome.storage.local.get(['was_scheduled', 'was_time', 'was_message', 'was_total_sent'], (data) => {
    const dot = document.getElementById('statusDot');
    const text = document.getElementById('statusText');
    const timeEl = document.getElementById('statusTime');
    const countdownEl = document.getElementById('countdown');
    const totalSentEl = document.getElementById('totalSent');

    totalSentEl.textContent = data.was_total_sent || 0;

    if (data.was_scheduled && data.was_time) {
      const target = new Date(data.was_time);
      const now = new Date();

      if (target > now) {
        dot.classList.add('active');
        text.textContent = '🟡 Jadwal aktif';
        timeEl.textContent = target.toLocaleString('id-ID', {
          weekday: 'short', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short'
        });

        // Start countdown
        clearInterval(countdownInterval);
        countdownInterval = setInterval(() => {
          const diff = target - new Date();
          if (diff <= 0) {
            clearInterval(countdownInterval);
            countdownEl.textContent = '✅ Terkirim';
            updatePopup();
            return;
          }
          const h = Math.floor(diff / 3600000);
          const m = Math.floor((diff % 3600000) / 60000);
          const s = Math.floor((diff % 60000) / 1000);
          countdownEl.textContent = h > 0 ? `${h}j${m}m${s}d` : `${m}m ${s}d`;
        }, 1000);
        return;
      }
    }

    // No active schedule
    clearInterval(countdownInterval);
    dot.classList.remove('active');
    text.textContent = 'Tidak ada jadwal aktif';
    timeEl.textContent = '';
    countdownEl.textContent = '—';
  });
}

document.getElementById('btnOpen').addEventListener('click', () => {
  chrome.tabs.query({ url: 'https://web.whatsapp.com/*' }, (tabs) => {
    if (tabs.length > 0) {
      chrome.tabs.update(tabs[0].id, { active: true });
      chrome.windows.update(tabs[0].windowId, { focused: true });
    } else {
      chrome.tabs.create({ url: 'https://web.whatsapp.com' });
    }
    window.close();
  });
});

updatePopup();
setInterval(updatePopup, 5000);
