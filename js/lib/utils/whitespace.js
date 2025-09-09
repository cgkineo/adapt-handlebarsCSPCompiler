const REGEX_TRAILING_NEWLINE_SPACES = /\n[\r\t\f\v \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*?$/
const REGEX_TRAILING_SPACES = /[\r\t\f\v \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*?$/
const REGEX_INITIAL_NEWLINE_SPACES = /^[\r\t\f\v \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*?\n/
const REGEX_ONLY_SPACES = /^[\r\t\f\v \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*$/

/**
 * @param {string} string
 * @returns {boolean}
 */
export function hasOnlySpaces (token) {
  let value = token.value
  if (token.removeInitialNewlineAndSpaces) {
    value = removeInitialNewlineAndSpaces(value)
  }
  return REGEX_ONLY_SPACES.test(value) || value.length === 0
}
/**
 * @param {string} string
 * @returns {boolean}
 */
export function hasInitialNewLineSpaces (token) {
  return REGEX_INITIAL_NEWLINE_SPACES.test(token.value)
}

/**
 * @param {string} string
 * @returns {boolean}
 */
export function hasTrailingNewlineSpaces (token) {
  let value = token.value
  if (token.removeInitialNewlineAndSpaces) {
    value = removeInitialNewlineAndSpaces(value)
  }
  return REGEX_TRAILING_NEWLINE_SPACES.test(value)
}

/**
 * @param {string} string
 * @returns {string}
 */
export function removeInitialNewlineAndSpaces (value) {
  return value.replace(REGEX_INITIAL_NEWLINE_SPACES, '')
}

/**
 * @param {string} string
 * @returns {string}
 */
export function removeTrailingSpaces (value) {
  return value.replace(REGEX_TRAILING_SPACES, '').replace(REGEX_ONLY_SPACES, '')
}
