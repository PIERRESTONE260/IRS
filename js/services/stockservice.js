// ============================================================================
// IBMS - Service Mouvements de Stock (RPC Transactionnels Supabase)
// ============================================================================
import { supabase } from '../core/supabaseClient.js';
import { appState } from '../core/state.js';

export async function listStockMovements({ productId = 'all', movementType = 'all', limit = 100 } = {}) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  let query = supabase
    .from('stock_movements')
    .select('*, products(name, sku, unit), profiles(full_name)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (productId && productId !== 'all') {
    query = query.eq('product_id', productId);
  }
  if (movementType && movementType !== 'all') {
    query = query.eq('movement_type', movementType);
  }

  const { data, error } = await query;
  if (error) throw new Error('Erreur chargement mouvements de stock : ' + error.message);
  return data || [];
}

export async function executeStockInOrOut({ productId, movementType, quantity, reason }) {
  const { data, error } = await supabase.rpc('record_stock_movement', {
    p_product_id: productId,
    p_movement_type: movementType, // 'in' ou 'out'
    p_quantity: Number(quantity),
    p_reason: reason ? reason.trim() : null,
    p_reference_type: 'manual_stock',
    p_reference_id: null,
  });

  if (error) throw new Error(error.message);
  return data;
}

export async function executeStockAdjustment({ productId, newQuantity, reason }) {
  const { data, error } = await supabase.rpc('record_stock_adjustment', {
    p_product_id: productId,
    p_new_quantity: Number(newQuantity),
    p_reason: reason.trim(),
  });

  if (error) throw new Error(error.message);
  return data;
}