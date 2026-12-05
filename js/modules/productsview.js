// ============================================================================
// IBMS - Module Produits & Catégories
// ============================================================================
import {
  listCategories,
  createCategory,
  listProducts,
  createProduct,
  updateProduct,
} from '../services/productService.js';
import { hasPermission } from '../core/permissions.js';
import { appState } from '../core/state.js';
import { formatNativeMoney, formatNumber } from '../utils/formatters.js';
import { isNonEmptyString, isNonNegativeNumber } from '../utils/validators.js';
import { escapeHtml, openModal, closeModal, showToast, renderEmptyState } from '../utils/ui.js';
import { handleError } from '../utils/errorHandler.js';

function openCategoryModal(onSaved) {
  openModal({
    title: 'Nouvelle catégorie de produits',
    bodyHtml: `
      <form id="categoryForm">
        <div class="mb-3">
          <label class="form-label fw-semibold small">Nom de la catégorie *</label>
          <input type="text" class="form-control" id="catName" placeholder="Ex: Électronique, Alimentation, Matériaux" required />
        </div>
        <div class="mb-1">
          <label class="form-label fw-semibold small">Description</label>
          <textarea class="form-control" id="catDesc" rows="2"></textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
      <button type="button" class="btn btn-navy" id="btnSaveCategory">Créer la catégorie</button>
    `,
  });

  document.getElementById('btnSaveCategory').addEventListener('click', async () => {
    const name = document.getElementById('catName').value;
    if (!isNonEmptyString(name, 2)) {
      showToast('Le nom de la catégorie doit contenir au moins 2 caractères.', 'warning');
      return;
    }

    try {
      await createCategory({
        name,
        description: document.getElementById('catDesc').value,
      });
      showToast('Catégorie ajoutée.', 'success');
      closeModal();
      if (typeof onSaved === 'function') await onSaved();
    } catch (err) {
      handleError(err, 'Catégories');
    }
  });
}

