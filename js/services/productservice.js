// ============================================================================
// IBMS - Service Catégories, Produits & Images Storage (Supabase)
// ============================================================================
import { supabase } from '../core/supabaseClient.js';
import { appState } from '../core/state.js';
import { APP_CONFIG } from '../core/config.js';
import { validateImageFile } from '../utils/validators.js';

export async function listCategories() {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('company_id', companyId)
    .order('name', { ascending: true });

  if (error) throw new Error('Erreur chargement catégories : ' + error.message);
  return data || [];
}

export async function createCategory({ name, description = '' }) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const { data, error } = await supabase
    .from('categories')
    .insert({
      company_id: companyId,
      name: name.trim(),
      description: description ? description.trim() : null,
      is_active: true,
    })
    .select()
    .single();

  if (error) throw new Error('Création catégorie impossible : ' + error.message);
  return data;
}

export async function listProducts({ search = '', categoryId = 'all', onlyLowStock = false } = {}) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  let query = supabase
    .from('products')
    .select('*, categories(id, name)')
    .eq('company_id', companyId)
    .order('name', { ascending: true });

  if (categoryId && categoryId !== 'all') {
    query = query.eq('category_id', categoryId);
  }

  const { data, error } = await query;
  if (error) throw new Error('Erreur chargement produits : ' + error.message);

  let results = data || [];

  if (onlyLowStock) {
    results = results.filter((p) => Number(p.stock_quantity) <= Number(p.alert_threshold));
  }

  const term = search.trim().toLowerCase();
  if (!term) return results;

  return results.filter(
    (p) =>
      p.name?.toLowerCase().includes(term) ||
      p.sku?.toLowerCase().includes(term) ||
      (p.categories?.name && p.categories.name.toLowerCase().includes(term))
  );
}

export async function uploadProductImage(file) {
  if (!file) return null;
  const check = validateImageFile(file, 2);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const companyId = appState.company?.id;
  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const safePath = `${companyId}/products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(APP_CONFIG.STORAGE_BUCKET)
    .upload(safePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    });

  if (uploadError) {
    throw new Error('Échec du téléversement image : ' + uploadError.message);
  }

  const { data } = supabase.storage.from(APP_CONFIG.STORAGE_BUCKET).getPublicUrl(safePath);
  return data?.publicUrl || null;
}

export async function createProduct(payload, imageFile = null) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  let imageUrl = payload.image_url || null;
  if (imageFile) {
    imageUrl = await uploadProductImage(imageFile);
  }

  const initialStock = Number(payload.initial_stock) || 0;

  const { data: created, error } = await supabase
    .from('products')
    .insert({
      company_id: companyId,
      category_id: payload.category_id || null,
      sku: payload.sku.trim().toUpperCase(),
      name: payload.name.trim(),
      description: payload.description ? payload.description.trim() : null,
      unit: payload.unit ? payload.unit.trim() : 'unité',
      currency: payload.currency === 'CDF' ? 'CDF' : 'USD',
      cost_price: Number(payload.cost_price) || 0,
      selling_price: Number(payload.selling_price) || 0,
      stock_quantity: 0, // Toujours initialisé à 0 puis alimenté via record_stock_movement
      alert_threshold: Number(payload.alert_threshold) || 5,
      image_url: imageUrl,
      is_active: payload.is_active !== false,
      created_by: appState.user?.id || null,
    })
    .select()
    .single();

  if (error) throw new Error('Création produit impossible : ' + error.message);

  // Si un stock initial > 0 est saisi, enregistrer un mouvement tracé 'initial'
  if (initialStock > 0) {
    const { error: movErr } = await supabase.rpc('record_stock_movement', {
      p_product_id: created.id,
      p_movement_type: 'initial',
      p_quantity: initialStock,
      p_reason: 'Stock initial à la création du produit',
      p_reference_type: 'product_creation',
      p_reference_id: created.id,
    });

    if (movErr) {
      throw new Error('Produit créé mais erreur stock initial : ' + movErr.message);
    }
  }

  return created;
}

export async function updateProduct(productId, payload, imageFile = null) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  let imageUrl = payload.image_url;
  if (imageFile) {
    imageUrl = await uploadProductImage(imageFile);
  }

  const { data, error } = await supabase
    .from('products')
    .update({
      category_id: payload.category_id || null,
      sku: payload.sku.trim().toUpperCase(),
      name: payload.name.trim(),
      description: payload.description ? payload.description.trim() : null,
      unit: payload.unit ? payload.unit.trim() : 'unité',
      currency: payload.currency === 'CDF' ? 'CDF' : 'USD',
      cost_price: Number(payload.cost_price) || 0,
      selling_price: Number(payload.selling_price) || 0,
      alert_threshold: Number(payload.alert_threshold) || 5,
      image_url: imageUrl,
      is_active: payload.is_active !== false,
    })
    .eq('id', productId)
    .eq('company_id', companyId)
    .select()
    .single();

  if (error) throw new Error('Mise à jour produit impossible : ' + error.message);
  return data;
}