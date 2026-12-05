// ============================================================================
// IBMS - Service de données du Tableau de Bord & Statistiques (Supabase)
// ============================================================================
import { supabase } from '../core/supabaseClient.js';
import { appState } from '../core/state.js';
import { convertCurrency } from '../utils/formatters.js';

/**
 * Récupère les 4 KPIs principaux (EMPLOYÉS, VENTES, PRODUITS, BÉNÉFICES)
 * ainsi que les alertes stock et les dernières ventes réelles.
 */
export async function fetchDashboardSummary() {
  const companyId = appState.company?.id;
  if (!companyId) {
    throw new Error('Entreprise non identifiée dans la session.');
  }

  const baseCurrency = appState.company?.base_currency || 'USD';
  const rate = Number(appState.company?.usd_to_cdf_rate) || 2800;

  // 1. Employés actifs
  const { data: employees, error: empError } = await supabase
    .from('employees')
    .select('id, status')
    .eq('company_id', companyId);

  if (empError) throw new Error('Erreur chargement employés : ' + empError.message);

  const totalEmployees = (employees || []).length;
  const activeEmployees = (employees || []).filter((e) => e.status === 'active').length;

  // 2. Produits & alertes stock bas
  const { data: products, error: prodError } = await supabase
    .from('products')
    .select('id, name, sku, stock_quantity, alert_threshold, unit, is_active')
    .eq('company_id', companyId);

  if (prodError) throw new Error('Erreur chargement produits : ' + prodError.message);

  const activeProductsList = (products || []).filter((p) => p.is_active !== false);
  const totalProducts = activeProductsList.length;
  const lowStockProducts = activeProductsList.filter(
    (p) => Number(p.stock_quantity) <= Number(p.alert_threshold)
  );

  // 3. Ventes (hors annulées / retournées) pour CA et Marge Brute
  const { data: sales, error: salesError } = await supabase
    .from('sales')
    .select('id, invoice_number, total_amount, gross_profit, paid_amount, balance_due, currency, exchange_rate, status, payment_status, created_at, customers(full_name)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (salesError) throw new Error('Erreur chargement ventes : ' + salesError.message);

  const validSales = (sales || []).filter(
    (s) => s.status !== 'cancelled' && s.status !== 'returned'
  );

  let salesRevenueBase = 0;
  let grossProfitBase = 0;

  for (const sale of validSales) {
    const saleCur = sale.currency || baseCurrency;
    const saleRate = Number(sale.exchange_rate) || rate;
    salesRevenueBase += convertCurrency(sale.total_amount, saleCur, baseCurrency, saleRate);
    grossProfitBase += convertCurrency(sale.gross_profit, saleCur, baseCurrency, saleRate);
  }

  // 4. Dépenses approuvées pour calcul du Bénéfice Net réel
  const { data: expenses, error: expError } = await supabase
    .from('expenses')
    .select('amount, amount_in_base_currency, currency, exchange_rate, status')
    .eq('company_id', companyId)
    .eq('status', 'approved');

  if (expError) throw new Error('Erreur chargement dépenses : ' + expError.message);

  let approvedExpensesBase = 0;
  for (const exp of expenses || []) {
    if (exp.amount_in_base_currency !== null && exp.amount_in_base_currency !== undefined) {
      approvedExpensesBase += Number(exp.amount_in_base_currency) || 0;
    } else {
      approvedExpensesBase += convertCurrency(
        exp.amount,
        exp.currency || baseCurrency,
        baseCurrency,
        exp.exchange_rate || rate
      );
    }
  }

  const netProfitBase = grossProfitBase - approvedExpensesBase;

  return {
    kpis: {
      employees: {
        total: totalEmployees,
        active: activeEmployees,
      },
      sales: {
        count: validSales.length,
        revenueBase: salesRevenueBase,
      },
      products: {
        total: totalProducts,
        lowStockCount: lowStockProducts.length,
      },
      profit: {
        grossProfitBase,
        approvedExpensesBase,
        netProfitBase,
      },
    },
    lowStockProducts: lowStockProducts.slice(0, 6),
    recentSales: (sales || []).slice(0, 6),
  };
}

/**
 * Récupère les séries de données agrégées pour la page Statistiques (Chart.js)
 */
export async function fetchStatisticsSeries() {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const baseCurrency = appState.company?.base_currency || 'USD';
  const rate = Number(appState.company?.usd_to_cdf_rate) || 2800;

  const [{ data: sales }, { data: expenses }, { data: products }, { data: categories }] =
    await Promise.all([
      supabase
        .from('sales')
        .select('total_amount, gross_profit, currency, exchange_rate, status, created_at')
        .eq('company_id', companyId),
      supabase
        .from('expenses')
        .select('amount, amount_in_base_currency, currency, exchange_rate, status, expense_date')
        .eq('company_id', companyId)
        .eq('status', 'approved'),
      supabase
        .from('products')
        .select('id, name, stock_quantity, category_id, is_active')
        .eq('company_id', companyId),
      supabase
        .from('categories')
        .select('id, name')
        .eq('company_id', companyId),
    ]);

  // Regroupement mensuel (6 derniers mois)
  const monthsMap = new Map();
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
    monthsMap.set(key, { label, sales: 0, expenses: 0, profit: 0 });
  }

  for (const s of sales || []) {
    if (s.status === 'cancelled' || s.status === 'returned') continue;
    const dt = new Date(s.created_at);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    if (monthsMap.has(key)) {
      const entry = monthsMap.get(key);
      const rev = convertCurrency(s.total_amount, s.currency || baseCurrency, baseCurrency, s.exchange_rate || rate);
      const gp = convertCurrency(s.gross_profit, s.currency || baseCurrency, baseCurrency, s.exchange_rate || rate);
      entry.sales += rev;
      entry.profit += gp;
    }
  }

  for (const ex of expenses || []) {
    const dt = new Date(ex.expense_date);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    if (monthsMap.has(key)) {
      const entry = monthsMap.get(key);
      const amt =
        ex.amount_in_base_currency !== null && ex.amount_in_base_currency !== undefined
          ? Number(ex.amount_in_base_currency)
          : convertCurrency(ex.amount, ex.currency || baseCurrency, baseCurrency, ex.exchange_rate || rate);
      entry.expenses += amt;
      entry.profit -= amt;
    }
  }

  const monthlySeries = Array.from(monthsMap.values());

  // Répartition du stock par catégorie
  const catNameById = new Map((categories || []).map((c) => [c.id, c.name]));
  const stockByCatMap = new Map();

  for (const p of products || []) {
    if (p.is_active === false) continue;
    const catLabel = (p.category_id && catNameById.get(p.category_id)) || 'Non catégorisé';
    const current = stockByCatMap.get(catLabel) || 0;
    stockByCatMap.set(catLabel, current + (Number(p.stock_quantity) || 0));
  }

  return {
    monthlySeries,
    stockByCategory: {
      labels: Array.from(stockByCatMap.keys()),
      values: Array.from(stockByCatMap.values()),
    },
  };
}