function openProductModal(categories, existing = null, onSaved = null) {
  const isEdit = Boolean(existing);
  const defaultCur = existing?.currency || appState.company?.base_currency || 'USD';
  const generatedSku = 'PRD-' + Math.floor(1000 + Math.random() * 9000);

  openModal({
    title: isEdit ? `Modifier le produit : ${existing.name}` : 'Nouveau produit',
    size: 'lg',
    bodyHtml: `
      <form id="productForm" novalidate>
        <div class="row g-3">
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Code SKU / Référence *</label>
            <input type="text" class="form-control" id="prodSku" value="${escapeHtml(existing?.sku || generatedSku)}" required />
          </div>
          <div class="col-md-8">
            <label class="form-label fw-semibold small">Désignation du produit *</label>
            <input type="text" class="form-control" id="prodName" value="${escapeHtml(existing?.name || '')}" required />
          </div>

          <div class="col-md-6">
            <label class="form-label fw-semibold small">Catégorie</label>
            <select class="form-select" id="prodCategory">
              <option value="">-- Sans catégorie --</option>
              ${categories
                .map(
                  (c) =>
                    `<option value="${c.id}" ${existing?.category_id === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="col-md-3">
            <label class="form-label fw-semibold small">Unité</label>
            <input type="text" class="form-control" id="prodUnit" value="${escapeHtml(existing?.unit || 'unité')}" placeholder="unité, kg, carton..." />
          </div>
          <div class="col-md-3">
            <label class="form-label fw-semibold small">Devise produit</label>
            <select class="form-select" id="prodCurrency">
              <option value="USD" ${defaultCur === 'USD' ? 'selected' : ''}>USD</option>
              <option value="CDF" ${defaultCur === 'CDF' ? 'selected' : ''}>CDF</option>
            </select>
          </div>

          <div class="col-md-4">
            <label class="form-label fw-semibold small">Prix d'achat (Coût) *</label>
            <input type="number" step="0.01" min="0" class="form-control" id="prodCost" value="${escapeHtml(existing?.cost_price ?? 0)}" required />
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Prix de vente *</label>
            <input type="number" step="0.01" min="0" class="form-control" id="prodPrice" value="${escapeHtml(existing?.selling_price ?? 0)}" required />
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Seuil d'alerte stock *</label>
            <input type="number" step="1" min="0" class="form-control" id="prodThreshold" value="${escapeHtml(existing?.alert_threshold ?? 5)}" required />
          </div>

          ${
            !isEdit
              ? `<div class="col-md-4">
                   <label class="form-label fw-semibold small">Stock initial</label>
                   <input type="number" step="0.001" min="0" class="form-control" id="prodInitialStock" value="0" />
                 </div>`
              : `<div class="col-md-4">
                   <label class="form-label fw-semibold small">Stock actuel (non éditable ici)</label>
                   <input type="text" class="form-control bg-light" value="${formatNumber(existing.stock_quantity)} ${escapeHtml(existing.unit)}" disabled />
                 </div>`
          }

          <div class="col-md-5">
            <label class="form-label fw-semibold small">Image produit (JPG/PNG/WEBP, max 2 Mo)</label>
            <input type="file" class="form-control" id="prodImageFile" accept="image/jpeg,image/png,image/webp" />
          </div>

          <div class="col-md-3">
            <label class="form-label fw-semibold small">Statut</label>
            <select class="form-select" id="prodActive">
              <option value="true" ${existing?.is_active !== false ? 'selected' : ''}>Actif</option>
              <option value="false" ${existing?.is_active === false ? 'selected' : ''}>Inactif</option>
            </select>
          </div>

          <div class="col-12">
            <label class="form-label fw-semibold small">Description</label>
            <textarea class="form-control" id="prodDescription" rows="2">${escapeHtml(existing?.description || '')}</textarea>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
      <button type="button" class="btn btn-navy" id="btnSaveProductModal">
        <span class="spinner-border spinner-border-sm d-none me-1" id="prodSaveSpinner"></span>
        ${isEdit ? 'Enregistrer' : 'Créer le produit'}
      </button>
    `,
  });

  document.getElementById('btnSaveProductModal').addEventListener('click', async () => {
    const sku = document.getElementById('prodSku').value;
    const name = document.getElementById('prodName').value;
    const costPrice = document.getElementById('prodCost').value;
    const sellingPrice = document.getElementById('prodPrice').value;
    const threshold = document.getElementById('prodThreshold').value;

    if (!isNonEmptyString(sku, 2) || !isNonEmptyString(name, 2)) {
      showToast('Le code SKU et la désignation du produit sont obligatoires.', 'warning');
      return;
    }

    if (!isNonNegativeNumber(costPrice) || !isNonNegativeNumber(sellingPrice) || !isNonNegativeNumber(threshold)) {
      showToast('Les prix et le seuil d\'alerte doivent être positifs ou nuls.', 'warning');
      return;
    }

    const fileInput = document.getElementById('prodImageFile');
    const imageFile = fileInput?.files?.[0] || null;

    const payload = {
      sku,
      name,
      category_id: document.getElementById('prodCategory').value || null,
      unit: document.getElementById('prodUnit').value || 'unité',
      currency: document.getElementById('prodCurrency').value,
      cost_price: Number(costPrice),
      selling_price: Number(sellingPrice),
      alert_threshold: Number(threshold),
      initial_stock: !isEdit ? Number(document.getElementById('prodInitialStock').value) || 0 : 0,
      image_url: existing?.image_url || null,
      is_active: document.getElementById('prodActive').value === 'true',
      description: document.getElementById('prodDescription').value,
    };

    const btn = document.getElementById('btnSaveProductModal');
    const spinner = document.getElementById('prodSaveSpinner');
    btn.disabled = true;
    spinner.classList.remove('d-none');

    try {
      if (isEdit) {
        await updateProduct(existing.id, payload, imageFile);
        showToast('Produit mis à jour.', 'success');
      } else {
        await createProduct(payload, imageFile);
        showToast('Produit créé avec succès.', 'success');
      }
      closeModal();
      if (typeof onSaved === 'function') await onSaved();
    } catch (err) {
      handleError(err, 'Produits');
    } finally {
      btn.disabled = false;
      spinner.classList.add('d-none');
    }
  });
}

export async function render(container) {
  const canManage = hasPermission('products.manage');
  let categories = [];
  let products = [];

  container.innerHTML = `
    <div class="ibms-card">
      <div class="ibms-card-header">
        <div class="d-flex flex-wrap align-items-center gap-2 flex-grow-1">
          <div class="input-group" style="max-width: 270px;">
            <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
            <input type="search" class="form-control form-control-sm" id="prodSearchInput" placeholder="Nom ou SKU..." />
          </div>
          <select class="form-select form-select-sm" id="prodCatFilter" style="width: 185px;">
            <option value="all">Toutes les catégories</option>
          </select>
          <div class="form-check form-switch ms-1">
            <input class="form-check-input" type="checkbox" id="prodLowStockSwitch" />
            <label class="form-check-label small" for="prodLowStockSwitch">Stock bas uniquement</label>
          </div>
        </div>

        ${
          canManage
            ? `<div class="d-flex gap-2">
                 <button type="button" class="btn btn-outline-dark btn-sm" id="btnAddCategory">
                   <i class="bi bi-folder-plus me-1"></i> Catégorie
                 </button>
                 <button type="button" class="btn btn-navy btn-sm" id="btnAddProduct">
                   <i class="bi bi-plus-lg me-1"></i> Nouveau produit
                 </button>
               </div>`
            : ''
        }
      </div>

      <div class="table-responsive" id="productsTableContainer"></div>
    </div>
  `;

  async function loadCategoriesDropdown() {
    categories = await listCategories();
    const select = document.getElementById('prodCatFilter');
    const prev = select.value;
    select.innerHTML =
      '<option value="all">Toutes les catégories</option>' +
      categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    if ([...select.options].some((o) => o.value === prev)) {
      select.value = prev;
    }
  }

  async function refreshProducts() {
    try {
      const search = document.getElementById('prodSearchInput').value;
      const categoryId = document.getElementById('prodCatFilter').value;
      const onlyLowStock = document.getElementById('prodLowStockSwitch').checked;

      products = await listProducts({ search, categoryId, onlyLowStock });
      const box = document.getElementById('productsTableContainer');

      if (products.length === 0) {
        box.innerHTML = renderEmptyState(
          'bi-box-seam',
          'Aucun produit trouvé',
          'Créez votre premier produit ou ajustez les filtres.'
        );
        return;
      }

      box.innerHTML = `
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Produit</th>
              <th>Catégorie</th>
              <th>Prix d'achat</th>
              <th>Prix de vente</th>
              <th>Marge unit.</th>
              <th>Stock</th>
              <th>Statut</th>
              ${canManage ? '<th class="text-end">Actions</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${products
              .map((p) => {
                const isLow = Number(p.stock_quantity) <= Number(p.alert_threshold);
                const unitMargin = Number(p.selling_price) - Number(p.cost_price);
                return `
                  <tr>
                    <td>
                      <div class="d-flex align-items-center gap-2">
                        ${
                          p.image_url
                            ? `<img src="${escapeHtml(p.image_url)}" alt="" class="rounded border" style="width: 38px; height: 38px; object-fit: cover;" />`
                            : `<div class="rounded bg-light border d-flex align-items-center justify-content-center text-muted" style="width: 38px; height: 38px;"><i class="bi bi-box"></i></div>`
                        }
                        <div>
                          <div class="fw-bold text-dark">${escapeHtml(p.name)}</div>
                          <div class="text-muted small">SKU : ${escapeHtml(p.sku)}</div>
                        </div>
                      </div>
                    </td>
                    <td class="small">${escapeHtml(p.categories?.name || '—')}</td>
                    <td class="small text-muted">${formatNativeMoney(p.cost_price, p.currency)}</td>
                    <td class="fw-bold">${formatNativeMoney(p.selling_price, p.currency)}</td>
                    <td class="${unitMargin >= 0 ? 'text-success' : 'text-danger'} small fw-semibold">
                      ${formatNativeMoney(unitMargin, p.currency)}
                    </td>
                    <td>
                      <span class="badge ${isLow ? 'badge-soft-danger' : 'badge-soft-success'}">
                        ${formatNumber(p.stock_quantity)} ${escapeHtml(p.unit)}
                      </span>
                      <div class="text-muted" style="font-size: 0.7rem;">Seuil : ${formatNumber(p.alert_threshold)}</div>
                    </td>
                    <td>
                      ${
                        p.is_active !== false
                          ? '<span class="badge badge-soft-navy">Actif</span>'
                          : '<span class="badge bg-light text-muted border">Inactif</span>'
                      }
                    </td>
                    ${
                      canManage
                        ? `<td class="text-end">
                             <button type="button" class="btn btn-sm btn-outline-primary btn-edit-prod" data-id="${p.id}" title="Modifier">
                               <i class="bi bi-pencil"></i>
                             </button>
                           </td>`
                        : ''
                    }
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;

      box.querySelectorAll('.btn-edit-prod').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = products.find((item) => item.id === btn.dataset.id);
          if (found) openProductModal(categories, found, refreshProducts);
        });
      });
    } catch (err) {
      handleError(err, 'Produits');
    }
  }

  document.getElementById('prodSearchInput').addEventListener('input', refreshProducts);
  document.getElementById('prodCatFilter').addEventListener('change', refreshProducts);
  document.getElementById('prodLowStockSwitch').addEventListener('change', refreshProducts);

  document.getElementById('btnAddCategory')?.addEventListener('click', () => {
    openCategoryModal(async () => {
      await loadCategoriesDropdown();
      await refreshProducts();
    });
  });

  document.getElementById('btnAddProduct')?.addEventListener('click', () => {
    openProductModal(categories, null, refreshProducts);
  });

  await loadCategoriesDropdown();
  await refreshProducts();
}