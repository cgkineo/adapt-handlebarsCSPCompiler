const BRACE_EXPRESSION_SEPARATORS = [' ', '"', "'", '(', ')', '[', ']', '.', '/', '|']
const BRACE_EXPRESSION_ARGUMENT_BREAK_SEPARATORS = [' ', '"', "'", '(', ')', '|']
const BRACE_EXPRESSION_STRING_SEPARATORS = ['"', "'"]
const BRACE_EXPRESSION_BRACKET_PAIRS = ['(', ')', '|', '|']

/**
 * @param {string} string
 * @returns {boolean}
 */
export function isCharBraceExpressionSeparator (char) {
  return BRACE_EXPRESSION_SEPARATORS.includes(char)
}

/**
 * @param {string} string
 * @returns {boolean}
 */
export function isCharBraceExpressionStringSeparator (char) {
  return BRACE_EXPRESSION_STRING_SEPARATORS.includes(char)
}

/**
 * @param {string} string
 * @returns {boolean}
 */
export function isCharBraceExpressionArgumentBreakSeparator (char) {
  return BRACE_EXPRESSION_ARGUMENT_BREAK_SEPARATORS.includes(char)
}

/**
 * @param {string} string
 * @returns {boolean}
 */
export function isCharBraceExpressionBracketSeparator (char) {
  return BRACE_EXPRESSION_BRACKET_PAIRS.includes(char)
}

/**
 * Returns the id of the bracket pair if it is the ending pair from the given character.
 * @param {string} char
 * @returns {{id: index, isEnd: boolean, isStart: boolean}}
 */
export function getBracketPairEndObject (char) {
  const bracketIndex = BRACE_EXPRESSION_BRACKET_PAIRS.findIndex(sep => sep === char)
  const id = Math.floor(bracketIndex / 2)
  const startChar = BRACE_EXPRESSION_BRACKET_PAIRS[id * 2]
  const endChar = BRACE_EXPRESSION_BRACKET_PAIRS[id * 2 + 1]
  const isEnd = (endChar === char)
  const isStart = (startChar === char)
  return {
    id,
    isEnd,
    isStart
  }
}
