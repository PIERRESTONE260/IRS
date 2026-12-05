-- ============================================================================
-- IBMS - INTELLIGENT BUSINESS MANAGEMENT SYSTEM
-- Migration 04 : Rôles, permissions et matrice role_permissions
-- ============================================================================

INSERT INTO public.roles (code, label, description, hierarchy_level)
VALUES
  ('admin', 'Administrateur', 'Accès complet à la configuration, aux utilisateurs, rôles, audit et opérations.', 100),
  ('director', 'Directeur', 'Pilotage global, finances, rapports, validations, employés, stocks et ventes.', 80),
  ('accountant', 'Comptable', 'Gestion financière, caisse, encaissements, dépenses, bénéfices et rapports comptables.', 60),
  ('employee', 'Employé', 'Opérations courantes : ventes, commandes, clients, consultation catalogue et présences.', 20)
ON CONFLICT (code) DO UPDATE
SET
  label = EXCLUDED.label,
  description = EXCLUDED.description,
  hierarchy_level = EXCLUDED.hierarchy_level;

INSERT INTO public.permissions (code, module, description)
VALUES
  ('dashboard.read', 'dashboard', 'Consulter le tableau de bord et les statistiques'),
  ('users.read', 'users', 'Consulter la liste des utilisateurs et rôles'),
  ('users.manage', 'users', 'Créer, modifier ou désactiver des utilisateurs et rôles'),
  ('employees.read', 'employees', 'Consulter les employés et présences'),
  ('employees.manage', 'employees', 'Gérer les fiches employés et pointer les présences'),
  ('customers.read', 'customers', 'Consulter les clients'),
  ('customers.manage', 'customers', 'Créer et modifier les clients'),
  ('products.read', 'products', 'Consulter les catégories et produits'),
  ('products.manage', 'products', 'Créer et modifier les catégories et produits'),
  ('stocks.read', 'stocks', 'Consulter les niveaux et mouvements de stock'),
  ('stocks.manage', 'stocks', 'Enregistrer des entrées, sorties et ajustements de stock'),
  ('sales.read', 'sales', 'Consulter les ventes et détails de vente'),
  ('sales.create', 'sales', 'Enregistrer une vente'),
  ('sales.cancel', 'sales', 'Annuler une vente ou enregistrer un retour'),
  ('orders.read', 'orders', 'Consulter les commandes'),
  ('orders.manage', 'orders', 'Créer, mettre à jour et convertir les commandes'),
  ('finances.read', 'finances', 'Consulter recettes, dépenses, paiements, bénéfices et caisse'),
  ('finances.manage', 'finances', 'Enregistrer encaissements, dépenses et clôturer la caisse'),
  ('reports.export', 'reports', 'Générer et exporter les rapports PDF'),
  ('assistant.use', 'assistant', 'Utiliser le Smart Assistant IA vocal et textuel'),
  ('settings.manage', 'settings', 'Modifier les paramètres de l''entreprise et devises'),
  ('audit.read', 'audit', 'Consulter le journal d''audit')
ON CONFLICT (code) DO UPDATE
SET
  module = EXCLUDED.module,
  description = EXCLUDED.description;

-- Attribution des permissions par rôle
WITH role_map AS (
  SELECT id, code FROM public.roles
),
perm_map AS (
  SELECT id, code FROM public.permissions
),
desired_grants AS (
  -- ADMIN : toutes les permissions
  SELECT r.id AS role_id, p.id AS permission_id
  FROM role_map r CROSS JOIN perm_map p WHERE r.code = 'admin'

  UNION ALL
  -- DIRECTOR : tout sauf gestion bas-niveau des utilisateurs système si réservée admin
  SELECT r.id, p.id
  FROM role_map r JOIN perm_map p ON p.code IN (
    'dashboard.read', 'users.read', 'employees.read', 'employees.manage',
    'customers.read', 'customers.manage', 'products.read', 'products.manage',
    'stocks.read', 'stocks.manage', 'sales.read', 'sales.create', 'sales.cancel',
    'orders.read', 'orders.manage', 'finances.read', 'finances.manage',
    'reports.export', 'assistant.use', 'settings.manage', 'audit.read'
  )
  WHERE r.code = 'director'

  UNION ALL
  -- ACCOUNTANT : finances, caisse, ventes (lecture/annulation contrôlée), rapports, tableau de bord
  SELECT r.id, p.id
  FROM role_map r JOIN perm_map p ON p.code IN (
    'dashboard.read', 'customers.read', 'products.read', 'stocks.read',
    'sales.read', 'sales.cancel', 'orders.read', 'finances.read',
    'finances.manage', 'reports.export', 'assistant.use'
  )
  WHERE r.code = 'accountant'

  UNION ALL
  -- EMPLOYEE : opérations courantes (ventes, commandes, clients, consultation produits/stocks, assistant)
  SELECT r.id, p.id
  FROM role_map r JOIN perm_map p ON p.code IN (
    'dashboard.read', 'customers.read', 'customers.manage', 'products.read',
    'stocks.read', 'sales.read', 'sales.create', 'orders.read',
    'orders.manage', 'assistant.use'
  )
  WHERE r.code = 'employee'
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT role_id, permission_id FROM desired_grants
ON CONFLICT (role_id, permission_id) DO NOTHING;