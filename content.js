(() => {
  // Prevent double-injection
  if (window.__waSchedulerLoaded) return;
  window.__waSchedulerLoaded = true;

  let scheduleTimeout = null;
  let scheduledMessage = "";
  let scheduledTime = null;
  let isMediaMode = false;

  // ========= Selectors =========
  function getComposer() {
    const candidates = [
      'div[contenteditable="true"][data-tab="10"]',
      'div[contenteditable="true"][data-tab="6"]',
      'div[contenteditable="true"][data-tab]',
      'div[contenteditable="true"][role="textbox"]',
      'div[role="textbox"][contenteditable="true"]',
      'footer div[contenteditable="true"]',
      'div[contenteditable="true"].lexical-rich-text-input'
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (el && el.isConnected) return el;
    }
    return null;
  }

  function getSendButton() {
    const mediaPreview = document.querySelector('[data-testid="media-viewer"], [data-testid="image-thumb"], .media-viewer');
    if (mediaPreview) {
      const mediaSendBtn =
        document.querySelector('span[data-testid="send"][data-icon="send"]')?.closest('button') ||
        document.querySelector('button[aria-label*="Send"], button[aria-label*="Kirim"]');
      if (mediaSendBtn) { isMediaMode = true; return mediaSendBtn; }
    }
    isMediaMode = false;
    const span = document.querySelector('span[data-testid="send"], span[data-icon="send"]');
    if (span?.closest('button')) return span.closest('button');
    return Array.from(document.querySelectorAll('footer button, button'))
      .find(b => /send|kirim/i.test(b.getAttribute('aria-label') || '')) || null;
  }

  function findFooterContainer() {
    const composer = getComposer();
    if (!composer) return null;
    return composer.closest('footer') ||
           composer.closest('[role="main"]')?.querySelector('footer') ||
           composer.parentElement;
  }

  function isInMediaMode() {
    return !!(
      document.querySelector('[data-testid="media-viewer"]') ||
      document.querySelector('[data-testid="image-thumb"]') ||
      document.querySelector('.media-viewer')
    );
  }

  // ========= Toast notification =========
  function showToast(msg, type = 'success', duration = 3500) {
    document.getElementById('was-toast')?.remove();
    const toast = document.createElement('div');
    toast.id = 'was-toast';
    toast.className = `was-toast was-toast--${type}`;
    toast.innerHTML = `<span class="was-toast-icon">${type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️'}</span><span>${msg}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add('was-toast--visible'), 10);
    setTimeout(() => {
      toast.classList.remove('was-toast--visible');
      setTimeout(() => toast.remove(), 400);
    }, duration);
  }

  // ========= Modal for scheduling =========
  function showScheduleModal(callback) {
    document.getElementById('was-modal-overlay')?.remove();

    const now = new Date();
    const defaultTime = now.toTimeString().slice(0, 5);

    const overlay = document.createElement('div');
    overlay.id = 'was-modal-overlay';
    overlay.className = 'was-modal-overlay';
    overlay.innerHTML = `
      <div class="was-modal" role="dialog" aria-modal="true">
        <div class="was-modal-header">
          <div class="was-modal-icon">⏰</div>
          <h2 class="was-modal-title">Jadwalkan Pesan</h2>
          <button class="was-modal-close" id="was-modal-close">✕</button>
        </div>
        <div class="was-modal-body">
          <label class="was-label">Waktu Pengiriman</label>
          <input type="time" id="was-time-input" class="was-time-input" value="${defaultTime}" />
          <p class="was-modal-hint">💡 Jika waktu sudah lewat hari ini, akan dikirim <strong>besok</strong></p>
        </div>
        <div class="was-modal-footer">
          <button class="was-btn was-btn--cancel" id="was-modal-cancel">Batal</button>
          <button class="was-btn was-btn--confirm" id="was-modal-confirm">Jadwalkan ✓</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    setTimeout(() => overlay.classList.add('was-modal-overlay--visible'), 10);

    const close = () => {
      overlay.classList.remove('was-modal-overlay--visible');
      setTimeout(() => overlay.remove(), 300);
    };

    overlay.querySelector('#was-modal-close').onclick = close;
    overlay.querySelector('#was-modal-cancel').onclick = close;
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

    overlay.querySelector('#was-modal-confirm').onclick = () => {
      const val = overlay.querySelector('#was-time-input').value;
      if (!val) { showToast('Pilih waktu terlebih dahulu', 'error'); return; }
      close();
      callback(val);
    };

    // Focus input
    setTimeout(() => overlay.querySelector('#was-time-input').focus(), 100);
  }

  // ========= Send =========
  function sendMessageNow(message) {
    const inputField = getComposer();
    const sendBtn = getSendButton();
    if (!inputField) return false;

    if (message) {
      inputField.focus();
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLDivElement.prototype, 'textContent')?.set;
      if (nativeSetter) nativeSetter.call(inputField, message);
      else inputField.textContent = message;

      inputField.dispatchEvent(new Event('input', { bubbles: true }));
      inputField.dispatchEvent(new Event('change', { bubbles: true }));

      setTimeout(() => {
        if (sendBtn) sendBtn.click();
        else inputField.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Enter', code: 'Enter', which: 13, keyCode: 13, bubbles: true, cancelable: true
        }));
      }, 150);
    } else {
      if (sendBtn) sendBtn.click();
      else return false;
    }
    return true;
  }

  // ========= Countdown badge =========
  let countdownInterval = null;
  function startCountdown(targetDate) {
    clearInterval(countdownInterval);
    const badge = document.getElementById('was-badge');
    if (!badge) return;

    countdownInterval = setInterval(() => {
      const diff = targetDate - new Date();
      if (diff <= 0) { clearInterval(countdownInterval); return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      badge.textContent = h > 0
        ? `${h}j ${m}m ${s}d`
        : `${m}m ${s}d`;
    }, 1000);
  }

  // ========= Schedule logic =========
  function scheduleMessage() {
    const inputField = getComposer();
    if (!inputField) {
      showToast('Kolom pesan tidak ditemukan. Buka chat dulu.', 'error');
      return;
    }
    const inMediaMode = isInMediaMode();
    const raw = inputField.innerText.trim();
    if (!inMediaMode && !raw) {
      showToast('Tulis pesan atau lampirkan media dulu.', 'error');
      return;
    }

    showScheduleModal((timeVal) => {
      const [hh, mm] = timeVal.split(':').map(Number);
      const now = new Date();
      const scheduledDate = new Date();
      scheduledDate.setHours(hh, mm, 0, 0);
      if (scheduledDate <= now) scheduledDate.setDate(scheduledDate.getDate() + 1);

      scheduledMessage = raw;
      scheduledTime = scheduledDate;
      const delay = scheduledDate - now;

      // Save to chrome.storage for persistence
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.set({
          was_scheduled: true,
          was_time: scheduledDate.getTime(),
          was_message: raw
        });
      }

      // UI update
      updateUI('scheduled', scheduledDate);
      startCountdown(scheduledDate);

      clearTimeout(scheduleTimeout);
      scheduleTimeout = setTimeout(() => {
        const ok = sendMessageNow(scheduledMessage);
        resetUI();
        clearInterval(countdownInterval);
        if (typeof chrome !== 'undefined' && chrome.storage) {
          chrome.storage.local.remove(['was_scheduled', 'was_time', 'was_message']);
        }
        if (ok) showToast('Pesan terkirim!', 'success');
        else showToast('Gagal mengirim. Pastikan chat masih terbuka.', 'error');
      }, delay);

      const delayMins = Math.round(delay / 60000);
      showToast(`Dijadwalkan pukul ${timeVal} (${delayMins < 60 ? delayMins + ' menit' : Math.round(delayMins/60) + ' jam'} lagi)`, 'success', 4000);
    });
  }

  function cancelSchedule() {
    clearTimeout(scheduleTimeout);
    clearInterval(countdownInterval);
    scheduleTimeout = null;
    scheduledMessage = '';
    scheduledTime = null;
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.remove(['was_scheduled', 'was_time', 'was_message']);
    }
    resetUI();
    showToast('Jadwal dibatalkan.', 'info');
  }

  // ========= UI state =========
  function updateUI(state, scheduledDate) {
    const btn = document.getElementById('was-btn-schedule');
    const cancelBtn = document.getElementById('was-btn-cancel');
    const badge = document.getElementById('was-badge');
    const indicator = document.getElementById('was-indicator');
    if (!btn) return;

    if (state === 'scheduled') {
      btn.textContent = '⏳ Dijadwalkan';
      btn.classList.add('was-btn-main--active');
      btn.disabled = true;
      cancelBtn.style.display = 'inline-flex';
      badge.style.display = 'inline-flex';
      if (indicator) indicator.classList.add('was-indicator--active');
    }
  }

  function resetUI() {
    scheduledMessage = '';
    scheduledTime = null;
    const btn = document.getElementById('was-btn-schedule');
    const cancelBtn = document.getElementById('was-btn-cancel');
    const badge = document.getElementById('was-badge');
    const indicator = document.getElementById('was-indicator');
    if (btn) { btn.textContent = '⏰ Jadwalkan'; btn.classList.remove('was-btn-main--active'); btn.disabled = false; }
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (badge) { badge.textContent = ''; badge.style.display = 'none'; }
    if (indicator) indicator.classList.remove('was-indicator--active');
  }

  // ========= Inject UI =========
  function addScheduleButton() {
    if (document.getElementById('was-root')) return;
    const container = findFooterContainer();
    if (!container) return;

    const root = document.createElement('div');
    root.id = 'was-root';
    root.innerHTML = `
      <div class="was-indicator" id="was-indicator"></div>
      <button class="was-btn-main" id="was-btn-schedule">⏰ Jadwalkan</button>
      <button class="was-btn-cancel" id="was-btn-cancel" style="display:none">✕</button>
      <span class="was-badge" id="was-badge" style="display:none"></span>
    `;
    container.appendChild(root);

    document.getElementById('was-btn-schedule').onclick = scheduleMessage;
    document.getElementById('was-btn-cancel').onclick = cancelSchedule;
  }

  // ========= Observer =========
  let debounceTimer;
  const observer = new MutationObserver(() => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const composer = getComposer();
      const hasBtn = !!document.getElementById('was-root');
      if (composer && !hasBtn) addScheduleButton();
      if (!composer && hasBtn) {
        document.getElementById('was-root')?.remove();
        clearInterval(countdownInterval);
      }
    }, 300);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  // ========= Init =========
  const checkReady = setInterval(() => {
    if (getComposer()) { clearInterval(checkReady); addScheduleButton(); }
  }, 500);
  setTimeout(() => clearInterval(checkReady), 15000);
  document.addEventListener('click', () => setTimeout(addScheduleButton, 200), { passive: true });

  // Expose for debugging
  window.waScheduler = {
    cancel: cancelSchedule,
    status: () => ({ scheduled: !!scheduleTimeout, time: scheduledTime, message: scheduledMessage })
  };

  console.log('✅ WA Scheduler Extension loaded!');
})();
