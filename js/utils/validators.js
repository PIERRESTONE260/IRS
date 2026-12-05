// ============================================================================
// IBMS - Validation stricte des formulaires et fichiers uploadés
// ============================================================================

export function isNonEmptyString(val, minLen = 1) {
  return typeof val === 'string' && val.trim().length >= minLen;
}

export function isValidEmail(email) {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

export function isPositiveNumber(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0;
}

export function isNonNegativeNumber(val) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0;
}

export function validateImageFile(file, maxSizeMB = 2) {
  if (!file) return { valid: true };
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: 'Format de fichier non autorisé. Utilisez uniquement JPG, PNG ou WEBP.',
    };
  }
  const maxBytes = maxSizeMB * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `La taille de l'image dépasse la limite autorisée de ${maxSizeMB} Mo.`,
    };
  }
  return { valid: true };
}