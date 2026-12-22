/* Optional storage is off until consent. Keep this before other page scripts. */
(function () {
  'use strict';
  if (window.LeaseWildConsent) return;
  const KEY = 'lw-cookie-consent';
  const VERSION = 1;
  const MAX_AGE = 180 * 24 * 60 * 60 * 1000;
  let record = null;
  let panel, settings, toggle, message, reopen, previousFocus;

  function parse(value) {
    try {
      const data = JSON.parse(value);
      const age = Date.now() - data.updatedAt;
      return data.version === VERSION && typeof data.preferences === 'boolean' &&
        Number.isFinite(data.updatedAt) && age >= 0 && age < MAX_AGE ? data : null;
    } catch (_) { return null; }
  }
  try { record = parse(localStorage.getItem(KEY)); } catch (_) { /* Denied by default. */ }
  function allows(category) {
    return category === 'necessary' || (category === 'preferences' && !!record?.preferences);
  }
  function revokePreferences() {
    try { localStorage.removeItem('lw-theme'); } catch (_) {}
    document.documentElement.setAttribute('data-theme', 'light');
  }
  if (!allows('preferences')) revokePreferences();
  window.LeaseWildConsent = Object.freeze({
    allows,
    open: () => show(true),
    getChoice: () => record ? { ...record } : null
  });

  function show(manage) {
    if (!panel) return;
    previousFocus = document.activeElement;
    panel.hidden = false;
    settings.hidden = !manage;
    toggle.checked = allows('preferences');
    message.textContent = '';
    document.getElementById(manage ? 'lw-consent-preferences' : 'lw-consent-reject').focus();
  }
  function close() {
    panel.hidden = true;
    // Restore sensible focus without jumping to the page-bottom settings link.
    if (previousFocus?.isConnected && !panel.contains(previousFocus)) {
      previousFocus.focus({ preventScroll: true });
    } else {
      const target = document.querySelector('main, #main-content') || document.body;
      const existing = target.getAttribute('tabindex');
      if (existing === null) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      if (existing === null) target.removeAttribute('tabindex');
    }
    previousFocus = null;
  }
  function save(preferences) {
    record = { version: VERSION, necessary: true, preferences, updatedAt: Date.now() };
    let saved = true;
    try { localStorage.setItem(KEY, JSON.stringify(record)); }
    catch (_) { saved = false; }
    if (!preferences) revokePreferences();
    window.dispatchEvent(new CustomEvent('leasewild:consentchange', { detail: { ...record } }));
    if (saved) close();
    else {
      message.textContent = 'Your choice applies on this page, but your browser could not save it. You may be asked again on another page.';
      message.appendChild(Object.assign(document.createElement('button'), { type: 'button', textContent: 'Close' }));
      message.lastChild.addEventListener('click', close);
    }
  }
  function init() {
    const host = document.createElement('div');
    host.id = 'lw-consent';
    host.innerHTML = '<div id="lw-consent-footer"><button type="button" id="lw-consent-reopen" aria-controls="lw-consent-panel">Cookie settings</button></div>' +
      '<section id="lw-consent-panel" role="region" aria-labelledby="lw-consent-title" hidden>' +
      '<h2 id="lw-consent-title">Your privacy choices</h2>' +
      '<p>We use necessary cookies and browser storage for sign-in, booking and security. With your permission, we can also remember appearance preferences. Optional storage is off until you choose.</p>' +
      '<p>No analytics or advertising trackers are enabled in this website build. <a href="/privacy.html#cookies">Read our cookie information</a>.</p>' +
      '<div id="lw-consent-details" hidden><h3>Choose what to allow</h3>' +
      '<p><strong>Necessary — always active.</strong> Account sessions, booking request protection and your privacy choice.</p>' +
      '<label for="lw-consent-preferences"><input type="checkbox" id="lw-consent-preferences"> <span><strong>Appearance preferences</strong><br>Remember your chosen light or dark appearance on pages that offer it.</span></label>' +
      '<p>Analytics and advertising: not enabled. You can revisit Cookie settings at any time.</p>' +
      '<button type="button" id="lw-consent-save">Save preferences</button></div>' +
      '<div class="lw-consent-actions"><button type="button" id="lw-consent-reject">Reject optional</button><button type="button" id="lw-consent-accept">Accept all</button><button type="button" id="lw-consent-manage">Manage preferences</button></div>' +
      '<p id="lw-consent-message" role="status"></p></section>';
    document.body.appendChild(host);
    panel = document.getElementById('lw-consent-panel');
    settings = document.getElementById('lw-consent-details');
    toggle = document.getElementById('lw-consent-preferences');
    message = document.getElementById('lw-consent-message');
    reopen = document.getElementById('lw-consent-reopen');
    reopen.addEventListener('click', () => show(true));
    document.getElementById('lw-consent-manage').addEventListener('click', () => show(true));
    document.getElementById('lw-consent-reject').addEventListener('click', () => save(false));
    document.getElementById('lw-consent-accept').addEventListener('click', () => save(true));
    document.getElementById('lw-consent-save').addEventListener('click', () => save(toggle.checked));
    panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { close(); event.preventDefault(); }
    });
    // Initial notice does not steal focus or prevent browsing; silence is not consent.
    if (!record) panel.hidden = false;
  }
  window.addEventListener('storage', event => {
    if (event.key !== KEY && event.key !== null) return;
    record = parse(event.newValue);
    if (!allows('preferences')) revokePreferences();
    if (panel) { panel.hidden = !!record; toggle.checked = allows('preferences'); }
    window.dispatchEvent(new CustomEvent('leasewild:consentchange', { detail: record ? { ...record } : null }));
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
}());
