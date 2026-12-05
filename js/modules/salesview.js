// ============================================================================
// IBMS - Module Ventes & Facturation (Transactionnel + Annulations/Retours)
// ============================================================================
import {
  listSales,
  getSaleWithItems,
  createAtomicSale,
  cancelOrReturnSale,
} from '../services/saleService.js';
import { listProducts } from '../services/productService.js';
import { listCustomers } from '../services/customerService.js';
import { hasPermission } from '../core/permissions.js';
import { appState } from '../core/state.js';
import { formatNativeMoney, formatNumber, formatDateTime, convertCurrency } from '../utils/formatters.js';
import { isNonEmptyString } from '../utils/validators.js';
import { escapeHtml, openModal, closeModal, showToast, renderEmptyState } from '../utils/ui.js';
import { handleError } from '../utils/errorHandler.js';

function getSaleStatusBadge(status) {
  const map = {
    completed: '<span class="badge badge-soft-success">Validée</span>',
    partially_returned: '<span class="badge badge-soft-warning">Retour partiel</span>',
    returned: '<span class="badge badge-soft-info">Retournée</span>',
    cancelled: '<span class="badge badge-soft-danger">Annulée</span>',
  };
  return map[status] || `<span class="badge bg-secondary">${escapeHtml(status)}</span>`;
}

function getPaymentStatusBadge(status) {
  const map = {
    paid: '<span class="badge badge-soft-success">Payée</span>',
    partial: '<span class="badge badge-soft-warning">Partiel</span>',
    unpaid: '<span class="badge badge-soft-danger">Impayée</span>',
    refunded: '<span class="badge badge-soft-info">Remboursée</span>',
  };
  return map[status] || `<span class="badge bg-light text-dark border">${escapeHtml(status)}</span>`;
}

