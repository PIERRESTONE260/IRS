// ============================================================================
// IBMS - Vue Tableau de Bord (4 indicateurs principaux : EMPLOYÉS, VENTES, PRODUITS, BÉNÉFICES)
// ============================================================================
import { fetchDashboardSummary } from '../services/dashboardService.js';
import { formatMoney, formatNumber, formatDate } from '../utils/formatters.js';
import { escapeHtml, renderEmptyState } from '../utils/ui.js';
import { handleError } from '../utils/errorHandler.js';
import { navigateTo } from '../core/router.js';
import { hasPermission } from '../core/permissions.js';

function renderSaleStatusBadge(status) {
  const map = {
    completed: '<span class="badge badge-soft-success">Validée</span>',
    partially_returned: '<span class="badge badge-soft-warning">Retour partiel</span>',
    returned: '<span class="badge badge-soft-info">Retournée</span>',
    cancelled: '<span class="badge badge-soft-danger">Annulée</span>',
  };
  return map[status] || `<span class="badge badge-soft-navy">${escapeHtml(status)}</span>`;
}

export async function render(container) {
  try {
    const data = await fetchDashboardSummary();
    const { kpis, lowStockProducts, recentSales } = data;

    container.innerHTML = `
      <!-- En-tête de contexte & raccourcis -->
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4">
        <div>
          <p class="text-muted small mb-0">
            Indicateurs clés consolidés en temps réel depuis votre base PostgreSQL.
          </p>
        </div>
        <div class="d-flex flex-wrap gap-2">
          ${
            hasPermission('sales.create')
              ? `<button type="button" class="btn btn-navy btn-sm" data-quick-route="sales">
                   <i class="bi bi-cart-plus me-1"></i> Nouvelle vente
                 </button>`
              : ''
          }
          <button type="button" class="btn btn-outline-secondary btn-sm" data-quick-route="statistics">
            <i class="bi bi-bar-chart-line me-1"></i> Voir les graphiques
          </button>
        </div>
      </div>

      <!-- 4 INDICATEURS PRINCIPAUX OBLIGATOIRES -->
      <div class="row g-3 g-md-4 mb-4" id="dashboardKpiGrid">
        <!-- 1. EMPLOYÉS -->
        <div class="col-12 col-sm-6 col-xl-3">
          <div class="kpi-card" role="button" data-quick-route="employees" style="cursor: pointer;">
            <div class="kpi-card-accent" style="background-color: #2563eb;"></div>
            <div class="d-flex align-items-start justify-content-between gap-3">
              <div>
                <div class="kpi-label">EMPLOYÉS</div>
                <div class="kpi-value" id="kpiEmployeesValue">${formatNumber(kpis.employees.active)}</div>
                <div class="kpi-sub">
                  Actifs sur <strong>${formatNumber(kpis.employees.total)}</strong> enregistrés
                </div>
              </div>
              <div class="kpi-icon-box" style="background-color: #eff6ff; color: #2563eb;">
                <i class="bi bi-people-fill"></i>
              </div>
            </div>
          </div>
        </div>

        <!-- 2. VENTES -->
        <div class="col-12 col-sm-6 col-xl-3">
          <div class="kpi-card" role="button" data-quick-route="sales" style="cursor: pointer;">
            <div class="kpi-card-accent" style="background-color: #0284c7;"></div>
            <div class="d-flex align-items-start justify-content-between gap-3">
              <div>
                <div class="kpi-label">VENTES</div>
                <div class="kpi-value" id="kpiSalesValue">${formatMoney(kpis.sales.revenueBase)}</div>
                <div class="kpi-sub">
                  Chiffre d'affaires (${formatNumber(kpis.sales.count)} vente${kpis.sales.count > 1 ? 's' : ''})
                </div>
              </div>
              <div class="kpi-icon-box" style="background-color: #e0f2fe; color: #0284c7;">
                <i class="bi bi-receipt-cutoff"></i>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. PRODUITS -->
        <div class="col-12 col-sm-6 col-xl-3">
          <div class="kpi-card" role="button" data-quick-route="products" style="cursor: pointer;">
            <div class="kpi-card-accent" style="background-color: #d97706;"></div>
            <div class="d-flex align-items-start justify-content-between gap-3">
              <div>
                <div class="kpi-label">PRODUITS</div>
                <div class="kpi-value" id="kpiProductsValue">${formatNumber(kpis.products.total)}</div>
                <div class="kpi-sub">
                  ${
                    kpis.products.lowStockCount > 0
                      ? `<span class="text-warning fw-semibold"><i class="bi bi-exclamation-triangle-fill"></i> ${formatNumber(kpis.products.lowStockCount)} en stock bas</span>`
                      : `<span class="text-success fw-medium"><i class="bi bi-check-circle-fill"></i> Stocks conformes</span>`
                  }
                </div>
              </div>
              <div class="kpi-icon-box" style="background-color: #fef3c7; color: #d97706;">
                <i class="bi bi-box-seam-fill"></i>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. BÉNÉFICES -->
        <div class="col-12 col-sm-6 col-xl-3">
          <div class="kpi-card" role="button" data-quick-route="finances" style="cursor: pointer;">
            <div class="kpi-card-accent" style="background-color: ${kpis.profit.netProfitBase >= 0 ? '#16a34a' : '#dc2626'};"></div>
            <div class="d-flex align-items-start justify-content-between gap-3">
              <div>
                <div class="kpi-label">BÉNÉFICES</div>
                <div class="kpi-value ${kpis.profit.netProfitBase < 0 ? 'text-danger' : ''}" id="kpiProfitValue">
                  ${formatMoney(kpis.profit.netProfitBase)}
                </div>
                <div class="kpi-sub">
                  Bénéfice net (Marge : ${formatMoney(kpis.profit.grossProfitBase)})
                </div>
              </div>
              <div class="kpi-icon-box" style="background-color: ${kpis.profit.netProfitBase >= 0 ? '#dcfce7' : '#fee2e2'}; color: ${kpis.profit.netProfitBase >= 0 ? '#16a34a' : '#dc2626'};">
                <i class="bi bi-graph-up-arrow"></i>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Sections complémentaires sobres (sans graphiques sur le tableau de bord) -->
      <div class="row g-4">
        <!-- Dernières ventes -->
        <div class="col-12 col-lg-7">
          <div class="ibms-card h-100">
            <div class="ibms-card-header">
              <h2 class="h6 fw-bold mb-0"><i class="bi bi-clock-history me-2 text-primary"></i>Dernières ventes</h2>
              <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" data-quick-route="sales">
                Tout voir <i class="bi bi-arrow-right"></i>
              </button>
            </div>
            <div class="table-responsive">
              ${
                recentSales.length === 0
                  ? renderEmptyState(
                      'bi-cart-x',
                      'Aucune vente enregistrée',
                      'Les ventes validées apparaîtront ici automatiquement.'
                    )
                  : `
                  <table class="table ibms-table mb-0">
                    <thead>
                      <tr>
                        <th>Facture</th>
                        <th>Client</th>
                        <th>Montant</th>
                        <th>Statut</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${recentSales
                        .map(
                          (s) => `
                        <tr>
                          <td class="fw-semibold">${escapeHtml(s.invoice_number)}</td>
                          <td>${escapeHtml(s.customers?.full_name || 'Client comptoir')}</td>
                          <td class="fw-bold">${formatMoney(s.total_amount, s.currency, null, s.exchange_rate)}</td>
                          <td>${renderSaleStatusBadge(s.status)}</td>
                          <td class="text-muted small">${formatDate(s.created_at)}</td>
                        </tr>
                      `
                        )
                        .join('')}
                    </tbody>
                  </table>
                `
              }
            </div>
          </div>
        </div>

        <!-- Alertes stock bas -->
        <div class="col-12 col-lg-5">
          <div class="ibms-card h-100">
            <div class="ibms-card-header">
              <h2 class="h6 fw-bold mb-0"><i class="bi bi-bell-fill me-2 text-warning"></i>Alertes seuil de stock</h2>
              <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" data-quick-route="stocks">
                Gérer les stocks <i class="bi bi-arrow-right"></i>
              </button>
            </div>
            <div class="ibms-card-body p-0">
              ${
                lowStockProducts.length === 0
                  ? renderEmptyState(
                      'bi-shield-check',
                      'Aucun produit en alerte',
                      'Tous les produits actifs sont au-dessus de leur seuil d\'alerte.'
                    )
                  : `
                  <ul class="list-group list-group-flush">
                    ${lowStockProducts
                      .map(
                        (p) => `
                      <li class="list-group-item d-flex justify-content-between align-items-center py-3">
                        <div>
                          <div class="fw-semibold small text-dark">${escapeHtml(p.name)}</div>
                          <div class="text-muted" style="font-size: 0.76rem;">SKU : ${escapeHtml(p.sku)} — Seuil : ${formatNumber(p.alert_threshold)} ${escapeHtml(p.unit)}</div>
                        </div>
                        <span class="badge badge-soft-danger">
                          Reste : ${formatNumber(p.stock_quantity)} ${escapeHtml(p.unit)}
                        </span>
                      </li>
                    `
                      )
                      .join('')}
                  </ul>
                `
              }
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-quick-route]').forEach((el) => {
      el.addEventListener('click', () => navigateTo(el.dataset.quickRoute));
    });
  } catch (err) {
    handleError(err, 'Tableau de bord');
    container.innerHTML = `
      <div class="ibms-card p-4 border-danger">
        <h5 class="text-danger fw-bold">Impossible de charger le tableau de bord</h5>
        <p class="text-muted small mb-3">${escapeHtml(err.message)}</p>
        <button type="button" class="btn btn-navy btn-sm" id="btnRetryDashboard">Réessayer</button>
      </div>
    `;
    document.getElementById('btnRetryDashboard')?.addEventListener('click', () => render(container));
  }
}