// ============================================================================
// IBMS - Service Clients & Historique d'Achats (Supabase PostgreSQL)
// ============================================================================
import { supabase } from '../core/supabaseClient.js';
import { appState } from '../core/state.js';

export async function listCustomers({ search = '', onlyActive = false } = {}) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  let query = supabase
    .from('customers')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (onlyActive) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) throw new Error('Erreur chargement clients : ' + error.message);

  const term = search.trim().toLowerCase();
  if (!term) return data || [];

  return (data || []).filter(
    (c) =>
      c.full_name?.toLowerCase().includes(term) ||
      (c.phone && c.phone.toLowerCase().includes(term)) ||
      (c.email && c.email.toLowerCase().includes(term)) ||
      (c.company_name && c.company_name.toLowerCase().includes(term)) ||
      (c.customer_code && c.customer_code.toLowerCase().includes(term))
  );
}

export async function createCustomer(payload) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const code =
    payload.customer_code && payload.customer_code.trim()
      ? payload.customer_code.trim().toUpperCase()
      : 'CLT-' + Math.floor(1000 + Math.random() * 9000);

  const { data, error } = await supabase
    .from('customers')
    .insert({
      company_id: companyId,
      customer_code: code,
      full_name: payload.full_name.trim(),
      phone: payload.phone ? payload.phone.trim() : null,
      email: payload.email ? payload.email.trim().toLowerCase() : null,
      address: payload.address ? payload.address.trim() : null,
      company_name: payload.company_name ? payload.company_name.trim() : null,
      tax_id: payload.tax_id ? payload.tax_id.trim() : null,
      credit_limit: Number(payload.credit_limit) || 0,
      notes: payload.notes ? payload.notes.trim() : null,
      is_active: payload.is_active !== false,
      created_by: appState.user?.id || null,
    })
    .select()
    .single();

  if (error) throw new Error('Création client impossible : ' + error.message);
  return data;
}

export async function updateCustomer(customerId, payload) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const { data, error } = await supabase
    .from('customers')
    .update({
      customer_code: payload.customer_code ? payload.customer_code.trim().toUpperCase() : null,
      full_name: payload.full_name.trim(),
      phone: payload.phone ? payload.phone.trim() : null,
      email: payload.email ? payload.email.trim().toLowerCase() : null,
      address: payload.address ? payload.address.trim() : null,
      company_name: payload.company_name ? payload.company_name.trim() : null,
      tax_id: payload.tax_id ? payload.tax_id.trim() : null,
      credit_limit: Number(payload.credit_limit) || 0,
      notes: payload.notes ? payload.notes.trim() : null,
      is_active: payload.is_active !== false,
    })
    .eq('id', customerId)
    .eq('company_id', companyId)
    .select()
    .single();

  if (error) throw new Error('Mise à jour client impossible : ' + error.message);
  return data;
}

export async function fetchCustomerPurchaseHistory(customerId) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const { data, error } = await supabase
    .from('sales')
    .select('id, invoice_number, total_amount, paid_amount, balance_due, currency, exchange_rate, status, payment_status, created_at')
    .eq('company_id', companyId)
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });

  if (error) throw new Error('Erreur chargement historique client : ' + error.message);
  return data || [];
}