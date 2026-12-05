-- ============================================================================
-- IBMS - INTELLIGENT BUSINESS MANAGEMENT SYSTEM
-- Migration 02 : Fonctions helpers RLS, transactions atomiques, verrouillage & audit
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. FONCTIONS HELPERS D'IDENTITÉ, RÔLE ET PERMISSION
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_company_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT company_id FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.auth_role_code()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.code
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid() AND p.is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.auth_has_permission(perm_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.role_permissions rp ON rp.role_id = p.role_id
    JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE p.id = auth.uid()
      AND p.is_active = TRUE
      AND perm.code = perm_code
  );
$$;

-- Helper de conversion monétaire interne vers la devise de base de l'entreprise
CREATE OR REPLACE FUNCTION public.convert_to_base_currency(
  p_amount NUMERIC,
  p_currency TEXT,
  p_base_currency TEXT,
  p_rate NUMERIC
)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p_rate IS NULL OR p_rate <= 0 THEN
    RAISE EXCEPTION 'Taux de change invalide';
  END IF;

  IF p_currency = p_base_currency THEN
    RETURN ROUND(p_amount, 2);
  ELSIF p_base_currency = 'USD' AND p_currency = 'CDF' THEN
    RETURN ROUND(p_amount / p_rate, 2);
  ELSIF p_base_currency = 'CDF' AND p_currency = 'USD' THEN
    RETURN ROUND(p_amount * p_rate, 2);
  ELSE
    RAISE EXCEPTION 'Combinaison de devises non supportée : % -> %', p_currency, p_base_currency;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. JOURNALISATION D'AUDIT AUTOMATIQUE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_audit_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id UUID;
  v_record_id TEXT;
  v_actor_role TEXT;
