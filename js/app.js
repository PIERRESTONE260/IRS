// ============================================================================
// IBMS - Point d'entrée applicatif principal
// ============================================================================
import { loadAuthenticatedContext, signOutUser } from './core/auth.js';
import { appState, setState, subscribeState } from './core/state.js';
import { getAccessibleRoutes, navigateTo } from './core/router.js';
import { getRoleBadgeLabel } from './core/permissions.js';
import { initRealtimeSubscriptions, refreshUnreadNotifications } from './core/realtime.js';
import { supabase } from './core/supabaseClient.js';
import { escapeHtml, formatDateTime, showToast } from './utils/ui.js';

function renderSidebarMenu() {
  const navContainer = document.getElementById('sidebarNav');
  const routes = getAccessibleRoutes();

  let html = '';
  let lastSection = '';

  for (const route of routes) {
    if (route.section !== lastSection) {
      html += `<div class="ibms-nav-section">${escapeHtml(route.section)}</div>`;
      lastSection = route.section;
    }
    html += `
      <button type="button" class="ibms-nav-link" data-route="${route.id}">
        <i class="bi ${route.icon}"></i>
        <span>${escapeHtml(route.label)}</span>
      </button>
    `;
  }

  navContainer.innerHTML = html;

  navContainer.querySelectorAll('.ibms-nav-link').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.route));
  });
}

function renderNotificationsDropdown() {
  const badge = document.getElementById('notifBadge');
  const list = document.getElementById('notifList');
  const items = appState.unreadNotifications || [];

  if (items.length > 0) {
    badge.textContent = items.length > 9 ? '9+' : String(items.length);
    badge.classList.remove('d-none');
  } else {
    badge.classList.add('d-none');
  }

  if (items.length === 0) {
    list.innerHTML = '<div class="p-3 text-center text-muted small">Aucune nouvelle notification.</div>';
    return;
  }

  list.innerHTML = items
    .map(
      (n) => `
      <div class="dropdown-item py-2 border-bottom text-wrap" style="max-width: 320px;">
        <div class="d-flex justify-content-between align-items-start gap-2">
          <strong class="small text-dark">${escapeHtml(n.title)}</strong>
          <button class="btn btn-link btn-sm p-0 text-decoration-none mark-notif-read" data-id="${n.id}" title="Marquer comme lu">
            <i class="bi bi-check2"></i>
          </button>
        </div>
        <div class="small text-secondary">${escapeHtml(n.message)}</div>
        <div class="text-muted" style="font-size: 0.7rem;">${formatDateTime(n.created_at)}</div>
      </div>
    `
    )
    .join('');

  list.querySelectorAll('.mark-notif-read').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('id', id);
      await refreshUnreadNotifications();
    });
  });
}

async function bootstrapApp() {
  const loader = document.getElementById('appLoader');

  try {
    const ctx = await loadAuthenticatedContext();

    if (ctx.status !== 'authenticated') {
      window.location.href = 'login.html';
      return;
    }

    const defaultCurrency = ctx.profile.preferred_currency || ctx.company.base_currency || 'USD';

    setState({
      user: ctx.user,
      profile: ctx.profile,
      company: ctx.company,
      role: ctx.role,
      permissions: ctx.permissions,
      displayCurrency: defaultCurrency,
    });

    // Mise à jour identité Entreprise & Utilisateur dans l'interface
    document.getElementById('sidebarCompanyName').textContent = ctx.company.name;
    document.getElementById('topbarUserName').textContent = ctx.profile.full_name;
    document.getElementById('topbarUserRole').textContent = getRoleBadgeLabel(ctx.role.code);

    const currencySelect = document.getElementById('currencySwitcher');
    currencySelect.value = defaultCurrency;
    currencySelect.addEventListener('change', (e) => {
      const newCur = e.target.value;
      setState({ displayCurrency: newCur });
      showToast(`Devise d'affichage basculée en ${newCur}`, 'info');
      navigateTo(appState.currentRoute);
    });

    // Navigation mobile
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');

    document.getElementById('btnToggleSidebar').addEventListener('click', () => {
      sidebar.classList.toggle('open');
      backdrop.classList.toggle('show');
    });

    backdrop.addEventListener('click', () => {
      sidebar.classList.remove('open');
      backdrop.classList.remove('show');
    });

    // Déconnexion
    document.getElementById('btnLogout').addEventListener('click', signOutUser);

    // Rendu de la barre latérale filtrée par permissions
    renderSidebarMenu();

    // Souscriptions temps réel & notifications
    subscribeState(renderNotificationsDropdown);
    await refreshUnreadNotifications();
    initRealtimeSubscriptions();

    // Route initiale
    const initialHash = window.location.hash.replace('#', '').trim();
    await navigateTo(initialHash || 'dashboard');
  } catch (err) {
    console.error('[IBMS Bootstrap]', err);
    alert('Erreur critique au démarrage : ' + err.message);
  } finally {
    loader.classList.add('d-none');
  }
}

bootstrapApp();