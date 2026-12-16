/**
 * Escapes special RegExp characters in user-provided search strings.
 * @param {string} value
 * @returns {string}
 */
export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a case-insensitive partial regex filter safely.
 * @param {string} value
 * @returns {RegExp}
 */
export function buildSearchRegex(value) {
  return new RegExp(escapeRegex(value.trim()), 'i');
}
