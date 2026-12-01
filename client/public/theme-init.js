// Sets the colour theme before the app renders, so dark mode does not flash white.
// Same rule as src/features/theme/theme.js. A separate file because the CSP allows
// only same-origin scripts (no inline scripts).
(function () {
  var choice = null;
  try {
    choice = window.localStorage.getItem('theme');
  } catch {
    // Storage blocked: fall back to the device setting.
  }
  var dark =
    choice === 'dark' ||
    (choice !== 'light' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
