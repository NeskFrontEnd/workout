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

    isSoundEnabled() {
      try {
        const v = localStorage.getItem('pt_sound_enabled');
        return v === null ? true : v === '1';
      } catch {
        return true;
      }
    },

    setSoundEnabled(enabled) {
      try {
        localStorage.setItem('pt_sound_enabled', enabled ? '1' : '0');
      } catch {}
    },

    _getAudioCtx() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.audioCtx) this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        try { this.audioCtx.resume(); } catch {}
      }
      return this.audioCtx;
    },

    _playTone(freq, startOffsetSec, durationSec, peakGain = 0.2, freqEnd = null, type = 'sine') {
      const ctx = this._getAudioCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + startOffsetSec;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (freqEnd !== null) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, start + durationSec);
      }
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
    },

    beep(freq = 880, durationMs = 180, count = 1, force = false) {
      if (!force && !this.isSoundEnabled()) return;
      try {
        for (let i = 0; i < count; i++) {
          this._playTone(freq, i * ((durationMs + 90) / 1000), durationMs / 1000, 0.18);
        }
      } catch {}
    },

    playStart(force = false) {
      if (!force && !this.isSoundEnabled()) return;
      try {
        // Короткий висхідний тон у момент старту секундоміра
        this._playTone(587.33, 0, 0.16, 0.22, 880, 'triangle');
      } catch {}
    },

    playStop(force = false) {
      if (!force && !this.isSoundEnabled()) return;
      try {
        // Один нижчий тон після зарахування підходу
        this._playTone(440, 0, 0.18, 0.2, 349.23, 'sine');
      } catch {}
    },

    playRestEnd(force = false) {
      if (!force && !this.isSoundEnabled()) return;
      try {
        // Два виразні тони наприкінці перерви
        this._playTone(880, 0, 0.16, 0.22, null, 'triangle');
        this._playTone(1046.5, 0.22, 0.2, 0.24, null, 'triangle');
      } catch {}
    },

    playFinish(force = false) {
      if (!force && !this.isSoundEnabled()) return;
      try {
        // Коротка мелодія замість звичайного сигналу зупинки
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, idx) => {
          this._playTone(f, idx * 0.11, idx === notes.length - 1 ? 0.28 : 0.12, 0.2, null, 'triangle');
        });
      } catch {}
    },

    playTick(force = false) {
      if (!force && !this.isSoundEnabled()) return;
      try {
        this._playTone(660, 0, 0.07, 0.14, null, 'sine');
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
