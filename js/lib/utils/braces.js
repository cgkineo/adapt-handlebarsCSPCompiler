const BRACE_PAIRS = ['{{{{', '}}}}', '{{!--', '--}}', '{{{', '}}}', '{{!', '}}', '{{', '}}']
const BRACE_NOT_ESCAPED = ['{{{']
const BRACE_COMMENT = ['{{!--', '{{!']
const BRACE_EXPRESSION_RAW = ['{{!--']
const BRACE_INNER_RAW = ['{{{{', '}}}}']

/**
 * @param {string} string
 * @returns {boolean}
 */
export function isBrace (string) {
  return BRACE_PAIRS.includes(string)
}

/**
 * @param {string} string
 * @returns {boolean}
 */
export function isBraceNotEscaped (brace) {
  return BRACE_NOT_ESCAPED.includes(brace)
}

/**
 * @param {string} string
 * @returns {boolean}
 */
function isBraceExpressionRaw (brace) {
  return BRACE_EXPRESSION_RAW.includes(brace)
}

/**
 * @param {string} string
 * @returns {boolean}
 */
export function isBraceInnerRaw (brace) {
  return BRACE_INNER_RAW.includes(brace)
}

/**
 * @param {string} string
 * @returns {boolean}
 */
function isBraceComment (brace) {
  return BRACE_COMMENT.includes(brace)
}

/**
 * Returns an array of the positions of the braces in the template string.
 * Starts at the offsetIndex.
 * @param {string} template
 * @param {number} offsetIndex
 * @returns {number[]}
 */
export function getBracePositions (template, offsetIndex) {
  return BRACE_PAIRS.map(selector => template.indexOf(selector, offsetIndex))
}

/**
 * Returns a boolean signifying if no more braces are found in the tempalte string.
 * @param {number[]} bracePositions
 * @returns {boolean}
 */
export function hasNoBracePositions (bracePositions) {
  return bracePositions.every(pos => pos === -1)
}

/**
 * Returns the brace start and end strings and relevant processing properties.
 * @param {number} id
 * @returns {{start: string, end:string, isEscaped: boolean, isRawExpress: boolean, isRawInner: boolean, isComment: boolean}}
 */
export function getBracePairObject (id) {
  const start = BRACE_PAIRS[id * 2]
  const end = BRACE_PAIRS[id * 2 + 1]
  return {
    start,
    end,
    isEscaped: !isBraceNotEscaped(start),
    isRawExpression: isBraceExpressionRaw(start),
    isRawInner: isBraceInnerRaw(start),
    isComment: isBraceComment(start)
  }
}

/**
 * Returns the next brace and its position in the string.
 * @param {number[]} bracePositions
 * @returns {{position: number, brace: string}}
 */
export function getNextBracePositionObject (bracePositions) {
  const nextBraceIndex = bracePositions.reduce((posIndex, pos, index) => {
    if (pos < 0) return posIndex
    if (posIndex === -1) return index
    const lastPos = bracePositions[posIndex]
    if (pos < lastPos) return index
    return posIndex
  }, -1)
  const position = bracePositions[nextBraceIndex]
  const brace = BRACE_PAIRS[nextBraceIndex]
  return {
    position,
    brace
  }
}

/**
 * Returns the id ending brace and a boolean signifying if the provided string
 * is a brace ending.
 * @param {string} string Brace text
 * @returns {id:index, isEnd: boolean, end: string}
 */
export function getBracePairEndObject (string) {
  const braceIndex = BRACE_PAIRS.findIndex(sep => sep === string)
  const id = Math.floor(braceIndex / 2)
  const end = BRACE_PAIRS[id * 2 + 1]
  const isEnd = (end === string)
  return {
    id,
    isEnd,
    end
  }
}
