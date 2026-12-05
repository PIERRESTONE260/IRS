// ============================================================================
// IBMS - Store d'état global en mémoire
// ============================================================================

const listeners = new Set();

export const appState = {
  user: null,
  profile: null,
  company: null,
  role: null,
  permissions: new Set(),
  displayCurrency: 'USD', // Devise active d'affichage (USD ou CDF)
  currentRoute: 'dashboard',
  unreadNotifications: [],
};

export function setState(patch) {
  Object.assign(appState, patch);
  listeners.forEach((fn) => {
    try {
      fn(appState);
    } catch (e) {
      console.error('[IBMS State Listener]', e);
    }
  });
}

export function subscribeState(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}