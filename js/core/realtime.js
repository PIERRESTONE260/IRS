// ============================================================================
// IBMS - Souscriptions temps réel (Notifications & Alertes de stock)
// ============================================================================
import { supabase } from './supabaseClient.js';
import { appState, setState } from './state.js';
import { showToast } from '../utils/ui.js';

let realtimeChannel = null;

export async function refreshUnreadNotifications() {
  if (!appState.company?.id) return;

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('company_id', appState.company.id)
    .eq('is_read', false)
    .order('created_at', { ascending: false })
    .limit(20);

  if (!error && data) {
    setState({ unreadNotifications: data });
  }
}

export function initRealtimeSubscriptions() {
  if (!appState.company?.id) return;
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
  }

  realtimeChannel = supabase
    .channel(`ibms-company-${appState.company.id}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `company_id=eq.${appState.company.id}`,
      },
      async (payload) => {
        const notif = payload.new;
        if (!notif.recipient_id || notif.recipient_id === appState.user?.id) {
          showToast(notif.message, notif.level || 'info', notif.title);
          await refreshUnreadNotifications();
        }
      }
    )
    .subscribe();
}