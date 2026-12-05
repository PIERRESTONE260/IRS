// ============================================================================
// IBMS - Page Statistiques Détaillées (Graphiques Chart.js dédiés)
// ============================================================================
import { fetchStatisticsSeries } from '../services/dashboardService.js';
import { appState } from '../core/state.js';
import { handleError } from '../utils/errorHandler.js';
import { escapeHtml } from '../utils/ui.js';

let chartsRegistry = [];

function destroyExistingCharts() {
  chartsRegistry.forEach((chart) => {
    try {
      chart.destroy();
    } catch (_) {
      // ignore
    }
  });
  chartsRegistry = [];
}

export async function render(container) {
  destroyExistingCharts();

  try {
    const series = await fetchStatisticsSeries();
    const cur = appState.displayCurrency || appState.company?.base_currency || 'USD';

    container.innerHTML = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4">
        <div>
          <p class="text-muted small mb-0">
            Analyse graphique détaillée sur les 6 derniers mois (Montants convertis en <strong>${escapeHtml(cur)}</strong>).
          </p>
        </div>
      </div>

      <div class="row g-4">
        <!-- Graphique 1 : Ventes, Dépenses et Bénéfice Net -->
        <div class="col-12 col-xl-8">
          <div class="ibms-card h-100">
            <div class="ibms-card-header">
              <h2 class="h6 fw-bold mb-0"><i class="bi bi-bar-chart me-2 text-primary"></i>Évolution mensuelle : Ventes, Dépenses & Bénéfice Net</h2>
            </div>
            <div class="ibms-card-body">
              <div style="position: relative; height: 340px;">
                <canvas id="chartMonthlyPerformance"></canvas>
              </div>
            </div>
          </div>
        </div>

        <!-- Graphique 2 : Répartition du stock par catégorie -->
        <div class="col-12 col-xl-4">
          <div class="ibms-card h-100">
            <div class="ibms-card-header">
              <h2 class="h6 fw-bold mb-0"><i class="bi bi-pie-chart me-2 text-info"></i>Quantités en stock par catégorie</h2>
            </div>
            <div class="ibms-card-body">
              <div style="position: relative; height: 340px;">
                <canvas id="chartStockByCategory"></canvas>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const labels = series.monthlySeries.map((m) => m.label);
    const salesData = series.monthlySeries.map((m) => Number(m.sales.toFixed(2)));
    const expensesData = series.monthlySeries.map((m) => Number(m.expenses.toFixed(2)));
    const profitData = series.monthlySeries.map((m) => Number(m.profit.toFixed(2)));

    const ctxPerf = document.getElementById('chartMonthlyPerformance').getContext('2d');
    const perfChart = new Chart(ctxPerf, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: `Ventes (${cur})`,
            data: salesData,
            backgroundColor: '#2563eb',
            borderRadius: 6,
          },
          {
            label: `Dépenses (${cur})`,
            data: expensesData,
            backgroundColor: '#f59e0b',
            borderRadius: 6,
          },
          {
            label: `Bénéfice Net (${cur})`,
            data: profitData,
            type: 'line',
            borderColor: '#16a34a',
            backgroundColor: '#16a34a',
            tension: 0.3,
            borderWidth: 3,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top' },
        },
        scales: {
          y: { beginAtZero: true },
        },
      },
    });
    chartsRegistry.push(perfChart);

    const ctxStock = document.getElementById('chartStockByCategory').getContext('2d');
    const stockLabels = series.stockByCategory.labels.length ? series.stockByCategory.labels : ['Aucun stock'];
    const stockValues = series.stockByCategory.values.length ? series.stockByCategory.values : [0];

    const stockChart = new Chart(ctxStock, {
      type: 'doughnut',
      data: {
        labels: stockLabels,
        datasets: [
          {
            data: stockValues,
            backgroundColor: ['#0f172a', '#2563eb', '#0284c7', '#16a34a', '#d97706', '#64748b'],
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom' },
        },
      },
    });
    chartsRegistry.push(stockChart);
  } catch (err) {
    handleError(err, 'Statistiques');
    container.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
  }
}