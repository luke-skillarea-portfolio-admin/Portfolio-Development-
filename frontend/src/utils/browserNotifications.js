/**
 * Thin wrapper around the browser Notification API with a localStorage-backed
 * user preference. Callers use `maybeShowBrowserNotification()` — it silently
 * no-ops when notifications are unsupported, blocked, or disabled by the user,
 * so hot code paths (message polling) don't need to check every time.
 */

const PREF_KEY = 'browserNotificationsEnabled';

export function isBrowserNotificationSupported() {
    return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationsEnabled() {
    // Default: enabled. Users flip this off via Settings.
    if (typeof window === 'undefined') return false;
    const stored = localStorage.getItem(PREF_KEY);
    return stored === null ? true : stored === 'true';
}

export function setBrowserNotificationsEnabled(enabled) {
    if (typeof window === 'undefined') return;
    localStorage.setItem(PREF_KEY, enabled ? 'true' : 'false');
}

/**
 * Request permission from the browser. Returns a Promise that resolves to
 * one of: 'granted', 'denied', 'default', 'unsupported'.
 */
export async function requestBrowserNotificationPermission() {
    if (!isBrowserNotificationSupported()) return 'unsupported';
    if (Notification.permission === 'granted' || Notification.permission === 'denied') {
        return Notification.permission;
    }
    try {
        return await Notification.requestPermission();
    } catch {
        return 'default';
    }
}

/**
 * Play a short beep using the Web Audio API — no audio file needed and it
 * survives if the OS notification sound is muted. Silently no-ops if the
 * browser blocks autoplay before user interaction has happened.
 *
 * Exported so callers (e.g. the in-app toast) can play it independent of the
 * browser-notification popup, which is gated on tab visibility.
 */
export function playNotificationBeep() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880; // A5 — a clean, un-harsh beep
        // Envelope: quick attack, ~180ms body, quick release. Prevents click artifacts.
        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.18, now + 0.02);
        gain.gain.setValueAtTime(0.18, now + 0.14);
        gain.gain.linearRampToValueAtTime(0, now + 0.22);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
        // Free the context after the beep so we don't accumulate them
        osc.onended = () => { try { ctx.close(); } catch { /* noop */ } };
    } catch {
        // Browser blocked autoplay or Web Audio unsupported — silent no-op.
    }
}

/**
 * Show a notification IF: browser supports it, user granted permission, the
 * pref is enabled, and the app tab isn't currently focused (no point notifying
 * about the tab you're already looking at).
 */
export function maybeShowBrowserNotification({ title, body, icon, onClick } = {}) {
    if (!isBrowserNotificationSupported()) return;
    if (Notification.permission !== 'granted') return;
    if (!getBrowserNotificationsEnabled()) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') return;

    try {
        const n = new Notification(title || 'New notification', {
            body: body || '',
            icon: icon || undefined,
        });
        if (onClick) {
            n.onclick = () => {
                try { window.focus(); } catch { /* noop */ }
                onClick();
                n.close();
            };
        }
    } catch {
        // Safari/older browsers occasionally throw on construction — ignore.
    }
    // Always play the beep too (respects the same guards above).
    playNotificationBeep();
}
