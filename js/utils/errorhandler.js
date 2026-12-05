// ============================================================================
// IBMS - Gestion centralisée des erreurs Supabase / PostgreSQL / Réseau
// ============================================================================
import { showToast } from './ui.js';

export function formatAppError(error) {
  if (!error) return 'Une erreur inconnue est survenue.';
  const raw = typeof error === 'string' ? error : error.message || JSON.stringify(error);

  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return 'Connexion réseau interrompue. Vérifiez votre accès Internet.';
  }
  if (raw.includes('row-level security') || raw.includes('permission denied')) {
    return 'Accès refusé par la politique de sécurité (permissions insuffisantes).';
  }
  if (raw.includes('duplicate key value')) {
    return 'Cet enregistrement existe déjà (code ou identifiant en doublon).';
  }
  if (raw.includes('violates foreign key constraint')) {
    return 'Opération impossible : cet élément est lié à d\'autres enregistrements.';
  }
  return raw;
}

export function handleError(error, context = '') {
  const friendly = formatAppError(error);
  console.error(`[IBMS Error${context ? ' - ' + context : ''}]`, error);
  showToast(friendly, 'danger', context || 'Erreur');
  return friendly;
}