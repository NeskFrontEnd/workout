/* Спільний PWA-модуль: Service Worker, оновлення, офлайн-індикатор, Wake Lock, звук/вібрація */
(function () {
  const PWA = {
    wakeLock: null,
    audioCtx: null,

    async requestWakeLock() {
      if (!('wakeLock' in navigator)) return false;
      try {
        if (this.wakeLock) return true;
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => {
          this.wakeLock = null;
        });
        return true;
      } catch {
        return false;
      }
    },

    async releaseWakeLock() {
      if (this.wakeLock) {
        try { await this.wakeLock.release(); } catch {}
        this.wakeLock = null;
      }
    },

    haptic(pattern) {
      if (navigator.vibrate) {
        try { navigator.vibrate(pattern || 20); } catch {}
      }
    },

    beep(freq = 880, durationMs = 180, count = 1) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!this.audioCtx) this.audioCtx = new AudioCtx();
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();

        for (let i = 0; i < count; i++) {
          const osc = this.audioCtx.createOscillator();
          const gain = this.audioCtx.createGain();
          const start = this.audioCtx.currentTime + i * ((durationMs + 90) / 1000);
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, start + durationMs / 1000);
          osc.connect(gain);
          gain.connect(this.audioCtx.destination);
          osc.start(start);
          osc.stop(start + durationMs / 1000 + 0.02);
        }
      } catch {}
    },

    showToast(message, actionLabel, onAction) {
      let toast = document.getElementById('pwa-toast');
      if (toast) toast.remove();
      toast = document.createElement('div');
      toast.id = 'pwa-toast';
      toast.className = 'pwa-toast';
      toast.innerHTML = `
        <span class="text-xs text-paper">${message}</span>
        ${actionLabel ? `<button type="button" id="pwa-toast-btn" class="mono text-[11px] uppercase tracking-wider bg-acid text-ink font-bold px-3 py-1.5 rounded-full cursor-pointer shrink-0">${actionLabel}</button>` : ''}
      `;
      document.body.appendChild(toast);
      if (actionLabel && onAction) {
        document.getElementById('pwa-toast-btn').addEventListener('click', () => {
          onAction();
          toast.remove();
        });
      } else {
        setTimeout(() => toast.remove(), 3500);
      }
    },

    async forceRefresh() {
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) await reg.update();
        }
      } catch {}
      window.location.reload();
    }
  };

  window.PT_PWA = PWA;

  // Реєстрація Service Worker (лише по HTTP/HTTPS)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        // Якщо вже є очікуючий SW
        if (reg.waiting) {
          PWA.showToast('Доступне оновлення застосунку', 'Оновити', () => {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          });
        }
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              PWA.showToast('Оновлено дані та інтерфейс', 'Перезавантажити', () => {
                nw.postMessage({ type: 'SKIP_WAITING' });
              });
            }
          });
        });
      }).catch(() => {});

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    });
  }

  // Підказка офлайн-стану
  window.addEventListener('offline', () => {
    PWA.showToast('Офлайн-режим: дані збережено локально');
  });
  window.addEventListener('online', () => {
    PWA.showToast('Зв’язок відновлено');
  });

  // Кнопка ручного оновлення в хедері (якщо є)
  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('pwa-refresh-btn');
    if (btn) {
      btn.addEventListener('click', () => {
        btn.classList.add('opacity-50');
        PWA.forceRefresh();
      });
    }
  });
})();
