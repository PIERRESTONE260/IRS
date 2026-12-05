// ============================================================================
// IBMS - Formatage monétaire (USD / CDF), dates et nombres
// ============================================================================
import { appState } from '../core/state.js';

/**
 * Convertit un montant d'une devise source vers la devise d'affichage cible
 */
export function convertCurrency(amount, fromCurrency, toCurrency, customRate = null) {
  const num = Number(amount) || 0;
  const source = fromCurrency || appState.company?.base_currency || 'USD';
  const target = toCurrency || appState.displayCurrency || source;
  const rate = Number(customRate) || Number(appState.company?.usd_to_cdf_rate) || 2800;

  if (source === target) return num;
  if (source === 'USD' && target === 'CDF') return num * rate;
  if (source === 'CDF' && target === 'USD') return num / rate;
  return num;
}

/**
 * Formate un montant dans la devise demandée (ou la devise active d'affichage)
 */
export function formatMoney(amount, sourceCurrency = null, targetCurrency = null, customRate = null) {
  const baseCur = sourceCurrency || appState.company?.base_currency || 'USD';
  const dispCur = targetCurrency || appState.displayCurrency || baseCur;
  const converted = convertCurrency(amount, baseCur, dispCur, customRate);

  if (dispCur === 'CDF') {
    return (
      new Intl.NumberFormat('fr-FR', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(Math.round(converted)) + ' FC'
    );
  }

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(converted);
}

/**
 * Formate un montant dans sa devise native exacte (sans conversion)
 */
export function formatNativeMoney(amount, currency = 'USD') {
  return formatMoney(amount, currency, currency);
}

export function formatNumber(value, decimals = 0) {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(value) || 0);
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}