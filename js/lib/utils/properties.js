const REGEX_PATH_SPLIT = /[./]+/
const REGEX_OUT_OF_SQUARE_BRACKETS = /[^[\]]*(?=(?:[^\]]*\[[^[]*\])*[^[\]]*$)/g
const REGEX_EXPOSED_BAD_CHAR = /[!"#%&'()*+,;<=>@[\]^`{|}~]+/g
const REGEX_REMOVE_SQUARE_BRACKETS = /^[[]{1}|[\]]{1}$/g
const ESCAPE_REVERSE = /&amp;|&lt;|&gt;|&quot;|&#x27;&#x60;&#x3D;/g
const ESCAPE_REVERSE_TABLE = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
  '&#x60;': '`',
  '&#x3D;': '='
}
const ESCAPE_FORWARD = /&|<|>|"|'|`|=/g
const ESCAPE_FORWARD_TABLE = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '`': '&#x60;',
  '=': '&#x3D;'
}

export const REGEX_BACK_REFERENCE = /^\.\.\//
export const REGEX_THIS_REFERENCE = /^\.\//

/**
 * Represents a missing property value.
 */
export const MISSING_PROPERTY = new (class MissingProperty {})()

/**
 * Unescapes DOM characters.
 * @param {string} value
 * @returns {string}
 */
export function unescapeExpression (value) {
  value = value.replace(ESCAPE_REVERSE, value => ESCAPE_REVERSE_TABLE[value])
  return value
}

/**
 * Escapes DOM characters.
 * @param {string} value
 * @returns {string}
 */
export function escapeExpression (value) {
  value = value.replace(ESCAPE_FORWARD, value => ESCAPE_FORWARD_TABLE[value])
  return value
}

/**
 * Gets a property value from the context object using the pathString.
 * @throws 'Numeric index must be encased in square brackets'
 * @throws 'Bad characters must be encased in brackets'
 * @param {any} context
 * @param {string} pathString
 * @returns {any}
 */
export function getPropertyByPathString (context, pathString) {
  let path = pathString.split(REGEX_PATH_SPLIT)
  const outOfBracketsText = pathString.match(REGEX_OUT_OF_SQUARE_BRACKETS).map(item => item).join('')
  const hasBadExposedCharacter = REGEX_EXPOSED_BAD_CHAR.test(outOfBracketsText)
  if (hasBadExposedCharacter) {
    throw new Error('Bad characters must be encased in brackets')
  }
  path = path.map(part => part.replace(REGEX_REMOVE_SQUARE_BRACKETS, ''))
  for (const step of path) {
    if (!Object.hasOwn(context, step)) return MISSING_PROPERTY
    context = context[step]
  }
  return context
}
