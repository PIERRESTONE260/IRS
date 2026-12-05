// ============================================================================
// IBMS - Service Commandes Clients & Conversion en Vente
// ============================================================================
import { supabase } from '../core/supabaseClient.js';
import { appState } from '../core/state.js';
import { createAtomicSale } from './saleService.js';

export async function listOrders({ search = '', status = 'all' } = {}) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  let query = supabase
    .from('orders')
    .select('*, customers(full_name, phone)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (status && status !== 'all') {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) throw new Error('Erreur chargement commandes : ' + error.message);

  const term = search.trim().toLowerCase();
  if (!term) return data || [];

  return (data || []).filter(
    (o) =>
      o.order_number?.toLowerCase().includes(term) ||
      (o.customers?.full_name && o.customers.full_name.toLowerCase().includes(term))
  );
}

export async function getOrderWithItems(orderId) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const [{ data: order, error: ordErr }, { data: items, error: itemsErr }] = await Promise.all([
    supabase
      .from('orders')
      .select('*, customers(full_name, phone)')
      .eq('id', orderId)
      .eq('company_id', companyId)
      .single(),
    supabase
      .from('order_items')
      .select('*, products(id, name, sku, unit, stock_quantity)')
      .eq('order_id', orderId)
      .eq('company_id', companyId),
  ]);

  if (ordErr) throw new Error('Commande introuvable : ' + ordErr.message);
  if (itemsErr) throw new Error('Erreur articles commande : ' + itemsErr.message);

  return { order, items: items || [] };
}

export async function createOrder({
  customerId = null,
  currency = 'USD',
  exchangeRate = 2800,
  discountAmount = 0,
  notes = '',
  items = [],
}) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');
  if (!items.length) throw new Error('La commande doit contenir au moins un article.');

  const subtotal = items.reduce((acc, it) => acc + Number(it.quantity) * Number(it.unit_price), 0);
  const discount = Number(discountAmount) || 0;
  if (discount < 0 || discount > subtotal) {
    throw new Error('Remise invalide par rapport au sous-total.');
  }
  const totalAmount = Math.max(0, subtotal - discount);
  const orderNumber = 'CMD-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.floor(100 + Math.random() * 900);

  const { data: order, error: ordErr } = await supabase
    .from('orders')
    .insert({
      company_id: companyId,
      customer_id: customerId || null,
      order_number: orderNumber,
      order_type: 'customer',
      status: 'pending',
      currency,
      exchange_rate: Number(exchangeRate) || 2800,
      subtotal: Number(subtotal.toFixed(2)),
      discount_amount: Number(discount.toFixed(2)),
      total_amount: Number(totalAmount.toFixed(2)),
      notes: notes ? notes.trim() : null,
      created_by: appState.user?.id || null,
    })
    .select()
    .single();

  if (ordErr) throw new Error('Création commande impossible : ' + ordErr.message);

  const orderItemsRows = items.map((it) => ({
    company_id: companyId,
    order_id: order.id,
    product_id: it.product_id,
    quantity: Number(it.quantity),
    unit_price: Number(it.unit_price),
    line_total: Number((Number(it.quantity) * Number(it.unit_price)).toFixed(2)),
  }));

  const { error: itemsErr } = await supabase.from('order_items').insert(orderItemsRows);
  if (itemsErr) throw new Error('Erreur enregistrement lignes de commande : ' + itemsErr.message);

  return order;
}

export async function updateOrderStatus(orderId, newStatus) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const { data, error } = await supabase
    .from('orders')
    .update({ status: newStatus })
    .eq('id', orderId)
    .eq('company_id', companyId)
    .select()
    .single();

  if (error) throw new Error('Mise à jour statut impossible : ' + error.message);
  return data;
}

export async function convertOrderToSale(orderId, { paidAmount = 0, paymentMethod = 'cash' } = {}) {
  const { order, items } = await getOrderWithItems(orderId);
  if (order.status === 'converted' || order.status === 'cancelled') {
    throw new Error('Cette commande est déjà convertie ou annulée.');
  }

  const saleItems = items.map((it) => ({
    product_id: it.product_id,
    quantity: Number(it.quantity),
    unit_price: Number(it.unit_price),
  }));

  return createAtomicSale({
    customerId: order.customer_id,
    items: saleItems,
    discountAmount: Number(order.discount_amount) || 0,
    currency: order.currency,
    exchangeRate: Number(order.exchange_rate),
    paidAmount: Number(paidAmount) || 0,
    paymentMethod,
    orderId: order.id,
  });
}