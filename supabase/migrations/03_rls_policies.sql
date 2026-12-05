-- ============================================================================
-- IBMS - INTELLIGENT BUSINESS MANAGEMENT SYSTEM
-- Migration 03 : Activation RLS et politiques de sécurité strictes
-- ============================================================================

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- RÔLES & PERMISSIONS (Lecture authentifiée, écriture interdite côté client)
-- ----------------------------------------------------------------------------
CREATE POLICY roles_select_authenticated ON public.roles
FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY permissions_select_authenticated ON public.permissions
FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY role_permissions_select_authenticated ON public.role_permissions
FOR SELECT TO authenticated USING (TRUE);

-- ----------------------------------------------------------------------------
-- COMPANIES
-- ----------------------------------------------------------------------------
CREATE POLICY companies_select_own ON public.companies
FOR SELECT TO authenticated
USING (id = public.auth_company_id());

CREATE POLICY companies_update_admin ON public.companies
FOR UPDATE TO authenticated
USING (id = public.auth_company_id() AND public.auth_has_permission('settings.manage'))
WITH CHECK (id = public.auth_company_id() AND public.auth_has_permission('settings.manage'));

-- ----------------------------------------------------------------------------
-- PROFILES
-- ----------------------------------------------------------------------------
CREATE POLICY profiles_select_company ON public.profiles
FOR SELECT TO authenticated
USING (id = auth.uid() OR (company_id = public.auth_company_id() AND public.auth_has_permission('users.read')));

CREATE POLICY profiles_update_self_or_admin ON public.profiles
FOR UPDATE TO authenticated
USING (
  id = auth.uid()
  OR (company_id = public.auth_company_id() AND public.auth_has_permission('users.manage'))
)
WITH CHECK (
  id = auth.uid()
  OR (company_id = public.auth_company_id() AND public.auth_has_permission('users.manage'))
);

-- ----------------------------------------------------------------------------
-- EMPLOYEES & ATTENDANCES
-- ----------------------------------------------------------------------------
CREATE POLICY employees_select_company ON public.employees
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('employees.read'));

CREATE POLICY employees_insert_manage ON public.employees
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('employees.manage'));

CREATE POLICY employees_update_manage ON public.employees
FOR UPDATE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('employees.manage'))
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('employees.manage'));

CREATE POLICY employees_delete_admin ON public.employees
FOR DELETE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_role_code() IN ('admin', 'director') AND public.auth_has_permission('employees.manage'));

CREATE POLICY attendances_select_company ON public.attendances
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('employees.read'));

CREATE POLICY attendances_insert_manage ON public.attendances
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('employees.manage'));

CREATE POLICY attendances_update_manage ON public.attendances
FOR UPDATE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('employees.manage'))
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('employees.manage'));

-- ----------------------------------------------------------------------------
-- CUSTOMERS
-- ----------------------------------------------------------------------------
CREATE POLICY customers_select_company ON public.customers
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('customers.read'));

CREATE POLICY customers_insert_manage ON public.customers
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('customers.manage'));

CREATE POLICY customers_update_manage ON public.customers
FOR UPDATE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('customers.manage'))
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('customers.manage'));

CREATE POLICY customers_delete_admin ON public.customers
FOR DELETE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_role_code() IN ('admin', 'director') AND public.auth_has_permission('customers.manage'));

-- ----------------------------------------------------------------------------
-- CATEGORIES, PRODUCTS & STOCK MOVEMENTS
-- ----------------------------------------------------------------------------
CREATE POLICY categories_select_company ON public.categories
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('products.read'));

CREATE POLICY categories_insert_manage ON public.categories
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('products.manage'));

CREATE POLICY categories_update_manage ON public.categories
FOR UPDATE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('products.manage'))
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('products.manage'));

CREATE POLICY products_select_company ON public.products
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('products.read'));

CREATE POLICY products_insert_manage ON public.products
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('products.manage'));

CREATE POLICY products_update_manage ON public.products
FOR UPDATE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('products.manage'))
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('products.manage'));

CREATE POLICY stock_movements_select_company ON public.stock_movements
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('stocks.read'));

-- ----------------------------------------------------------------------------
-- ORDERS & ORDER_ITEMS
-- ----------------------------------------------------------------------------
CREATE POLICY orders_select_company ON public.orders
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('orders.read'));

CREATE POLICY orders_insert_manage ON public.orders
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('orders.manage'));

CREATE POLICY orders_update_manage ON public.orders
FOR UPDATE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('orders.manage'))
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('orders.manage'));

CREATE POLICY order_items_select_company ON public.order_items
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('orders.read'));

CREATE POLICY order_items_insert_manage ON public.order_items
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('orders.manage'));

-- ----------------------------------------------------------------------------
-- SALES & SALE_ITEMS (Création & annulation via fonctions RPC transactionnelles)
-- ----------------------------------------------------------------------------
CREATE POLICY sales_select_company ON public.sales
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('sales.read'));

CREATE POLICY sale_items_select_company ON public.sale_items
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('sales.read'));

-- ----------------------------------------------------------------------------
-- CASH REGISTERS, PAYMENTS & EXPENSES
-- ----------------------------------------------------------------------------
CREATE POLICY cash_registers_select_company ON public.cash_registers
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('finances.read'));

CREATE POLICY cash_registers_insert_manage ON public.cash_registers
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('finances.manage') AND opened_by = auth.uid());

CREATE POLICY payments_select_company ON public.payments
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('finances.read'));

CREATE POLICY payments_insert_manage ON public.payments
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('finances.manage'));

CREATE POLICY expenses_select_company ON public.expenses
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('finances.read'));

CREATE POLICY expenses_insert_manage ON public.expenses
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('finances.manage'));

CREATE POLICY expenses_update_manage ON public.expenses
FOR UPDATE TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('finances.manage') AND is_locked = FALSE)
WITH CHECK (company_id = public.auth_company_id() AND public.auth_has_permission('finances.manage'));

-- ----------------------------------------------------------------------------
-- AUDIT LOGS, NOTIFICATIONS & AI CONVERSATIONS
-- ----------------------------------------------------------------------------
CREATE POLICY audit_logs_select_admin_director ON public.audit_logs
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND public.auth_has_permission('audit.read'));

CREATE POLICY notifications_select_recipient ON public.notifications
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND (recipient_id IS NULL OR recipient_id = auth.uid()));

CREATE POLICY notifications_update_recipient ON public.notifications
FOR UPDATE TO authenticated
USING (company_id = public.auth_company_id() AND (recipient_id IS NULL OR recipient_id = auth.uid()))
WITH CHECK (company_id = public.auth_company_id() AND (recipient_id IS NULL OR recipient_id = auth.uid()));

CREATE POLICY ai_conversations_select_own ON public.ai_conversations
FOR SELECT TO authenticated
USING (company_id = public.auth_company_id() AND user_id = auth.uid() AND public.auth_has_permission('assistant.use'));

CREATE POLICY ai_conversations_insert_own ON public.ai_conversations
FOR INSERT TO authenticated
WITH CHECK (company_id = public.auth_company_id() AND user_id = auth.uid() AND public.auth_has_permission('assistant.use'));