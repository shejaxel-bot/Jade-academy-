// API origin configuration shared by the public site and role dashboards.
// In production, set window.JAXE_API_URL before this file if the API is hosted separately.
// Same-origin is the safe production default; localhost:5000 is only a development fallback.
(() => {
  if (window.JAXE_API_URL) return;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.app.github.dev');
  window.JAXE_API_URL = isLocal ? 'http://127.0.0.1:5000' : '';
})();