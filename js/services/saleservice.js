// ============================================================================
// IBMS - Module Stocks & Mouvements (Entrées, Sorties, Ajustements, Historique)
// ============================================================================
import { listProducts } from '../services/productService.js';
import {
  listStockMovements,
  executeStockInOrOut,
  executeStockAdjustment,
} from '../services/stockService.js';
import { hasPermission } from '../core/permissions.js';
import { formatNumber, formatDateTime } from '../utils/formatters.js';
import { isPositiveNumber, isNonNegativeNumber, isNonEmptyString } from '../utils/validators.js';
import { escapeHtml, openModal, closeModal, showToast, renderEmptyState } from '../utils/ui.js';
import { handleError } from '../utils/errorHandler.js';

function getMovementBadge(type) {
  const map = {
    initial: '<span class="badge badge-soft-navy">Stock initial</span>',
    in: '<span class="badge badge-soft-success">Entrée</span>',
    out: '<span class="badge badge-soft-warning">Sortie</span>',
    adjustment: '<span class="badge badge-soft-info">Ajustement</span>',
    sale: '<span class="badge badge-soft-danger">Vente</span>',
    return: '<span class="badge badge-soft-success">Retour client</span>',
    cancellation: '<span class="badge badge-soft-success">Annulation vente</span>',
  };
  return map[type] || `<span class="badge bg-secondary">${escapeHtml(type)}</span>`;
}

function openStockMovementModal(products, mode, onCompleted) {
  const titles = {
    in: 'Enregistrer une entrée de stock (Approvisionnement)',
    out: 'Enregistrer une sortie de stock (Perte / Usage interne)',
    adjustment: 'Ajustement d\'inventaire (Correction de stock)',
  };

  openModal({
    title: titles[mode] || 'Mouvement de stock',
    bodyHtml: `
      <form id="stockMovementForm">
        <div class="mb-3">
          <label class="form-label fw-semibold small">Produit concerné *</label>
          <select class="form-select" id="stkProductId" required>
            <option value="">-- Sélectionner un produit --</option>
            ${products
              .map(
                (p) =>
                  `<option value="${p.id}" data-stock="${p.stock_quantity}" data-unit="${escapeHtml(p.unit)}">
                    ${escapeHtml(p.name)} (${escapeHtml(p.sku)}) — Stock actuel : ${formatNumber(p.stock_quantity)} ${escapeHtml(p.unit)}
                  </option>`
              )
              .join('')}
          </select>
        </div>

        <div class="mb-3">
          <label class="form-label fw-semibold small">
            ${mode === 'adjustment' ? 'Nouvelle quantité physique constatée *' : 'Quantité *'}
          </label>
          <input type="number" step="0.001" min="${mode === 'adjustment' ? '0' : '0.001'}" class="form-control" id="stkQuantity" required />
        </div>

        <div class="mb-1">
          <label class="form-label fw-semibold small">
            Motif / Justification ${mode === 'adjustment' ? '*' : ''}
          </label>
          <input type="text" class="form-control" id="stkReason" placeholder="Ex: Réception fournisseur #45, Inventaire physique..." ${mode === 'adjustment' ? 'required' : ''} />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
      <button type="button" class="btn btn-navy" id="btnSubmitStockModal">Valider l'opération</button>
    `,
  });

  document.getElementById('btnSubmitStockModal').addEventListener('click', async () => {
    const productId = document.getElementById('stkProductId').value;
    const qty = document.getElementById('stkQuantity').value;
    const reason = document.getElementById('stkReason').value;

    if (!productId) {
      showToast('Sélectionnez un produit.', 'warning');
      return;
    }

    try {
      if (mode === 'adjustment') {
        if (!isNonNegativeNumber(qty)) {
          showToast('La quantité physique doit être positive ou nulle.', 'warning');
          return;
        }
        if (!isNonEmptyString(reason, 3)) {
          showToast('Un motif d\'au moins 3 caractères est obligatoire pour un ajustement.', 'warning');
          return;
        }
        await executeStockAdjustment({ productId, newQuantity: Number(qty), reason });
        showToast('Ajustement de stock enregistré.', 'success');
      } else {
        if (!isPositiveNumber(qty)) {
          showToast('La quantité doit être strictement positive.', 'warning');
          return;
        }
        await executeStockInOrOut({
          productId,
          movementType: mode,
          quantity: Number(qty),
          reason,
        });
        showToast(mode === 'in' ? 'Entrée de stock validée.' : 'Sortie de stock validée.', 'success');
      }

      closeModal();
      if (typeof onCompleted === 'function') await onCompleted();
    } catch (err) {
      handleError(err, 'Mouvement de stock');
    }
  });
}

