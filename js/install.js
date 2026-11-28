// ── Add to Home Screen ────────────────────────────────────────────────────────
// The 📲 button in the header installs Zi Muo as a home screen app.
//
// Chrome, Edge and Samsung Internet fire beforeinstallprompt once the page
// qualifies (manifest, icons, service worker). Holding on to that event lets
// the button open the browser's own install dialog. iOS has no such event, so
// there the button opens a sheet with the Share > Add to Home Screen steps.
// Other phone browsers (Firefox) get the same sheet with menu steps.
//
// The button stays hidden when the app is already running from the home
// screen, and on a desktop browser that has not offered an install.

(function () {
  const btn = document.getElementById('install-btn');
  const sheet = document.getElementById('install-sheet');
  let installEvent = null;

  const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;  // iOS home screen

  // iPadOS asks for desktop pages and reports itself as a Mac, so a "Mac"
  // with a touch screen is an iPad.
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isPhoneOrTablet = window.matchMedia('(pointer: coarse)').matches;

  function updateButton() {
    btn.hidden = isStandalone() || !(installEvent || isIOS || isPhoneOrTablet);
  }

  function openSheet() {
    document.getElementById('install-steps-ios').hidden = !isIOS;
    document.getElementById('install-steps-other').hidden = isIOS;
    sheet.style.display = '';
  }

  function closeSheet() {
    sheet.style.display = 'none';
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();  // the button offers the install, not Chrome's own banner
    installEvent = e;
    updateButton();
  });

  window.addEventListener('appinstalled', () => {
    installEvent = null;
    btn.hidden = true;
    closeSheet();
  });

  btn.addEventListener('click', async () => {
    if (!installEvent) { openSheet(); return; }
    // An install event can show its dialog only once. If it is dismissed, the
    // button falls back to the menu steps until the browser offers another.
    const e = installEvent;
    installEvent = null;
    try {
      await e.prompt();
      await e.userChoice;
    } catch (err) {
      openSheet();
    }
    updateButton();
  });

  document.getElementById('install-close-btn').addEventListener('click', closeSheet);
  sheet.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeSheet();
  });

  updateButton();
})();
