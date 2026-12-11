/* Set the theme before first paint. No medical data is stored here. */
(function applyInitialTheme() {
  'use strict';
  var theme = null;
  try {
    var saved = window.localStorage.getItem('hemolens-theme');
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch (error) {
    theme = null;
  }
  if (!theme) {
    try {
      theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch (error) {
      theme = 'light';
    }
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