async function openNewSaleModal(onCreated) {
  let products = [];
  let customers = [];

  try {
    [products, customers] = await Promise.all([
      listProducts(),
      listCustomers({ onlyActive: true }),
    ]);
  } catch (err) {
    handleError(err, 'Préparation vente');
    return;
  }

  const availableProducts = products.filter((p) => p.is_active !== false && Number(p.stock_quantity) > 0);
  const defaultCur = appState.company?.base_currency || 'USD';
  const defaultRate = Number(appState.company?.usd_to_cdf_rate) || 2800;

  let cart = [];

  openModal({
    title: 'Nouvelle vente (Point de Vente Sécurisé)',
    size: 'xl',
    bodyHtml: `
      <div class="row g-3">
        <!-- Colonne gauche : sélection produit & panier -->
        <div class="col-lg-8">
          <div class="row g-2 mb-3">
            <div class="col-md-7">
              <label class="form-label fw-semibold small">Ajouter un produit en stock</label>
              <select class="form-select" id="posProductSelect">
                <option value="">-- Choisir un produit disponible --</option>
                ${availableProducts
                  .map(
                    (p) =>
                      `<option value="${p.id}">
                        ${escapeHtml(p.name)} (${escapeHtml(p.sku)}) — Stock : ${formatNumber(p.stock_quantity)} ${escapeHtml(p.unit)} — ${formatNativeMoney(p.selling_price, p.currency)}
                      </option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label fw-semibold small">Quantité</label>
              <input type="number" step="0.001" min="0.001" value="1" class="form-control" id="posQtyInput" />
            </div>
            <div class="col-md-2 d-flex align-items-end">
              <button type="button" class="btn btn-primary w-100" id="btnAddToCart">
                <i class="bi bi-plus-lg"></i> Ajouter
              </button>
            </div>
          </div>

          <div class="table-responsive border rounded">
            <table class="table ibms-table mb-0">
              <thead>
                <tr>
                  <th>Produit</th>
                  <th style="width: 110px;">Qté</th>
                  <th style="width: 130px;">Prix unit.</th>
                  <th>Total ligne</th>
                  <th class="text-end">Retirer</th>
                </tr>
              </thead>
              <tbody id="posCartBody">
                <tr><td colspan="5" class="text-center text-muted py-4 small">Aucun article ajouté au panier.</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Colonne droite : Client, Devise, Totaux & Règlement -->
        <div class="col-lg-4">
          <div class="bg-light p-3 rounded border">
            <div class="mb-2">
              <label class="form-label fw-semibold small">Client (optionnel)</label>
              <select class="form-select form-select-sm" id="posCustomerSelect">
                <option value="">Client comptoir (Anonyme)</option>
                ${customers
                  .map((c) => `<option value="${c.id}">${escapeHtml(c.full_name)} ${c.phone ? '(' + escapeHtml(c.phone) + ')' : ''}</option>`)
                  .join('')}
              </select>
            </div>

            <div class="row g-2 mb-2">
              <div class="col-6">
                <label class="form-label fw-semibold small">Devise vente</label>
                <select class="form-select form-select-sm" id="posCurrencySelect">
                  <option value="USD" ${defaultCur === 'USD' ? 'selected' : ''}>USD ($)</option>
                  <option value="CDF" ${defaultCur === 'CDF' ? 'selected' : ''}>CDF (FC)</option>
                </select>
              </div>
              <div class="col-6">
                <label class="form-label fw-semibold small">Taux 1 USD</label>
                <input type="number" step="0.01" min="1" class="form-control form-control-sm" id="posExchangeRate" value="${defaultRate}" />
              </div>
            </div>

            <div class="mb-2">
              <label class="form-label fw-semibold small">Remise globale</label>
              <input type="number" step="0.01" min="0" value="0" class="form-control form-control-sm" id="posDiscountInput" />
            </div>

            <hr class="my-2" />

            <div class="d-flex justify-content-between small mb-1">
              <span>Sous-total :</span>
              <strong id="posSubtotalDisplay">0.00</strong>
            </div>
            <div class="d-flex justify-content-between fs-5 fw-bold text-primary mb-2">
              <span>Net à payer :</span>
              <span id="posTotalDisplay">0.00</span>
            </div>

            <div class="mb-2">
              <label class="form-label fw-semibold small">Montant encaissé maintenant</label>
              <div class="input-group input-group-sm">
                <input type="number" step="0.01" min="0" value="0" class="form-control" id="posPaidInput" />
                <button type="button" class="btn btn-outline-secondary" id="btnPayFull">100%</button>
              </div>
            </div>

            <div class="row g-2 mb-2">
              <div class="col-6">
                <label class="form-label fw-semibold small">Mode paiement</label>
                <select class="form-select form-select-sm" id="posPaymentMethod">
                  <option value="cash">Espèces</option>
                  <option value="mobile_money">Mobile Money</option>
                  <option value="bank_transfer">Virement</option>
                  <option value="card">Carte</option>
                </select>
              </div>
              <div class="col-6">
                <label class="form-label fw-semibold small">Réf. transaction</label>
                <input type="text" class="form-control form-control-sm" id="posPaymentRef" placeholder="Optionnel" />
              </div>
            </div>

            <div class="d-flex justify-content-between small pt-2 border-top">
              <span>Reste à payer (Crédit) :</span>
              <strong class="text-danger" id="posBalanceDisplay">0.00</strong>
            </div>
          </div>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
      <button type="button" class="btn btn-navy" id="btnConfirmSale">
        <span class="spinner-border spinner-border-sm d-none me-1" id="saleSubmitSpinner"></span>
        <i class="bi bi-check2-circle me-1"></i> Valider la vente
      </button>
    `,
  });

  function recalculateTotals() {
    const cur = document.getElementById('posCurrencySelect').value;
    const subtotal = cart.reduce((acc, item) => acc + item.quantity * item.unit_price, 0);
    const discount = Math.max(0, Number(document.getElementById('posDiscountInput').value) || 0);
    const total = Math.max(0, subtotal - discount);
    const paid = Math.max(0, Number(document.getElementById('posPaidInput').value) || 0);
    const balance = Math.max(0, total - paid);

    document.getElementById('posSubtotalDisplay').textContent = formatNativeMoney(subtotal, cur);
    document.getElementById('posTotalDisplay').textContent = formatNativeMoney(total, cur);
    document.getElementById('posBalanceDisplay').textContent = formatNativeMoney(balance, cur);
    return { subtotal, discount, total, paid, cur };
  }

  function renderCart() {
    const tbody = document.getElementById('posCartBody');
    const cur = document.getElementById('posCurrencySelect').value;

    if (cart.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4 small">Aucun article ajouté au panier.</td></tr>';
      recalculateTotals();
      return;
    }

    tbody.innerHTML = cart
      .map(
        (item, idx) => `
        <tr>
          <td>
            <div class="fw-semibold text-dark">${escapeHtml(item.name)}</div>
            <div class="text-muted small">Stock dispo : ${formatNumber(item.max_stock)} ${escapeHtml(item.unit)}</div>
          </td>
          <td>
            <input type="number" step="0.001" min="0.001" max="${item.max_stock}" value="${item.quantity}"
              class="form-control form-control-sm cart-qty-input" data-idx="${idx}" />
          </td>
          <td>
            <input type="number" step="0.01" min="0" value="${item.unit_price}"
              class="form-control form-control-sm cart-price-input" data-idx="${idx}" />
          </td>
          <td class="fw-bold">${formatNativeMoney(item.quantity * item.unit_price, cur)}</td>
          <td class="text-end">
            <button type="button" class="btn btn-sm btn-outline-danger btn-remove-cart" data-idx="${idx}">
              <i class="bi bi-trash"></i>
            </button>
          </td>
        </tr>
      `
      )
      .join('');

    tbody.querySelectorAll('.cart-qty-input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const idx = Number(inp.dataset.idx);
        let val = Number(inp.value);
        if (val <= 0) val = 1;
        if (val > cart[idx].max_stock) {
          showToast(`Stock maximum disponible : ${cart[idx].max_stock}`, 'warning');
          val = cart[idx].max_stock;
        }
        cart[idx].quantity = val;
        renderCart();
      });
    });

    tbody.querySelectorAll('.cart-price-input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const idx = Number(inp.dataset.idx);
        cart[idx].unit_price = Math.max(0, Number(inp.value) || 0);
        renderCart();
      });
    });

    tbody.querySelectorAll('.btn-remove-cart').forEach((btn) => {
      btn.addEventListener('click', () => {
        cart.splice(Number(btn.dataset.idx), 1);
        renderCart();
      });
    });

    recalculateTotals();
  }

  document.getElementById('btnAddToCart').addEventListener('click', () => {
    const prodId = document.getElementById('posProductSelect').value;
    const qty = Number(document.getElementById('posQtyInput').value) || 0;
    const targetCur = document.getElementById('posCurrencySelect').value;
    const rate = Number(document.getElementById('posExchangeRate').value) || defaultRate;

    if (!prodId) {
      showToast('Sélectionnez un produit.', 'warning');
      return;
    }
    if (qty <= 0) {
      showToast('La quantité doit être supérieure à 0.', 'warning');
      return;
    }

    const prod = availableProducts.find((p) => p.id === prodId);
    if (!prod) return;

    const existingIdx = cart.findIndex((c) => c.product_id === prod.id);
    const currentQtyInCart = existingIdx >= 0 ? cart[existingIdx].quantity : 0;

    if (currentQtyInCart + qty > Number(prod.stock_quantity)) {
      showToast(`Stock insuffisant pour ${prod.name} (Disponible : ${prod.stock_quantity}).`, 'warning');
      return;
    }

    const convertedPrice = Number(
      convertCurrency(prod.selling_price, prod.currency, targetCur, rate).toFixed(2)
    );

    if (existingIdx >= 0) {
      cart[existingIdx].quantity += qty;
    } else {
      cart.push({
        product_id: prod.id,
        name: prod.name,
        unit: prod.unit,
        max_stock: Number(prod.stock_quantity),
        quantity: qty,
        unit_price: convertedPrice,
      });
    }

    document.getElementById('posQtyInput').value = '1';
    renderCart();
  });

  document.getElementById('posCurrencySelect').addEventListener('change', () => {
    renderCart();
  });
  document.getElementById('posDiscountInput').addEventListener('input', recalculateTotals);
  document.getElementById('posPaidInput').addEventListener('input', recalculateTotals);

  document.getElementById('btnPayFull').addEventListener('click', () => {
    const { total } = recalculateTotals();
    document.getElementById('posPaidInput').value = total.toFixed(2);
    recalculateTotals();
  });

  document.getElementById('btnConfirmSale').addEventListener('click', async () => {
    if (cart.length === 0) {
      showToast('Ajoutez au moins un article avant de valider la vente.', 'warning');
      return;
    }

    const { subtotal, discount, total, paid, cur } = recalculateTotals();
    if (discount > subtotal) {
      showToast('La remise ne peut pas dépasser le sous-total.', 'warning');
      return;
    }
    if (paid > total) {
      showToast('Le montant encaissé ne peut pas dépasser le net à payer.', 'warning');
      return;
    }

    const btn = document.getElementById('btnConfirmSale');
    const spinner = document.getElementById('saleSubmitSpinner');
    btn.disabled = true;
    spinner.classList.remove('d-none');

    try {
      const result = await createAtomicSale({
        customerId: document.getElementById('posCustomerSelect').value || null,
        items: cart.map((c) => ({
          product_id: c.product_id,
          quantity: c.quantity,
          unit_price: c.unit_price,
        })),
        discountAmount: discount,
        currency: cur,
        exchangeRate: Number(document.getElementById('posExchangeRate').value) || defaultRate,
        paidAmount: paid,
        paymentMethod: document.getElementById('posPaymentMethod').value,
        paymentReference: document.getElementById('posPaymentRef').value,
      });

      showToast(`Vente ${result.invoice_number} enregistrée avec succès !`, 'success');
      closeModal();
      if (typeof onCreated === 'function') await onCreated();
    } catch (err) {
      handleError(err, 'Validation de vente');
    } finally {
      btn.disabled = false;
      spinner.classList.add('d-none');
    }
  });
}

async function openSaleDetailModal(saleId, onUpdated) {
  const canCancel = hasPermission('sales.cancel');

  openModal({
    title: 'Détail de la facture',
    size: 'lg',
    bodyHtml: `<div class="text-center py-4"><div class="spinner-border text-primary"></div></div>`,
    footerHtml: `<button type="button" class="btn btn-light border" data-bs-dismiss="modal">Fermer</button>`,
  });

  try {
    const { sale, items } = await getSaleWithItems(saleId);
    document.getElementById('globalModalTitle').textContent = `Facture ${sale.invoice_number}`;

    const isCancellable =
      canCancel && !sale.is_locked && sale.status !== 'cancelled' && sale.status !== 'returned';

    document.getElementById('globalModalBody').innerHTML = `
      <div class="row g-3 mb-3 small">
        <div class="col-md-6">
          <div><strong>Client :</strong> ${escapeHtml(sale.customers?.full_name || 'Client comptoir')}</div>
          <div><strong>Date :</strong> ${formatDateTime(sale.created_at)}</div>
          <div><strong>Vendeur :</strong> ${escapeHtml(sale.profiles?.full_name || '—')}</div>
        </div>
        <div class="col-md-6 text-md-end">
          <div><strong>Statut vente :</strong> ${getSaleStatusBadge(sale.status)}</div>
          <div class="mt-1"><strong>Paiement :</strong> ${getPaymentStatusBadge(sale.payment_status)}</div>
          ${sale.is_locked ? '<div class="text-muted mt-1"><i class="bi bi-lock-fill"></i> Écriture clôturée</div>' : ''}
        </div>
      </div>

      <div class="table-responsive border rounded mb-3">
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Article</th>
              <th>Qté</th>
              <th>Prix unit.</th>
              <th>Total ligne</th>
              <th>Marge ligne</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (it) => `
              <tr>
                <td>
                  <div class="fw-semibold">${escapeHtml(it.products?.name || 'Produit')}</div>
                  <div class="text-muted small">${escapeHtml(it.products?.sku || '')}</div>
                </td>
                <td>${formatNumber(it.quantity)} ${escapeHtml(it.products?.unit || '')}</td>
                <td>${formatNativeMoney(it.unit_price, sale.currency)}</td>
                <td class="fw-bold">${formatNativeMoney(it.line_total, sale.currency)}</td>
                <td class="text-success small">${formatNativeMoney(it.line_profit, sale.currency)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="row justify-content-end">
        <div class="col-md-6">
          <div class="bg-light p-3 rounded border small">
            <div class="d-flex justify-content-between mb-1">
              <span>Sous-total :</span>
              <strong>${formatNativeMoney(sale.subtotal, sale.currency)}</strong>
            </div>
            <div class="d-flex justify-content-between mb-1">
              <span>Remise :</span>
              <span>- ${formatNativeMoney(sale.discount_amount, sale.currency)}</span>
            </div>
            <div class="d-flex justify-content-between fs-6 fw-bold border-top pt-1 mb-1">
              <span>Total Net :</span>
              <span>${formatNativeMoney(sale.total_amount, sale.currency)}</span>
            </div>
            <div class="d-flex justify-content-between text-success mb-1">
              <span>Montant encaissé :</span>
              <strong>${formatNativeMoney(sale.paid_amount, sale.currency)}</strong>
            </div>
            <div class="d-flex justify-content-between text-danger mb-1">
              <span>Solde dû :</span>
              <strong>${formatNativeMoney(sale.balance_due, sale.currency)}</strong>
            </div>
            <div class="d-flex justify-content-between text-primary border-top pt-1">
              <span>Marge brute réalisée :</span>
              <strong>${formatNativeMoney(sale.gross_profit, sale.currency)}</strong>
            </div>
          </div>
        </div>
      </div>

      ${
        sale.cancellation_reason
          ? `<div class="alert alert-warning small mt-3 mb-0">
               <strong>Motif annulation / retour :</strong> ${escapeHtml(sale.cancellation_reason)}
             </div>`
          : ''
      }
    `;

    document.getElementById('globalModalFooter').innerHTML = `
      ${
        isCancellable
          ? `<button type="button" class="btn btn-outline-warning btn-sm me-auto" id="btnReturnSaleAction">
               <i class="bi bi-arrow-return-left me-1"></i> Retour client
             </button>
             <button type="button" class="btn btn-outline-danger btn-sm" id="btnCancelSaleAction">
               <i class="bi bi-x-circle me-1"></i> Annuler la vente
             </button>`
          : ''
      }
      <button type="button" class="btn btn-navy" data-bs-dismiss="modal">Fermer</button>
    `;

    const triggerReverse = async (actionType) => {
      const label = actionType === 'cancel' ? 'd\'annulation' : 'de retour client';
      const reason = window.prompt(`Veuillez saisir le motif obligatoire ${label} (min. 3 caractères) :`);
      if (!reason || !isNonEmptyString(reason, 3)) {
        showToast('Opération interrompue : motif invalide.', 'warning');
        return;
      }

      try {
        await cancelOrReturnSale({ saleId: sale.id, action: actionType, reason });
        showToast('Opération effectuée : stock restauré et écritures mises à jour.', 'success');
        closeModal();
        if (typeof onUpdated === 'function') await onUpdated();
      } catch (err) {
        handleError(err, 'Annulation / Retour');
      }
    };

    document.getElementById('btnReturnSaleAction')?.addEventListener('click', () => triggerReverse('return_full'));
    document.getElementById('btnCancelSaleAction')?.addEventListener('click', () => triggerReverse('cancel'));
  } catch (err) {
    handleError(err, 'Détail facture');
  }
}

export async function render(container) {
  const canCreate = hasPermission('sales.create');

  container.innerHTML = `
    <div class="ibms-card">
      <div class="ibms-card-header">
        <div class="d-flex flex-wrap gap-2 align-items-center">
          <div class="input-group" style="max-width: 280px;">
            <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
            <input type="search" class="form-control form-control-sm" id="salesSearchInput" placeholder="N° facture ou client..." />
          </div>
          <select class="form-select form-select-sm" id="salesStatusFilter" style="width: 170px;">
            <option value="all">Tous les statuts</option>
            <option value="completed">Validées</option>
            <option value="returned">Retournées</option>
            <option value="cancelled">Annulées</option>
          </select>
        </div>

        ${
          canCreate
            ? `<button type="button" class="btn btn-navy btn-sm" id="btnOpenNewSale">
                 <i class="bi bi-cart-plus me-1"></i> Nouvelle vente
               </button>`
            : ''
        }
      </div>
      <div class="table-responsive" id="salesTableContainer"></div>
    </div>
  `;

  async function refreshSales() {
    try {
      const search = document.getElementById('salesSearchInput').value;
      const status = document.getElementById('salesStatusFilter').value;
      const sales = await listSales({ search, status });

      const box = document.getElementById('salesTableContainer');
      if (sales.length === 0) {
        box.innerHTML = renderEmptyState(
          'bi-receipt',
          'Aucune vente trouvée',
          'Cliquez sur « Nouvelle vente » pour enregistrer votre première facture.'
        );
        return;
      }

      box.innerHTML = `
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Facture</th>
              <th>Client</th>
              <th>Date</th>
              <th>Total Net</th>
              <th>Encaissé</th>
              <th>Marge Brute</th>
              <th>Paiement</th>
              <th>Statut</th>
              <th class="text-end">Détails</th>
            </tr>
          </thead>
          <tbody>
            ${sales
              .map(
                (s) => `
              <tr>
                <td class="fw-bold text-primary">${escapeHtml(s.invoice_number)}</td>
                <td>${escapeHtml(s.customers?.full_name || 'Client comptoir')}</td>
                <td class="small text-muted">${formatDateTime(s.created_at)}</td>
                <td class="fw-bold">${formatNativeMoney(s.total_amount, s.currency)}</td>
                <td class="text-success small fw-semibold">${formatNativeMoney(s.paid_amount, s.currency)}</td>
                <td class="small fw-semibold">${formatNativeMoney(s.gross_profit, s.currency)}</td>
                <td>${getPaymentStatusBadge(s.payment_status)}</td>
                <td>${getSaleStatusBadge(s.status)}</td>
                <td class="text-end">
                  <button type="button" class="btn btn-sm btn-outline-dark btn-view-sale" data-id="${s.id}">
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

      box.querySelectorAll('.btn-view-sale').forEach((btn) => {
        btn.addEventListener('click', () => openSaleDetailModal(btn.dataset.id, refreshSales));
      });
    } catch (err) {
      handleError(err, 'Ventes');
    }
  }

  document.getElementById('salesSearchInput').addEventListener('input', refreshSales);
  document.getElementById('salesStatusFilter').addEventListener('change', refreshSales);
  document.getElementById('btnOpenNewSale')?.addEventListener('click', () => openNewSaleModal(refreshSales));

  await refreshSales();
}