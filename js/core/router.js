// ============================================================================
// IBMS - Routeur SPA Modulaire & Définition de la Sidebar Gauche
// ============================================================================
import { hasPermission } from './permissions.js';
import { appState, setState } from './state.js';
import { renderLoader } from '../utils/ui.js';

export const NAV_ROUTES = [
  {
    id: 'dashboard',
    section: 'Pilotage',
    label: 'Tableau de bord',
    icon: 'bi-speedometer2',
    permission: 'dashboard.read',
    loader: () => import('../modules/dashboardView.js'),
  },
  {
    id: 'statistics',
    section: 'Pilotage',
    label: 'Statistiques',
    icon: 'bi-bar-chart-line',
    permission: 'dashboard.read',
    loader: () => import('../modules/statisticsView.js'),
  },
  {
    id: 'sales',
    section: 'Opérations Commerciales',
    label: 'Ventes',
    icon: 'bi-cart-check',
    permission: 'sales.read',
    loader: () => import('../modules/salesView.js'),
  },
  {
    id: 'orders',
    section: 'Opérations Commerciales',
    label: 'Commandes',
    icon: 'bi-bag-check',
    permission: 'orders.read',
    loader: () => import('../modules/ordersView.js'),
  },
  {
    id: 'products',
    section: 'Opérations Commerciales',
    label: 'Produits & Catégories',
    icon: 'bi-box-seam',
    permission: 'products.read',
    loader: () => import('../modules/productsView.js'),
  },
  {
    id: 'stocks',
    section: 'Opérations Commerciales',
    label: 'Stocks & Mouvements',
    icon: 'bi-layers',
    permission: 'stocks.read',
    loader: () => import('../modules/stocksView.js'),
  },
  {
    id: 'customers',
    section: 'Relations & RH',
    label: 'Clients',
    icon: 'bi-people',
    permission: 'customers.read',
    loader: () => import('../modules/customersView.js'),
  },
  {
    id: 'employees',
    section: 'Relations & RH',
    label: 'Employés & Présences',
    icon: 'bi-person-badge',
    permission: 'employees.read',
    loader: () => import('../modules/employeesView.js'),
  },
  {
    id: 'finances',
    section: 'Comptabilité & Décision',
    label: 'Finances & Caisse',
    icon: 'bi-cash-coin',
    permission: 'finances.read',
    loader: () => import('../modules/financesView.js'),
  },
  {
    id: 'reports',
    section: 'Comptabilité & Décision',
    label: 'Rapports PDF',
    icon: 'bi-file-earmark-pdf',
    permission: 'reports.export',
    loader: () => import('../modules/reportsView.js'),
  },
  {
    id: 'assistant',
    section: 'Comptabilité & Décision',
    label: 'Smart Assistant IA',
    icon: 'bi-robot',
    permission: 'assistant.use',
    loader: () => import('../modules/assistantView.js'),
  },
  {
    id: 'users',
    section: 'Administration',
    label: 'Utilisateurs & Rôles',
    icon: 'bi-shield-check',
    permission: 'users.read',
    loader: () => import('../modules/usersView.js'),
  },
  {
    id: 'settings',
    section: 'Administration',
    label: 'Paramètres & Audit',
    icon: 'bi-gear',
    permission: 'dashboard.read',
    loader: () => import('../modules/settingsView.js'),
  },
];

export function getAccessibleRoutes() {
  return NAV_ROUTES.filter((r) => hasPermission(r.permission));
}

export async function navigateTo(routeId) {
  const accessible = getAccessibleRoutes();
  const target = accessible.find((r) => r.id === routeId) || accessible[0];

  if (!target) {
    document.getElementById('viewContainer').innerHTML =
      '<div class="alert alert-danger">Aucun module autorisé pour votre profil.</div>';
    return;
  }

  setState({ currentRoute: target.id });
  window.location.hash = target.id;

  // Mise à jour visuelle du menu actif
  document.querySelectorAll('.ibms-nav-link').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === target.id);
  });

  document.getElementById('pageTitle').textContent = target.label;

  // Fermer le tiroir mobile si ouvert
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarBackdrop').classList.remove('show');

  const container = document.getElementById('viewContainer');
  container.innerHTML = renderLoader(`Chargement du module ${target.label}...`);

  try {
    const mod = await target.loader();
    if (typeof mod.render === 'function') {
      await mod.render(container);
    }
  } catch (err) {
    console.error(`[Router] Erreur chargement vue ${target.id}:`, err);
    container.innerHTML = `
      <div class="ibms-card p-4 border-danger">
        <h5 class="text-danger fw-bold"><i class="bi bi-exclamation-triangle me-2"></i>Module en cours d'installation ou erreur</h5>
        <p class="text-muted small mb-0">${err.message}</p>
      </div>
    `;
  }
}