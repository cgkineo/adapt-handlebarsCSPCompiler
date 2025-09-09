const IS_BLOCK_TYPE = /^(block_helper|block_else|block_else_helper|block_end|block_partial|inline_partial|undefined|comment|comment_raw|block_raw)$/
const IS_RAW_EXPRESSION = /^(undefined|comment|comment_raw)$/
const IS_PRIMITIVE = /^(boolean|null|undefined|number|string)$/
const IS_NAMED_BY_SECOND_ARGUMENT = /^(block_else|block_else_helper|block_partial|partial)$/
const IS_ARGUMENTS_AFTER_SECOND = /^(block_else|block_else_helper)$/
const IS_ESCAPED_BY_DEFAULT = /^(helper|lookup)$/

/**
 * Location of token or argument in the source template
 * @typedef {object} TokenLocation
 * @property {number} start Starting character index from start of line
 * @property {number} end Ending character index from start of line, inclusive
 * @property {number} ln Line number
 */

/**
 * A section of the template with distinct meaning
 * @typedef {object} Token
 * @property {string} type Classifier
 * @property {TokenArgument[]} arguments Array of arguments
 * @property {Object<string, TokenArgument>} hash Named arguments
 * @property {Token[]} tokens fn tokens for block helpers and partials
 * @property {Token} secondary inverse tokens for block helpers and block partials
 * @property {boolean} trimBefore Outside before trim for block, helper or lookup
 * @property {boolean} trimAfter Outside after trim for block, helper or lookup
 * @property {boolean} trimInsideStart Inside start trim for block
 * @property {boolean} trimInsideEnd Inside end trim for block
 * @property {boolean} escape Signifies non-escaping lookup or helper {{{
 * @property {TokenLocation} loc Location in source template
 */

/**
 * Named or unnamed argument to send into a partial or helper
 * @typedef {object} TokenArgument
 * @property {string} type Classifier
 * @property {string} [key] Specified parameter or argument name
 * @property {number} index Position in definition
 * @property {string} [name] Lookup path or helper name
 * @property {any} [value] Primitive value
 * @property {TokenLocation} loc Location in source template
 */

/**
 * @typedef {Token[]} ast
 */

/**
 * @param {Token} token
 * @returns {boolean}
 */
export function isTokenRawExpression (token) {
  return Boolean(token && IS_RAW_EXPRESSION.test(token.type))
}

/**
 * @param {Token} token
 * @returns {boolean}
 */
export function isTokenPrimitiveType (token) {
  return Boolean(token && IS_PRIMITIVE.test(token.type))
}

/**
 * @param {Token} token
 * @returns {boolean}
 */
export function isTokenBlockType (token) {
  return Boolean(token && IS_BLOCK_TYPE.test(token.type))
}

/**
 * @param {Token} token
 * @returns {boolean}
 */
export function isTokenStringType (token) {
  return Boolean(token && token.type === 'raw')
}

/**
 * @param {Token} token
 * @returns {boolean}
 */
export function isTokenEscapedByDefault (token) {
  return Boolean(token && IS_ESCAPED_BY_DEFAULT.test(token.type))
}

/**
 * @param {Token} token
 * @returns {boolean}
 */
export function isTokenNamedBySecondArgument (token) {
  return Boolean(token && IS_NAMED_BY_SECOND_ARGUMENT.test(token.type))
}

/**
 * @param {Token} token
 * @returns {boolean}
 */
export function isTokenArgumentsAfterSecond (token) {
  return Boolean(token && IS_ARGUMENTS_AFTER_SECOND.test(token.type))
}

/**
 * @param {Token} token
 * @returns {boolean}
 */
export function isPreviousTokenInlineRaw (previousToken) {
  return (previousToken && previousToken.type === 'raw' && previousToken.value.slice(-1) === '\\')
}
