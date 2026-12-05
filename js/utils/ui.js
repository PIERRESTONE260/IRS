// ============================================================================
// IBMS - Utilitaires UI (Protection XSS, Toasts, Modales, Loaders, États vides)
// ============================================================================

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'info', title = null) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const palette = {
    success: { bg: 'bg-success text-white', icon: 'bi-check-circle-fill', label: title || 'Succès' },
    danger: { bg: 'bg-danger text-white', icon: 'bi-exclamation-octagon-fill', label: title || 'Erreur' },
    warning: { bg: 'bg-warning text-dark', icon: 'bi-exclamation-triangle-fill', label: title || 'Attention' },
    info: { bg: 'bg-dark text-white', icon: 'bi-info-circle-fill', label: title || 'Information' },
  };

  const cfg = palette[type] || palette.info;
  const toastEl = document.createElement('div');
  toastEl.className = `toast border-0 shadow ${cfg.bg}`;
  toastEl.setAttribute('role', 'alert');
  toastEl.setAttribute('aria-live', 'assertive');
  toastEl.setAttribute('aria-atomic', 'true');

  toastEl.innerHTML = `
    <div class="d-flex align-items-center p-2 px-3">
      <i class="bi ${cfg.icon} me-2 fs-5"></i>
      <div class="toast-body p-1 flex-grow-1">
        <div class="fw-bold small">${escapeHtml(cfg.label)}</div>
        <div class="small">${escapeHtml(message)}</div>
      </div>
      <button type="button" class="btn-close ${type === 'warning' ? '' : 'btn-close-white'} ms-2" data-bs-dismiss="toast"></button>
    </div>
  `;

  container.appendChild(toastEl);
  const toast = new bootstrap.Toast(toastEl, { delay: 4500 });
  toast.show();
  toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
}

/**
 * Ouvre une modale Bootstrap dynamique et retourne l'instance + élément DOM
 */
export function openModal({ title, bodyHtml, footerHtml = '', size = '' }) {
  const modalEl = document.getElementById('globalModal');
  const dialogEl = modalEl.querySelector('.modal-dialog');
  dialogEl.className = `modal-dialog modal-dialog-centered ${size ? 'modal-' + size : ''}`;

  document.getElementById('globalModalTitle').textContent = title;
  document.getElementById('globalModalBody').innerHTML = bodyHtml;
  document.getElementById('globalModalFooter').innerHTML = footerHtml;

  const instance = bootstrap.Modal.getOrCreateInstance(modalEl);
  instance.show();
  return { instance, modalEl };
}

export function closeModal() {
  const modalEl = document.getElementById('globalModal');
  const instance = bootstrap.Modal.getInstance(modalEl);
  if (instance) instance.hide();
}

/**
 * Modale de confirmation asynchrone (remplace window.confirm)
 */
export function confirmAction({
  title = 'Confirmation requise',
  message = 'Voulez-vous vraiment effectuer cette opération ?',
  confirmLabel = 'Confirmer',
  confirmVariant = 'danger',
}) {
  return new Promise((resolve) => {
    let settled = false;
    const { instance, modalEl } = openModal({
      title,
      bodyHtml: `<p class="mb-0 text-secondary">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
        <button type="button" class="btn btn-${confirmVariant}" id="btnModalConfirmAction">${escapeHtml(confirmLabel)}</button>
      `,
    });

    const confirmBtn = document.getElementById('btnModalConfirmAction');
    confirmBtn.onclick = () => {
      settled = true;
      instance.hide();
      resolve(true);
    };

    modalEl.addEventListener(
      'hidden.bs.modal',
      () => {
        if (!settled) resolve(false);
      },
      { once: true }
    );
  });
}

export function renderLoader(message = 'Chargement des données en cours...') {
  return `
    <div class="ibms-card p-5 text-center">
      <div class="spinner-border text-primary mb-3" role="status"></div>
      <div class="text-muted small fw-medium">${escapeHtml(message)}</div>
    </div>
  `;
}

export function renderEmptyState(icon, title, description, actionHtml = '') {
  return `
    <div class="ibms-empty-state">
      <i class="bi ${escapeHtml(icon)}"></i>
      <h6 class="fw-bold text-dark mb-1">${escapeHtml(title)}</h6>
      <p class="small text-muted mb-3">${escapeHtml(description)}</p>
      ${actionHtml}
    </div>
  `;
}