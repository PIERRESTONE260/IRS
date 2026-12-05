// ============================================================================
// IBMS - Module Clients
// ============================================================================
import {
  listCustomers,
  createCustomer,
  updateCustomer,
  fetchCustomerPurchaseHistory,
} from '../services/customerService.js';
import { hasPermission } from '../core/permissions.js';
import { formatMoney, formatDate } from '../utils/formatters.js';
import { isNonEmptyString, isNonNegativeNumber } from '../utils/validators.js';
import { escapeHtml, openModal, closeModal, showToast, renderEmptyState } from '../utils/ui.js';
import { handleError } from '../utils/errorHandler.js';

function openCustomerModal(existing = null, onSaved = null) {
  const isEdit = Boolean(existing);

  openModal({
    title: isEdit ? `Modifier le client : ${existing.full_name}` : 'Nouveau client',
    size: 'lg',
    bodyHtml: `
      <form id="customerForm" novalidate>
        <div class="row g-3">
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Code client</label>
            <input type="text" class="form-control" id="custCode" value="${escapeHtml(existing?.customer_code || '')}" placeholder="Auto si vide" />
          </div>
          <div class="col-md-8">
            <label class="form-label fw-semibold small">Nom complet / Raison sociale *</label>
            <input type="text" class="form-control" id="custFullName" value="${escapeHtml(existing?.full_name || '')}" required />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">Téléphone</label>
            <input type="tel" class="form-control" id="custPhone" value="${escapeHtml(existing?.phone || '')}" />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">E-mail</label>
            <input type="email" class="form-control" id="custEmail" value="${escapeHtml(existing?.email || '')}" />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">Entreprise / Organisation</label>
            <input type="text" class="form-control" id="custCompanyName" value="${escapeHtml(existing?.company_name || '')}" />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">Adresse / Ville</label>
            <input type="text" class="form-control" id="custAddress" value="${escapeHtml(existing?.address || '')}" />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">Limite de crédit (Devise de base)</label>
            <input type="number" step="0.01" min="0" class="form-control" id="custCreditLimit" value="${escapeHtml(existing?.credit_limit ?? 0)}" />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">Statut</label>
            <select class="form-select" id="custActive">
              <option value="true" ${existing?.is_active !== false ? 'selected' : ''}>Actif</option>
              <option value="false" ${existing?.is_active === false ? 'selected' : ''}>Inactif</option>
            </select>
          </div>
          <div class="col-12">
            <label class="form-label fw-semibold small">Notes</label>
            <textarea class="form-control" id="custNotes" rows="2">${escapeHtml(existing?.notes || '')}</textarea>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
      <button type="button" class="btn btn-navy" id="btnSaveCustomerModal">
        ${isEdit ? 'Enregistrer' : 'Créer le client'}
      </button>
    `,
  });

  document.getElementById('btnSaveCustomerModal').addEventListener('click', async () => {
    const fullName = document.getElementById('custFullName').value;
    const creditLimit = document.getElementById('custCreditLimit').value;

    if (!isNonEmptyString(fullName, 2)) {
      showToast('Le nom du client est obligatoire.', 'warning');
      return;
    }
    if (!isNonNegativeNumber(creditLimit)) {
      showToast('La limite de crédit doit être positive ou nulle.', 'warning');
      return;
    }

    const payload = {
      customer_code: document.getElementById('custCode').value,
      full_name: fullName,
      phone: document.getElementById('custPhone').value,
      email: document.getElementById('custEmail').value,
      company_name: document.getElementById('custCompanyName').value,
      address: document.getElementById('custAddress').value,
      credit_limit: Number(creditLimit),
      is_active: document.getElementById('custActive').value === 'true',
      notes: document.getElementById('custNotes').value,
    };

    try {
      if (isEdit) {
        await updateCustomer(existing.id, payload);
        showToast('Client mis à jour.', 'success');
      } else {
        await createCustomer(payload);
        showToast('Client ajouté avec succès.', 'success');
      }
      closeModal();
      if (typeof onSaved === 'function') await onSaved();
    } catch (err) {
      handleError(err, 'Clients');
    }
  });
}

