// ============================================================================
// IBMS - Module Commandes & Conversion en Vente
// ============================================================================
import {
  listOrders,
  getOrderWithItems,
  createOrder,
  updateOrderStatus,
  convertOrderToSale,
} from '../services/orderService.js';
import { listProducts } from '../services/productService.js';
import { listCustomers } from '../services/customerService.js';
import { hasPermission } from '../core/permissions.js';
import { appState } from '../core/state.js';
import { formatNativeMoney, formatNumber, formatDateTime, convertCurrency } from '../utils/formatters.js';
import { escapeHtml, openModal, closeModal, showToast, renderEmptyState, confirmAction } from '../utils/ui.js';
import { handleError } from '../utils/errorHandler.js';

function getOrderStatusBadge(status) {
  const map = {
    pending: '<span class="badge badge-soft-warning">En attente</span>',
    confirmed: '<span class="badge badge-soft-info">Confirmée</span>',
    delivered: '<span class="badge badge-soft-navy">Livrée</span>',
    converted: '<span class="badge badge-soft-success">Facturée (Vente)</span>',
    cancelled: '<span class="badge badge-soft-danger">Annulée</span>',
  };
  return map[status] || `<span class="badge bg-secondary">${escapeHtml(status)}</span>`;
}

async function openNewOrderModal(onSaved) {
  let products = [];
  let customers = [];
  try {
    [products, customers] = await Promise.all([
      listProducts(),
      listCustomers({ onlyActive: true }),
    ]);
  } catch (err) {
    handleError(err, 'Commandes');
    return;
  }

  const activeProducts = products.filter((p) => p.is_active !== false);
  const defaultCur = appState.company?.base_currency || 'USD';
  const defaultRate = Number(appState.company?.usd_to_cdf_rate) || 2800;
  let orderCart = [];

  openModal({
    title: 'Nouvelle commande client',
    size: 'lg',
    bodyHtml: `
      <div class="row g-3 mb-3">
        <div class="col-md-6">
          <label class="form-label fw-semibold small">Client</label>
          <select class="form-select form-select-sm" id="ordCustomer">
            <option value="">Client non spécifié</option>
            ${customers.map((c) => `<option value="${c.id}">${escapeHtml(c.full_name)}</option>`).join('')}
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label fw-semibold small">Devise</label>
          <select class="form-select form-select-sm" id="ordCurrency">
            <option value="USD" ${defaultCur === 'USD' ? 'selected' : ''}>USD</option>
            <option value="CDF" ${defaultCur === 'CDF' ? 'selected' : ''}>CDF</option>
          </select>
        </div>
        <div class="col-md-3">
          <label class="form-label fw-semibold small">Remise</label>
          <input type="number" step="0.01" min="0" value="0" class="form-control form-control-sm" id="ordDiscount" />
        </div>
      </div>

      <div class="row g-2 mb-3">
        <div class="col-md-7">
          <select class="form-select form-select-sm" id="ordProductSelect">
            <option value="">-- Sélectionner un produit --</option>
            ${activeProducts
              .map(
                (p) =>
                  `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.sku)}) — ${formatNativeMoney(p.selling_price, p.currency)}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="col-md-3">
          <input type="number" step="0.001" min="0.001" value="1" class="form-control form-control-sm" id="ordQtyInput" />
        </div>
        <div class="col-md-2">
          <button type="button" class="btn btn-primary btn-sm w-100" id="btnAddOrderLine">Ajouter</button>
        </div>
      </div>

      <div class="table-responsive border rounded mb-3">
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Produit</th>
              <th>Qté</th>
              <th>Prix unit.</th>
              <th>Total</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="ordCartBody">
            <tr><td colspan="5" class="text-center text-muted small py-3">Aucun article ajouté.</td></tr>
          </tbody>
        </table>
      </div>

      <div class="d-flex justify-content-between align-items-center">
        <input type="text" class="form-control form-control-sm w-50" id="ordNotes" placeholder="Notes de livraison / remarques..." />
        <div class="fw-bold fs-6 text-primary">Total commande : <span id="ordTotalLabel">0.00</span></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
      <button type="button" class="btn btn-navy" id="btnSaveOrderModal">Enregistrer la commande</button>
    `,
  });

  function renderOrderCart() {
    const cur = document.getElementById('ordCurrency').value;
    const tbody = document.getElementById('ordCartBody');
    const discount = Math.max(0, Number(document.getElementById('ordDiscount').value) || 0);
    const subtotal = orderCart.reduce((acc, it) => acc + it.quantity * it.unit_price, 0);
    const total = Math.max(0, subtotal - discount);

    document.getElementById('ordTotalLabel').textContent = formatNativeMoney(total, cur);

    if (orderCart.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted small py-3">Aucun article ajouté.</td></tr>';
      return;
    }

    tbody.innerHTML = orderCart
      .map(
        (it, i) => `
        <tr>
          <td class="fw-semibold">${escapeHtml(it.name)}</td>
          <td>${formatNumber(it.quantity)}</td>
          <td>${formatNativeMoney(it.unit_price, cur)}</td>
          <td class="fw-bold">${formatNativeMoney(it.quantity * it.unit_price, cur)}</td>
          <td class="text-end">
            <button type="button" class="btn btn-sm btn-outline-danger btn-rm-ord" data-i="${i}"><i class="bi bi-x"></i></button>
          </td>
        </tr>
      `
      )
      .join('');

    tbody.querySelectorAll('.btn-rm-ord').forEach((b) => {
      b.addEventListener('click', () => {
        orderCart.splice(Number(b.dataset.i), 1);
        renderOrderCart();
      });
    });
  }

  document.getElementById('btnAddOrderLine').addEventListener('click', () => {
    const pid = document.getElementById('ordProductSelect').value;
    const qty = Number(document.getElementById('ordQtyInput').value) || 0;
    const cur = document.getElementById('ordCurrency').value;
    if (!pid || qty <= 0) return;

    const prod = activeProducts.find((p) => p.id === pid);
    if (!prod) return;

    const price = Number(convertCurrency(prod.selling_price, prod.currency, cur, defaultRate).toFixed(2));
    const existing = orderCart.find((c) => c.product_id === pid);
    if (existing) {
      existing.quantity += qty;
    } else {
      orderCart.push({ product_id: pid, name: prod.name, quantity: qty, unit_price: price });
    }
    renderOrderCart();
  });

  document.getElementById('ordDiscount').addEventListener('input', renderOrderCart);
  document.getElementById('ordCurrency').addEventListener('change', renderOrderCart);

  document.getElementById('btnSaveOrderModal').addEventListener('click', async () => {
    if (orderCart.length === 0) {
      showToast('Ajoutez au moins un produit à la commande.', 'warning');
      return;
    }

    try {
      await createOrder({
        customerId: document.getElementById('ordCustomer').value || null,
        currency: document.getElementById('ordCurrency').value,
        exchangeRate: defaultRate,
        discountAmount: Number(document.getElementById('ordDiscount').value) || 0,
        notes: document.getElementById('ordNotes').value,
        items: orderCart,
      });
      showToast('Commande enregistrée.', 'success');
      closeModal();
      if (typeof onSaved === 'function') await onSaved();
    } catch (err) {
      handleError(err, 'Création commande');
    }
  });
}

async function openOrderDetailModal(orderId, onUpdated) {
  const canManage = hasPermission('orders.manage');
  const canCreateSale = hasPermission('sales.create');

  openModal({
    title: 'Détail de la commande',
    size: 'lg',
    bodyHtml: `<div class="text-center py-4"><div class="spinner-border text-primary"></div></div>`,
    footerHtml: `<button type="button" class="btn btn-light border" data-bs-dismiss="modal">Fermer</button>`,
  });

  try {
    const { order, items } = await getOrderWithItems(orderId);
    document.getElementById('globalModalTitle').textContent = `Commande ${order.order_number}`;

    document.getElementById('globalModalBody').innerHTML = `
      <div class="d-flex justify-content-between mb-3 small">
        <div>
          <div><strong>Client :</strong> ${escapeHtml(order.customers?.full_name || 'Non spécifié')}</div>
          <div><strong>Date :</strong> ${formatDateTime(order.created_at)}</div>
        </div>
        <div class="text-end">
          <div>${getOrderStatusBadge(order.status)}</div>
          <div class="fw-bold fs-6 mt-1">${formatNativeMoney(order.total_amount, order.currency)}</div>
        </div>
      </div>

      <div class="table-responsive border rounded">
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Article</th>
              <th>Qté commandée</th>
              <th>Stock dispo</th>
              <th>Prix unit.</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (it) => `
              <tr>
                <td class="fw-semibold">${escapeHtml(it.products?.name || 'Produit')}</td>
                <td>${formatNumber(it.quantity)} ${escapeHtml(it.products?.unit || '')}</td>
                <td>
                  <span class="badge ${Number(it.products?.stock_quantity) >= Number(it.quantity) ? 'badge-soft-success' : 'badge-soft-danger'}">
                    ${formatNumber(it.products?.stock_quantity || 0)}
                  </span>
                </td>
                <td>${formatNativeMoney(it.unit_price, order.currency)}</td>
                <td class="fw-bold">${formatNativeMoney(it.line_total, order.currency)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    const canConvert = canCreateSale && ['pending', 'confirmed', 'delivered'].includes(order.status);
    const canCancel = canManage && ['pending', 'confirmed'].includes(order.status);

    document.getElementById('globalModalFooter').innerHTML = `
      ${
        canCancel
          ? `<button type="button" class="btn btn-outline-danger btn-sm me-auto" id="btnCancelOrder">Annuler la commande</button>`
          : ''
      }
      ${
        canConvert
          ? `<button type="button" class="btn btn-success btn-sm" id="btnConvertOrderToSale">
               <i class="bi bi-check2-all me-1"></i> Convertir en Vente (Déduire stock)
             </button>`
          : ''
      }
      <button type="button" class="btn btn-navy" data-bs-dismiss="modal">Fermer</button>
    `;

    document.getElementById('btnCancelOrder')?.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Annuler cette commande ?',
        message: `Voulez-vous annuler la commande ${order.order_number} ?`,
        confirmLabel: 'Annuler la commande',
      });
      if (!ok) return;
      try {
        await updateOrderStatus(order.id, 'cancelled');
        showToast('Commande annulée.', 'info');
        closeModal();
        if (typeof onUpdated === 'function') await onUpdated();
      } catch (err) {
        handleError(err, 'Commandes');
      }
    });

    document.getElementById('btnConvertOrderToSale')?.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: 'Convertir en vente définitive ?',
        message: `Cette action générera une facture, déduira automatiquement les quantités du stock et clôturera la commande ${order.order_number}.`,
        confirmLabel: 'Convertir et facturer',
        confirmVariant: 'success',
      });
      if (!ok) return;

      try {
        const res = await convertOrderToSale(order.id, { paidAmount: order.total_amount, paymentMethod: 'cash' });
        showToast(`Commande convertie en facture ${res.invoice_number} !`, 'success');
        closeModal();
        if (typeof onUpdated === 'function') await onUpdated();
      } catch (err) {
        handleError(err, 'Conversion commande');
      }
    });
  } catch (err) {
    handleError(err, 'Détail commande');
  }
}

export async function render(container) {
  const canManage = hasPermission('orders.manage');

  container.innerHTML = `
    <div class="ibms-card">
      <div class="ibms-card-header">
        <div class="d-flex flex-wrap gap-2">
          <div class="input-group" style="max-width: 270px;">
            <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
            <input type="search" class="form-control form-control-sm" id="ordSearchInput" placeholder="N° commande ou client..." />
          </div>
          <select class="form-select form-select-sm" id="ordStatusFilter" style="width: 175px;">
            <option value="all">Tous les statuts</option>
            <option value="pending">En attente</option>
            <option value="confirmed">Confirmées</option>
            <option value="converted">Facturées</option>
            <option value="cancelled">Annulées</option>
          </select>
        </div>

        ${
          canManage
            ? `<button type="button" class="btn btn-navy btn-sm" id="btnNewOrder">
                 <i class="bi bi-bag-plus me-1"></i> Nouvelle commande
               </button>`
            : ''
        }
      </div>
      <div class="table-responsive" id="ordersTableContainer"></div>
    </div>
  `;

  async function refreshOrders() {
    try {
      const search = document.getElementById('ordSearchInput').value;
      const status = document.getElementById('ordStatusFilter').value;
      const orders = await listOrders({ search, status });

      const box = document.getElementById('ordersTableContainer');
      if (orders.length === 0) {
        box.innerHTML = renderEmptyState(
          'bi-bag',
          'Aucune commande enregistrée',
          'Créez une commande client puis convertissez-la en vente dès validation.'
        );
        return;
      }

      box.innerHTML = `
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>N° Commande</th>
              <th>Client</th>
              <th>Date</th>
              <th>Montant Total</th>
              <th>Statut</th>
              <th class="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${orders
              .map(
                (o) => `
              <tr>
                <td class="fw-bold text-dark">${escapeHtml(o.order_number)}</td>
                <td>${escapeHtml(o.customers?.full_name || 'Client non spécifié')}</td>
                <td class="small text-muted">${formatDateTime(o.created_at)}</td>
                <td class="fw-bold">${formatNativeMoney(o.total_amount, o.currency)}</td>
                <td>${getOrderStatusBadge(o.status)}</td>
                <td class="text-end">
                  <button type="button" class="btn btn-sm btn-outline-dark btn-view-order" data-id="${o.id}">
                    <i class="bi bi-eye"></i>
                  </button>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;

      box.querySelectorAll('.btn-view-order').forEach((btn) => {
        btn.addEventListener('click', () => openOrderDetailModal(btn.dataset.id, refreshOrders));
      });
    } catch (err) {
      handleError(err, 'Commandes');
    }
  }

  document.getElementById('ordSearchInput').addEventListener('input', refreshOrders);
  document.getElementById('ordStatusFilter').addEventListener('change', refreshOrders);
  document.getElementById('btnNewOrder')?.addEventListener('click', () => openNewOrderModal(refreshOrders));

  await refreshOrders();
}