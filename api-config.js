// Shared API origin configuration for the public website and role dashboards.
// Set window.JAXE_API_URL before this file when frontend and API use separate hosts.
(() => {
  if (window.JAXE_API_URL) return;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  const codespacesHost = host.replace(/-\\d+\\.app\\.github\\.dev$/, '-5000.app.github.dev');
  if (isLocal) {
    window.JAXE_API_URL = 'http://127.0.0.1:5000';
  } else if (codespacesHost !== host) {
    window.JAXE_API_URL = 'https://' + codespacesHost;
  } else {
    // Same-origin deployments serve the API and frontend under one origin.
    window.JAXE_API_URL = '';
  }
})();