async function openCustomerHistoryModal(customer) {
  openModal({
    title: `Historique d'achats — ${customer.full_name}`,
    size: 'lg',
    bodyHtml: `<div class="text-center py-4"><div class="spinner-border text-primary"></div></div>`,
    footerHtml: `<button type="button" class="btn btn-navy" data-bs-dismiss="modal">Fermer</button>`,
  });

  try {
    const sales = await fetchCustomerPurchaseHistory(customer.id);
    const bodyEl = document.getElementById('globalModalBody');

    if (sales.length === 0) {
      bodyEl.innerHTML = renderEmptyState(
        'bi-receipt',
        'Aucune facture enregistrée',
        'Ce client n\'a pas encore effectué d\'achat.'
      );
      return;
    }

    bodyEl.innerHTML = `
      <div class="table-responsive">
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Facture</th>
              <th>Date</th>
              <th>Total</th>
              <th>Payé</th>
              <th>Reste dû</th>
              <th>Statut</th>
            </tr>
          </thead>
          <tbody>
            ${sales
              .map(
                (s) => `
              <tr>
                <td class="fw-semibold">${escapeHtml(s.invoice_number)}</td>
                <td class="small text-muted">${formatDate(s.created_at)}</td>
                <td class="fw-bold">${formatMoney(s.total_amount, s.currency, null, s.exchange_rate)}</td>
                <td class="text-success">${formatMoney(s.paid_amount, s.currency, null, s.exchange_rate)}</td>
                <td class="${Number(s.balance_due) > 0 ? 'text-danger fw-bold' : 'text-muted'}">
                  ${formatMoney(s.balance_due, s.currency, null, s.exchange_rate)}
                </td>
                <td><span class="badge badge-soft-navy">${escapeHtml(s.status)}</span></td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    handleError(err, 'Historique client');
  }
}

export async function render(container) {
  const canManage = hasPermission('customers.manage');

  container.innerHTML = `
    <div class="ibms-card">
      <div class="ibms-card-header">
        <div class="input-group" style="max-width: 320px;">
          <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
          <input type="search" class="form-control form-control-sm" id="custSearchInput" placeholder="Rechercher nom, téléphone, société..." />
        </div>
        ${
          canManage
            ? `<button type="button" class="btn btn-navy btn-sm" id="btnAddCustomer">
                 <i class="bi bi-person-plus me-1"></i> Nouveau client
               </button>`
            : ''
        }
      </div>
      <div class="table-responsive" id="customersTableContainer"></div>
    </div>
  `;

  let customersList = [];

  async function refreshCustomers() {
    try {
      const search = document.getElementById('custSearchInput').value;
      customersList = await listCustomers({ search });

      const box = document.getElementById('customersTableContainer');
      if (customersList.length === 0) {
        box.innerHTML = renderEmptyState(
          'bi-people',
          'Aucun client enregistré',
          'Ajoutez votre premier client ou modifiez votre recherche.'
        );
        return;
      }

      box.innerHTML = `
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Code</th>
              <th>Client</th>
              <th>Contact</th>
              <th>Solde dû</th>
              <th>Limite crédit</th>
              <th>Statut</th>
              <th class="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${customersList
              .map(
                (c) => `
              <tr>
                <td class="small fw-semibold text-muted">${escapeHtml(c.customer_code || '—')}</td>
                <td>
                  <div class="fw-bold text-dark">${escapeHtml(c.full_name)}</div>
                  <div class="text-muted small">${escapeHtml(c.company_name || c.address || '')}</div>
                </td>
                <td class="small">
                  <div>${escapeHtml(c.phone || '—')}</div>
                  <div class="text-muted">${escapeHtml(c.email || '')}</div>
                </td>
                <td class="${Number(c.balance_due) > 0 ? 'text-danger fw-bold' : 'text-success fw-semibold'}">
                  ${formatMoney(c.balance_due)}
                </td>
                <td class="small">${formatMoney(c.credit_limit)}</td>
                <td>
                  ${
                    c.is_active !== false
                      ? '<span class="badge badge-soft-success">Actif</span>'
                      : '<span class="badge badge-soft-danger">Inactif</span>'
                  }
                </td>
                <td class="text-end">
                  <button type="button" class="btn btn-sm btn-outline-secondary btn-history-cust me-1" data-id="${c.id}" title="Historique d'achats">
                    <i class="bi bi-clock-history"></i>
                  </button>
                  ${
                    canManage
                      ? `<button type="button" class="btn btn-sm btn-outline-primary btn-edit-cust" data-id="${c.id}" title="Modifier">
                           <i class="bi bi-pencil"></i>
                         </button>`
                      : ''
                  }
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;

      box.querySelectorAll('.btn-history-cust').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = customersList.find((item) => item.id === btn.dataset.id);
          if (found) openCustomerHistoryModal(found);
        });
      });

      box.querySelectorAll('.btn-edit-cust').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = customersList.find((item) => item.id === btn.dataset.id);
          if (found) openCustomerModal(found, refreshCustomers);
        });
      });
    } catch (err) {
      handleError(err, 'Clients');
    }
  }

  document.getElementById('custSearchInput').addEventListener('input', refreshCustomers);
  document.getElementById('btnAddCustomer')?.addEventListener('click', () => {
    openCustomerModal(null, refreshCustomers);
  });

  await refreshCustomers();
}