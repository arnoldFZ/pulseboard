const toastEl = document.getElementById('toast');
const gridEl = document.getElementById('sandboxGrid');

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  setTimeout(() => { toastEl.hidden = true; }, 4500);
}

async function api(path, method = 'GET', body = null) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : null,
  });
  return res.json();
}

function renderStatus(data) {
  document.getElementById('activeSandbox').textContent = data.active_sandbox || '-';
  document.getElementById('runningPids').textContent = data.running_pids.length
    ? `${data.running_pids.length} activo(s)`
    : 'Ninguno';
  document.getElementById('currentAuthDir').textContent = data.current_auth_dir || '-';

  gridEl.innerHTML = '';
  Object.entries(data.sandboxes).forEach(([key, sb]) => {
    const isActive = key === data.active_sandbox;
    const card = document.createElement('article');
    card.className = `sb-card ${isActive ? 'active' : ''}`;

    const authBadge = sb.auth_exists
      ? `<span class="pill pill-ok">OAuth (${sb.auth_files} archivos)</span>`
      : `<span class="pill pill-warn">Sin sesión OAuth</span>`;

    card.innerHTML = `
      <div class="sb-head">
        <strong>${sb.name || key}</strong>
        ${isActive ? '<span class="pill pill-ok">Activo</span>' : authBadge}
      </div>
      <p class="sb-meta">${sb.description || ''}</p>
      <p class="sb-meta"><strong>org_prefix:</strong> ${sb.org_prefix || sb.org_id || '-'}</p>
      <p class="sb-meta"><strong>auth_dir:</strong> <code>${sb.auth_dir || 'N/A'}</code></p>
      <div class="sb-actions">
        <button class="btn btn-primary" data-switch="${key}" ${!sb.mcp_url || isActive ? 'disabled' : ''}>
          ${isActive ? 'Conectado' : 'Cambiar a este'}
        </button>
        <button class="btn btn-danger" data-clear="${key}" ${!sb.auth_dir ? 'disabled' : ''}>
          Limpiar OAuth
        </button>
      </div>
    `;

    card.querySelector('[data-switch]')?.addEventListener('click', async () => {
      const resp = await api('/api/switch', 'POST', { sandbox: key });
      if (resp.ok) {
        renderStatus(resp.status);
        showToast(`Cambiado a ${key}. ${resp.restart?.message || ''}`);
      } else {
        showToast(resp.error || 'Error al cambiar sandbox');
      }
    });

    card.querySelector('[data-clear]')?.addEventListener('click', async () => {
      const resp = await api('/api/clear-auth', 'POST', { sandbox: key });
      if (resp.ok) {
        renderStatus(resp.status);
        showToast(resp.message);
      } else {
        showToast(resp.error || 'Error al limpiar OAuth');
      }
    });

    gridEl.appendChild(card);
  });
}

async function refresh() {
  const data = await api('/api/status');
  renderStatus(data);
}

document.getElementById('refreshBtn').addEventListener('click', refresh);
document.getElementById('restartBtn').addEventListener('click', async () => {
  const resp = await api('/api/restart', 'POST', {});
  renderStatus(resp.status);
  showToast(resp.message);
});

refresh();