BEGIN
  v_actor_role := public.auth_role_code();

  IF TG_OP = 'INSERT' THEN
    v_company_id := COALESCE(
      CASE WHEN TG_TABLE_NAME = 'companies' THEN NEW.id ELSE (to_jsonb(NEW)->>'company_id')::UUID END,
      public.auth_company_id()
    );
    v_record_id := COALESCE(to_jsonb(NEW)->>'id', '');
    INSERT INTO public.audit_logs (company_id, actor_id, actor_role, action, table_name, record_id, old_data, new_data)
    VALUES (v_company_id, auth.uid(), v_actor_role, 'INSERT', TG_TABLE_NAME, v_record_id, NULL, to_jsonb(NEW));
    RETURN NEW;

  ELSIF TG_OP = 'UPDATE' THEN
    v_company_id := COALESCE(
      CASE WHEN TG_TABLE_NAME = 'companies' THEN NEW.id ELSE (to_jsonb(NEW)->>'company_id')::UUID END,
      public.auth_company_id()
    );
    v_record_id := COALESCE(to_jsonb(NEW)->>'id', '');
    INSERT INTO public.audit_logs (company_id, actor_id, actor_role, action, table_name, record_id, old_data, new_data)
    VALUES (v_company_id, auth.uid(), v_actor_role, 'UPDATE', TG_TABLE_NAME, v_record_id, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;

  ELSIF TG_OP = 'DELETE' THEN
    v_company_id := COALESCE(
      CASE WHEN TG_TABLE_NAME = 'companies' THEN OLD.id ELSE (to_jsonb(OLD)->>'company_id')::UUID END,
      public.auth_company_id()
    );
    v_record_id := COALESCE(to_jsonb(OLD)->>'id', '');
    INSERT INTO public.audit_logs (company_id, actor_id, actor_role, action, table_name, record_id, old_data, new_data)
    VALUES (v_company_id, auth.uid(), v_actor_role, 'DELETE', TG_TABLE_NAME, v_record_id, to_jsonb(OLD), NULL);
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

-- Attachement des triggers d'audit sur tables critiques
DROP TRIGGER IF EXISTS trg_audit_products ON public.products;
CREATE TRIGGER trg_audit_products AFTER INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS trg_audit_stock_movements ON public.stock_movements;
CREATE TRIGGER trg_audit_stock_movements AFTER INSERT ON public.stock_movements
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS trg_audit_sales ON public.sales;
CREATE TRIGGER trg_audit_sales AFTER INSERT OR UPDATE OR DELETE ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS trg_audit_payments ON public.payments;
CREATE TRIGGER trg_audit_payments AFTER INSERT OR UPDATE OR DELETE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS trg_audit_expenses ON public.expenses;
CREATE TRIGGER trg_audit_expenses AFTER INSERT OR UPDATE OR DELETE ON public.expenses
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_audit_expenses_log ON public.expenses;
CREATE TRIGGER trg_audit_expenses_log AFTER INSERT OR UPDATE OR DELETE ON public.expenses
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS trg_audit_profiles ON public.profiles;
CREATE TRIGGER trg_audit_profiles AFTER INSERT OR UPDATE OR DELETE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

DROP TRIGGER IF EXISTS trg_audit_cash_registers ON public.cash_registers;
CREATE TRIGGER trg_audit_cash_registers AFTER INSERT OR UPDATE ON public.cash_registers
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_trigger();

-- ----------------------------------------------------------------------------
-- 3. PROTECTION DES ÉCRITURES FINANCIÈRES CLÔTURÉES / VERROUILLÉES
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_locked_financials()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'sales' THEN
    IF OLD.is_locked = TRUE AND (
      NEW.subtotal IS DISTINCT FROM OLD.subtotal OR
      NEW.discount_amount IS DISTINCT FROM OLD.discount_amount OR
      NEW.total_amount IS DISTINCT FROM OLD.total_amount OR
      NEW.total_cost IS DISTINCT FROM OLD.total_cost OR
      NEW.gross_profit IS DISTINCT FROM OLD.gross_profit
    ) THEN
      RAISE EXCEPTION 'Impossible de modifier silencieusement une vente clôturée/verrouillée.';
    END IF;

  ELSIF TG_TABLE_NAME IN ('payments', 'expenses') THEN
    IF OLD.is_locked = TRUE THEN
      RAISE EXCEPTION 'Écriture financière verrouillée : modification interdite après clôture.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_sales_locked ON public.sales;
CREATE TRIGGER trg_guard_sales_locked BEFORE UPDATE ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.fn_guard_locked_financials();

DROP TRIGGER IF EXISTS trg_guard_payments_locked ON public.payments;
CREATE TRIGGER trg_guard_payments_locked BEFORE UPDATE OR DELETE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.fn_guard_locked_financials();

DROP TRIGGER IF EXISTS trg_guard_expenses_locked ON public.expenses;
CREATE TRIGGER trg_guard_expenses_locked BEFORE UPDATE OR DELETE ON public.expenses
FOR EACH ROW EXECUTE FUNCTION public.fn_guard_locked_financials();

-- ----------------------------------------------------------------------------
-- 4. MOUVEMENT DE STOCK MANUEL / AJUSTEMENT / ENTRÉE / SORTIE (TRANSACTIONNEL)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_stock_movement(
  p_product_id UUID,
  p_movement_type TEXT,
  p_quantity NUMERIC,
  p_reason TEXT DEFAULT NULL,
  p_reference_type TEXT DEFAULT 'manual',
  p_reference_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id UUID;
  v_product RECORD;
  v_delta NUMERIC(14, 3);
  v_before NUMERIC(14, 3);
  v_after NUMERIC(14, 3);
  v_movement_id UUID;
BEGIN
  v_company_id := public.auth_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non rattaché à une entreprise active.';
  END IF;

  IF NOT public.auth_has_permission('stocks.manage') THEN
    RAISE EXCEPTION 'Permission refusée : stocks.manage requis.';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'La quantité doit être strictement supérieure à 0.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produit introuvable dans votre entreprise.';
  END IF;

  v_before := v_product.stock_quantity;

  IF p_movement_type IN ('in', 'initial', 'return') THEN
    v_delta := p_quantity;
  ELSIF p_movement_type = 'out' THEN
    v_delta := -p_quantity;
  ELSIF p_movement_type = 'adjustment' THEN
    -- Ici p_quantity représente le NOUVEAU stock cible si p_reason commence par 'SET:' sinon delta positif/négatif via signe
    RAISE EXCEPTION 'Utilisez record_stock_adjustment pour un ajustement de stock cible.';
  ELSE
    RAISE EXCEPTION 'Type de mouvement invalide : %', p_movement_type;
  END IF;

  v_after := v_before + v_delta;
  IF v_after < 0 THEN
    RAISE EXCEPTION 'Stock insuffisant pour % (disponible : %, demandé : %)', v_product.name, v_before, ABS(v_delta);
  END IF;

  UPDATE public.products
  SET stock_quantity = v_after
  WHERE id = v_product.id;

  INSERT INTO public.stock_movements (
    company_id, product_id, movement_type, quantity_delta,
    stock_before, stock_after, unit_cost, reference_type, reference_id, reason, created_by
  )
  VALUES (
    v_company_id, v_product.id, p_movement_type, v_delta,
    v_before, v_after, v_product.cost_price, p_reference_type, p_reference_id, p_reason, auth.uid()
  )
  RETURNING id INTO v_movement_id;

  -- Alerte stock bas si franchissement du seuil
  IF v_after <= v_product.alert_threshold THEN
    INSERT INTO public.notifications (company_id, title, message, level, module)
    VALUES (
      v_company_id,
      'Alerte stock bas : ' || v_product.name,
      format('Le stock de %s (%s) est tombé à %s %s (seuil : %s).', v_product.name, v_product.sku, v_after, v_product.unit, v_product.alert_threshold),
      'warning',
      'stocks'
    );
  END IF;

  RETURN jsonb_build_object(
    'movement_id', v_movement_id,
    'product_id', v_product.id,
    'stock_before', v_before,
    'stock_after', v_after
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_stock_adjustment(
  p_product_id UUID,
  p_new_quantity NUMERIC,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id UUID;
  v_product RECORD;
  v_delta NUMERIC(14, 3);
  v_before NUMERIC(14, 3);
  v_movement_id UUID;
BEGIN
  v_company_id := public.auth_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non authentifié ou sans entreprise.';
  END IF;

  IF NOT public.auth_has_permission('stocks.manage') THEN
    RAISE EXCEPTION 'Permission refusée : stocks.manage requis.';
  END IF;

  IF p_new_quantity IS NULL OR p_new_quantity < 0 THEN
    RAISE EXCEPTION 'La nouvelle quantité de stock ne peut pas être négative.';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Un motif d''ajustement (au moins 3 caractères) est obligatoire.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produit introuvable.';
  END IF;

  v_before := v_product.stock_quantity;
  v_delta := p_new_quantity - v_before;

  IF v_delta = 0 THEN
    RAISE EXCEPTION 'Aucune différence détectée entre le stock actuel et la nouvelle quantité.';
  END IF;

  UPDATE public.products
  SET stock_quantity = p_new_quantity
  WHERE id = v_product.id;

  INSERT INTO public.stock_movements (
    company_id, product_id, movement_type, quantity_delta,
    stock_before, stock_after, unit_cost, reference_type, reason, created_by
  )
  VALUES (
    v_company_id, v_product.id, 'adjustment', v_delta,
    v_before, p_new_quantity, v_product.cost_price, 'manual_adjustment', trim(p_reason), auth.uid()
  )
  RETURNING id INTO v_movement_id;

  RETURN jsonb_build_object(
    'movement_id', v_movement_id,
    'stock_before', v_before,
    'stock_after', p_new_quantity,
    'quantity_delta', v_delta
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. TRANSACTION ATOMIQUE DE VENTE (VÉRIFICATION STOCK + DÉCRÉMENT + PAIEMENT)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_sale(
  p_customer_id UUID,
  p_items JSONB, -- [{"product_id": "uuid", "quantity": 2, "unit_price": 15.00}]
  p_discount_amount NUMERIC DEFAULT 0,
  p_currency TEXT DEFAULT 'USD',
  p_exchange_rate NUMERIC DEFAULT NULL,
  p_paid_amount NUMERIC DEFAULT 0,
  p_payment_method TEXT DEFAULT 'cash',
  p_payment_reference TEXT DEFAULT NULL,
  p_order_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id UUID;
  v_company RECORD;
  v_rate NUMERIC(14, 4);
  v_item JSONB;
  v_product_id UUID;
  v_qty NUMERIC(14, 3);
  v_unit_price NUMERIC(14, 4);
  v_product RECORD;
  v_subtotal NUMERIC(14, 2) := 0;
  v_total_cost NUMERIC(14, 2) := 0;
  v_total_amount NUMERIC(14, 2) := 0;
  v_gross_profit NUMERIC(14, 2) := 0;
  v_balance_due NUMERIC(14, 2) := 0;
  v_payment_status TEXT := 'unpaid';
  v_sale_id UUID;
  v_invoice_number TEXT;
  v_line_total NUMERIC(14, 2);
  v_line_cost NUMERIC(14, 2);
  v_line_profit NUMERIC(14, 2);
  v_stock_before NUMERIC(14, 3);
  v_stock_after NUMERIC(14, 3);
  v_open_register_id UUID;
  v_paid_in_base NUMERIC(14, 2);
BEGIN
  v_company_id := public.auth_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non authentifié ou sans entreprise.';
  END IF;

  IF NOT public.auth_has_permission('sales.create') THEN
    RAISE EXCEPTION 'Permission refusée : sales.create requis.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'La vente doit contenir au moins un article.';
  END IF;

  IF p_currency NOT IN ('USD', 'CDF') THEN
    RAISE EXCEPTION 'Devise non valide : %', p_currency;
  END IF;

  SELECT * INTO v_company FROM public.companies WHERE id = v_company_id;
  v_rate := COALESCE(p_exchange_rate, v_company.usd_to_cdf_rate, 2800.0000);
  IF v_rate <= 0 THEN
    RAISE EXCEPTION 'Taux de change invalide.';
  END IF;

  -- Calcul préalable et verrouillage pessimiste des produits pour éviter les ventes concurrentes
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_qty := (v_item->>'quantity')::NUMERIC;
    v_unit_price := COALESCE((v_item->>'unit_price')::NUMERIC, -1);

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantité invalide pour le produit %.', v_product_id;
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_product_id AND company_id = v_company_id AND is_active = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produit % introuvable ou inactif.', v_product_id;
    END IF;

    IF v_product.stock_quantity < v_qty THEN
      RAISE EXCEPTION 'Stock insuffisant pour "%". Disponible : %, Demandé : %',
        v_product.name, v_product.stock_quantity, v_qty;
    END IF;

    IF v_unit_price < 0 THEN
      v_unit_price := v_product.selling_price;
    END IF;

    v_line_total := ROUND(v_qty * v_unit_price, 2);
    v_line_cost := ROUND(v_qty * v_product.cost_price, 2);

    v_subtotal := v_subtotal + v_line_total;
    v_total_cost := v_total_cost + v_line_cost;
  END LOOP;

  IF COALESCE(p_discount_amount, 0) < 0 OR COALESCE(p_discount_amount, 0) > v_subtotal THEN
    RAISE EXCEPTION 'Remise invalide (doit être comprise entre 0 et le sous-total %).', v_subtotal;
  END IF;

  v_total_amount := ROUND(v_subtotal - COALESCE(p_discount_amount, 0), 2);
  v_gross_profit := ROUND(v_total_amount - v_total_cost, 2);

  IF COALESCE(p_paid_amount, 0) < 0 OR COALESCE(p_paid_amount, 0) > v_total_amount THEN
    RAISE EXCEPTION 'Montant payé invalide (doit être entre 0 et %).', v_total_amount;
  END IF;

  v_balance_due := ROUND(v_total_amount - COALESCE(p_paid_amount, 0), 2);

  IF COALESCE(p_paid_amount, 0) = 0 THEN
    v_payment_status := 'unpaid';
  ELSIF v_balance_due = 0 THEN
    v_payment_status := 'paid';
  ELSE
    v_payment_status := 'partial';
  END IF;

  -- Génération numéro de facture unique par entreprise
  v_invoice_number := 'INV-' || to_char(NOW(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::TEXT, 1, 6));

  -- Caisse ouverte correspondante (optionnelle)
  SELECT id INTO v_open_register_id
  FROM public.cash_registers
  WHERE company_id = v_company_id AND currency = p_currency AND status = 'open'
  ORDER BY opened_at DESC
  LIMIT 1;

  INSERT INTO public.sales (
    company_id, customer_id, order_id, cash_register_id, invoice_number,
    currency, exchange_rate, subtotal, discount_amount, total_amount,
    total_cost, gross_profit, paid_amount, balance_due, payment_status,
    status, created_by
  )
  VALUES (
    v_company_id, p_customer_id, p_order_id, v_open_register_id, v_invoice_number,
    p_currency, v_rate, v_subtotal, COALESCE(p_discount_amount, 0), v_total_amount,
    v_total_cost, v_gross_profit, COALESCE(p_paid_amount, 0), v_balance_due, v_payment_status,
    'completed', auth.uid()
  )
  RETURNING id INTO v_sale_id;

  -- Insertion des lignes de vente, décrément du stock et traçage des mouvements
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_qty := (v_item->>'quantity')::NUMERIC;
    v_unit_price := COALESCE((v_item->>'unit_price')::NUMERIC, -1);

    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_product_id AND company_id = v_company_id;

    IF v_unit_price < 0 THEN
      v_unit_price := v_product.selling_price;
    END IF;

    v_line_total := ROUND(v_qty * v_unit_price, 2);
    v_line_cost := ROUND(v_qty * v_product.cost_price, 2);
    v_line_profit := ROUND(v_line_total - v_line_cost, 2);

    INSERT INTO public.sale_items (
      company_id, sale_id, product_id, quantity, unit_price, unit_cost,
      line_total, line_cost, line_profit
    )
    VALUES (
      v_company_id, v_sale_id, v_product_id, v_qty, v_unit_price, v_product.cost_price,
      v_line_total, v_line_cost, v_line_profit
    );

    v_stock_before := v_product.stock_quantity;
    v_stock_after := v_stock_before - v_qty;

    UPDATE public.products
    SET stock_quantity = v_stock_after
    WHERE id = v_product_id;

    INSERT INTO public.stock_movements (
      company_id, product_id, movement_type, quantity_delta,
      stock_before, stock_after, unit_cost, reference_type, reference_id,
      reason, created_by
    )
    VALUES (
      v_company_id, v_product_id, 'sale', -v_qty,
      v_stock_before, v_stock_after, v_product.cost_price, 'sale', v_sale_id,
      'Vente ' || v_invoice_number, auth.uid()
    );

    IF v_stock_after <= v_product.alert_threshold THEN
      INSERT INTO public.notifications (company_id, title, message, level, module)
      VALUES (
        v_company_id,
        'Stock critique : ' || v_product.name,
        format('Après la vente %s, le stock de %s est à %s %s (seuil : %s).', v_invoice_number, v_product.name, v_stock_after, v_product.unit, v_product.alert_threshold),
        'warning',
        'stocks'
      );
    END IF;
  END LOOP;

  -- Enregistrement du paiement initial si > 0
  IF COALESCE(p_paid_amount, 0) > 0 THEN
    v_paid_in_base := public.convert_to_base_currency(p_paid_amount, p_currency, v_company.base_currency, v_rate);

    INSERT INTO public.payments (
      company_id, sale_id, customer_id, cash_register_id, payment_type,
      payment_method, currency, exchange_rate, amount, amount_in_base_currency,
      reference_code, received_by
    )
    VALUES (
      v_company_id, v_sale_id, p_customer_id, v_open_register_id, 'sale_payment',
      COALESCE(p_payment_method, 'cash'), p_currency, v_rate, p_paid_amount, v_paid_in_base,
      p_payment_reference, auth.uid()
    );
  END IF;

  -- Mise à jour du solde dû client si applicable
  IF p_customer_id IS NOT NULL AND v_balance_due > 0 THEN
    UPDATE public.customers
    SET balance_due = balance_due + public.convert_to_base_currency(v_balance_due, p_currency, v_company.base_currency, v_rate)
    WHERE id = p_customer_id AND company_id = v_company_id;
  END IF;

  -- Si issue d'une commande, marquer la commande comme convertie
  IF p_order_id IS NOT NULL THEN
    UPDATE public.orders
    SET status = 'converted'
    WHERE id = p_order_id AND company_id = v_company_id;
  END IF;

  RETURN jsonb_build_object(
    'sale_id', v_sale_id,
    'invoice_number', v_invoice_number,
    'total_amount', v_total_amount,
    'paid_amount', COALESCE(p_paid_amount, 0),
    'balance_due', v_balance_due,
    'gross_profit', v_gross_profit
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. ANNULATION OU RETOUR DE VENTE AVEC MOUVEMENTS DE STOCK INVERSES
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_or_return_sale(
  p_sale_id UUID,
  p_action TEXT, -- 'cancel' ou 'return_full'
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id UUID;
  v_company RECORD;
  v_sale RECORD;
  v_item RECORD;
  v_product RECORD;
  v_before NUMERIC(14, 3);
  v_after NUMERIC(14, 3);
  v_movement_type TEXT;
  v_refund_in_base NUMERIC(14, 2);
BEGIN
  v_company_id := public.auth_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non authentifié ou sans entreprise.';
  END IF;

  IF NOT public.auth_has_permission('sales.cancel') THEN
    RAISE EXCEPTION 'Permission refusée : sales.cancel requis.';
  END IF;

  IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Un motif d''annulation ou de retour est obligatoire.';
  END IF;

  IF p_action NOT IN ('cancel', 'return_full') THEN
    RAISE EXCEPTION 'Action invalide : %', p_action;
  END IF;

  SELECT * INTO v_sale
  FROM public.sales
  WHERE id = p_sale_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vente introuvable.';
  END IF;

  IF v_sale.is_locked = TRUE THEN
    RAISE EXCEPTION 'Impossible d''annuler une vente déjà clôturée/verrouillée.';
  END IF;

  IF v_sale.status IN ('cancelled', 'returned') THEN
    RAISE EXCEPTION 'Cette vente est déjà annulée ou retournée.';
  END IF;

  SELECT * INTO v_company FROM public.companies WHERE id = v_company_id;
  v_movement_type := CASE WHEN p_action = 'cancel' THEN 'cancellation' ELSE 'return' END;

  -- Restauration des quantités en stock avec mouvement inverse tracé
  FOR v_item IN
    SELECT * FROM public.sale_items WHERE sale_id = v_sale.id AND company_id = v_company_id
  LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_item.product_id AND company_id = v_company_id
    FOR UPDATE;

    v_before := v_product.stock_quantity;
    v_after := v_before + v_item.quantity;

    UPDATE public.products
    SET stock_quantity = v_after
    WHERE id = v_product.id;

    INSERT INTO public.stock_movements (
      company_id, product_id, movement_type, quantity_delta,
      stock_before, stock_after, unit_cost, reference_type, reference_id,
      reason, created_by
    )
    VALUES (
      v_company_id, v_product.id, v_movement_type, v_item.quantity,
      v_before, v_after, v_item.unit_cost, 'sale', v_sale.id,
      format('%s vente %s : %s', upper(v_movement_type), v_sale.invoice_number, trim(p_reason)),
      auth.uid()
    );

    UPDATE public.sale_items
    SET returned_quantity = quantity
    WHERE id = v_item.id;
  END LOOP;

  -- Enregistrement d'un remboursement si un montant avait été encaissé
  IF v_sale.paid_amount > 0 THEN
    v_refund_in_base := public.convert_to_base_currency(v_sale.paid_amount, v_sale.currency, v_company.base_currency, v_sale.exchange_rate);

    INSERT INTO public.payments (
      company_id, sale_id, customer_id, cash_register_id, payment_type,
      payment_method, currency, exchange_rate, amount, amount_in_base_currency,
      notes, received_by
    )
    VALUES (
      v_company_id, v_sale.id, v_sale.customer_id, v_sale.cash_register_id, 'refund',
      'cash', v_sale.currency, v_sale.exchange_rate, v_sale.paid_amount, v_refund_in_base,
      'Remboursement ' || v_sale.invoice_number || ' : ' || trim(p_reason),
      auth.uid()
    );
  END IF;

  -- Ajustement du solde client si créance existante
  IF v_sale.customer_id IS NOT NULL AND v_sale.balance_due > 0 THEN
    UPDATE public.customers
    SET balance_due = GREATEST(0, balance_due - public.convert_to_base_currency(v_sale.balance_due, v_sale.currency, v_company.base_currency, v_sale.exchange_rate))
    WHERE id = v_sale.customer_id AND company_id = v_company_id;
  END IF;

  UPDATE public.sales
  SET
    status = CASE WHEN p_action = 'cancel' THEN 'cancelled' ELSE 'returned' END,
    payment_status = CASE WHEN v_sale.paid_amount > 0 THEN 'refunded' ELSE v_sale.payment_status END,
    balance_due = 0,
    cancellation_reason = trim(p_reason),
    cancelled_by = auth.uid(),
    cancelled_at = NOW()
  WHERE id = v_sale.id;

  RETURN jsonb_build_object(
    'sale_id', v_sale.id,
    'invoice_number', v_sale.invoice_number,
    'new_status', CASE WHEN p_action = 'cancel' THEN 'cancelled' ELSE 'returned' END
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. CLÔTURE DE CAISSE ET VERROUILLAGE DES ÉCRITURES ASSOCIÉES
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.close_cash_register(
  p_register_id UUID,
  p_actual_closing_balance NUMERIC,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id UUID;
  v_reg RECORD;
  v_inflows NUMERIC(14, 2) := 0;
  v_refunds NUMERIC(14, 2) := 0;
  v_outflows NUMERIC(14, 2) := 0;
  v_expected NUMERIC(14, 2);
  v_discrepancy NUMERIC(14, 2);
BEGIN
  v_company_id := public.auth_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non authentifié ou sans entreprise.';
  END IF;

  IF NOT public.auth_has_permission('finances.manage') THEN
    RAISE EXCEPTION 'Permission refusée : finances.manage requis.';
  END IF;

  IF p_actual_closing_balance IS NULL OR p_actual_closing_balance < 0 THEN
    RAISE EXCEPTION 'Le solde réel de clôture doit être positif ou nul.';
  END IF;

  SELECT * INTO v_reg
  FROM public.cash_registers
  WHERE id = p_register_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Caisse introuvable.';
  END IF;

  IF v_reg.status = 'closed' THEN
    RAISE EXCEPTION 'Cette caisse est déjà clôturée.';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_inflows
  FROM public.payments
  WHERE cash_register_id = v_reg.id AND company_id = v_company_id AND payment_type IN ('sale_payment', 'advance');

  SELECT COALESCE(SUM(amount), 0) INTO v_refunds
  FROM public.payments
  WHERE cash_register_id = v_reg.id AND company_id = v_company_id AND payment_type = 'refund';

  SELECT COALESCE(SUM(amount), 0) INTO v_outflows
  FROM public.expenses
  WHERE cash_register_id = v_reg.id AND company_id = v_company_id AND status = 'approved';

  v_expected := ROUND(v_reg.opening_balance + v_inflows - v_refunds - v_outflows, 2);
  v_discrepancy := ROUND(p_actual_closing_balance - v_expected, 2);

  UPDATE public.cash_registers
  SET
    expected_closing_balance = v_expected,
    actual_closing_balance = ROUND(p_actual_closing_balance, 2),
    discrepancy = v_discrepancy,
    status = 'closed',
    closed_by = auth.uid(),
    closed_at = NOW(),
    notes = COALESCE(p_notes, notes)
  WHERE id = v_reg.id;

  -- Verrouillage des paiements, dépenses et ventes rattachés à cette caisse
  UPDATE public.payments SET is_locked = TRUE WHERE cash_register_id = v_reg.id AND company_id = v_company_id;
  UPDATE public.expenses SET is_locked = TRUE WHERE cash_register_id = v_reg.id AND company_id = v_company_id;
  UPDATE public.sales SET is_locked = TRUE WHERE cash_register_id = v_reg.id AND company_id = v_company_id;

  RETURN jsonb_build_object(
    'register_id', v_reg.id,
    'opening_balance', v_reg.opening_balance,
    'expected_closing_balance', v_expected,
    'actual_closing_balance', ROUND(p_actual_closing_balance, 2),
    'discrepancy', v_discrepancy,
    'status', 'closed'
  );
END;
$$;