export async function render(container) {
  const canManage = hasPermission('stocks.manage');
  let products = [];

  container.innerHTML = `
    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4">
      <div class="d-flex flex-wrap gap-2">
        <select class="form-select form-select-sm" id="movProductFilter" style="width: 230px;">
          <option value="all">Tous les produits</option>
        </select>
        <select class="form-select form-select-sm" id="movTypeFilter" style="width: 185px;">
          <option value="all">Tous les mouvements</option>
          <option value="initial">Stock initial</option>
          <option value="in">Entrées</option>
          <option value="out">Sorties</option>
          <option value="adjustment">Ajustements</option>
          <option value="sale">Ventes</option>
          <option value="return">Retours</option>
          <option value="cancellation">Annulations</option>
        </select>
      </div>

      ${
        canManage
          ? `<div class="d-flex flex-wrap gap-2">
               <button type="button" class="btn btn-success btn-sm" id="btnStockIn">
                 <i class="bi bi-arrow-down-circle me-1"></i> Entrée stock
               </button>
               <button type="button" class="btn btn-warning btn-sm" id="btnStockOut">
                 <i class="bi bi-arrow-up-circle me-1"></i> Sortie stock
               </button>
               <button type="button" class="btn btn-navy btn-sm" id="btnStockAdjust">
                 <i class="bi bi-sliders me-1"></i> Ajustement
               </button>
             </div>`
          : ''
      }
    </div>

    <div class="ibms-card">
      <div class="ibms-card-header">
        <h2 class="h6 fw-bold mb-0"><i class="bi bi-journal-text me-2 text-primary"></i>Historique des mouvements de stock</h2>
      </div>
      <div class="table-responsive" id="stockMovementsTableContainer"></div>
    </div>
  `;

  async function reloadProductsList() {
    products = await listProducts();
    const sel = document.getElementById('movProductFilter');
    const prev = sel.value;
    sel.innerHTML =
      '<option value="all">Tous les produits</option>' +
      products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.sku)})</option>`).join('');
    if ([...sel.options].some((o) => o.value === prev)) {
      sel.value = prev;
    }
  }

  async function refreshMovements() {
    try {
      const productId = document.getElementById('movProductFilter').value;
      const movementType = document.getElementById('movTypeFilter').value;
      const movements = await listStockMovements({ productId, movementType });

      const box = document.getElementById('stockMovementsTableContainer');
      if (movements.length === 0) {
        box.innerHTML = renderEmptyState(
          'bi-layers',
          'Aucun mouvement enregistré',
          'Les entrées, sorties, ventes et ajustements apparaîtront ici avec traçabilité complète.'
        );
        return;
      }

      box.innerHTML = `
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Date & Heure</th>
              <th>Produit</th>
              <th>Type</th>
              <th>Variation</th>
              <th>Avant &rarr; Après</th>
              <th>Motif / Réf.</th>
              <th>Opérateur</th>
            </tr>
          </thead>
          <tbody>
            ${movements
              .map((m) => {
                const delta = Number(m.quantity_delta);
                const unit = m.products?.unit || '';
                return `
                  <tr>
                    <td class="small text-muted">${formatDateTime(m.created_at)}</td>
                    <td>
                      <div class="fw-bold text-dark">${escapeHtml(m.products?.name || 'Produit')}</div>
                      <div class="text-muted small">${escapeHtml(m.products?.sku || '')}</div>
                    </td>
                    <td>${getMovementBadge(m.movement_type)}</td>
                    <td class="fw-bold ${delta >= 0 ? 'text-success' : 'text-danger'}">
                      ${delta > 0 ? '+' : ''}${formatNumber(delta)} ${escapeHtml(unit)}
                    </td>
                    <td class="small">
                      ${formatNumber(m.stock_before)} &rarr; <strong>${formatNumber(m.stock_after)}</strong> ${escapeHtml(unit)}
                    </td>
                    <td class="small text-muted">${escapeHtml(m.reason || '—')}</td>
                    <td class="small">${escapeHtml(m.profiles?.full_name || 'Système')}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;
    } catch (err) {
      handleError(err, 'Mouvements de stock');
    }
  }

  document.getElementById('movProductFilter').addEventListener('change', refreshMovements);
  document.getElementById('movTypeFilter').addEventListener('change', refreshMovements);

  const reloadAll = async () => {
    await reloadProductsList();
    await refreshMovements();
  };

  document.getElementById('btnStockIn')?.addEventListener('click', () => {
    openStockMovementModal(products, 'in', reloadAll);
  });
  document.getElementById('btnStockOut')?.addEventListener('click', () => {
    openStockMovementModal(products, 'out', reloadAll);
  });
  document.getElementById('btnStockAdjust')?.addEventListener('click', () => {
    openStockMovementModal(products, 'adjustment', reloadAll);
  });

  await reloadAll();
}