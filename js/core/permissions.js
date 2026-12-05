// ============================================================================
// IBMS - Contrôle d'accès RBAC côté interface
// ============================================================================
import { appState } from './state.js';

export function hasPermission(permissionCode) {
  if (!permissionCode) return true;
  if (appState.role?.code === 'admin') return true;
  return appState.permissions instanceof Set && appState.permissions.has(permissionCode);
}

export function hasAnyPermission(codes = []) {
  return codes.some((code) => hasPermission(code));
}

export function getRoleBadgeLabel(roleCode) {
  const map = {
    admin: 'Administrateur',
    director: 'Directeur',
    accountant: 'Comptable',
    employee: 'Employé',
  };
  return map[roleCode] || roleCode || 'Utilisateur';
}