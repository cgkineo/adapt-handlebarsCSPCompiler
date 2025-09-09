import {
  getBracePairEndObject,
  getBracePairObject,
  getBracePositions,
  getNextBracePositionObject,
  hasNoBracePositions,
  isBrace,
  isBraceInnerRaw,
  isBraceNotEscaped
} from './utils/braces.js'
import {
  isCharBraceExpressionArgumentBreakSeparator,
  isCharBraceExpressionBracketSeparator,
  isCharBraceExpressionSeparator,
  isCharBraceExpressionStringSeparator,
  getBracketPairEndObject
} from './utils/braceExpressions.js'
import {
  isPreviousTokenInlineRaw,
  isTokenArgumentsAfterSecond,
  isTokenBlockType,
  isTokenNamedBySecondArgument,
  isTokenPrimitiveType,
  isTokenRawExpression,
  isTokenStringType
} from './utils/tokens.js'
import { hasInitialNewLineSpaces, hasOnlySpaces, hasTrailingNewlineSpaces } from './utils/whitespace.js'
import { createSourceLocation } from './utils/strings.js'

/**
 * @typedef {import('./utils/tokens.js').ast} ast
 * @typedef {import('./utils/tokens.js').Token} Token
 * @typedef {import('./utils/tokens.js').TokenArgument} TokenArgument
 */

/**
 * Turn the template in ast tokens.
 * @param {string} template
 * @returns {ast}
 */
export function parse (template) {
  if (typeof template !== 'string') {
    throw new Error('You must pass a string to Handlebars.compile. You passed ' + template)
  }
  /** @type {Token[]} */
  const { tokens, lineNumbers } = splitByBraces(template)
  /** @type {Token[]} */
  const pairedTokens = pairUpBraces(tokens)
  /** @type {Token[]} */
  const classifiedTokens = classifyExpressionTokens(pairedTokens)
  processTokenIndents(classifiedTokens)
  processSourcePositions(classifiedTokens, lineNumbers)
  /** @type {Token[]} */
  const nestedTokens = nestBlockTokens(classifiedTokens)
  return nestedTokens
}

/**
 * Turn the template string into brace and string tokens.
 * @param {string} template
 * @returns {Token[]}
 */
function splitByBraces (template) {
  /** @type {Token[]} */
  const tokens = []
  const length = template.length
  let currentIndex = 0
  const lineNumbers = [...(template.matchAll(/\n/g))].map(match => match.index)
  while (currentIndex < length) {
    // hopefully this type of searching is better than iterating through character-wise
    const bracePositions = getBracePositions(template, currentIndex)
    const lineIndex = lineNumbers.findIndex(pos => currentIndex < pos)
    const nextLinePosition = lineNumbers[lineIndex] ?? -1
    if (hasNoBracePositions(bracePositions)) {
      const lineIndex = lineNumbers.findIndex(pos => currentIndex < pos)
      const lineNumber = lineIndex < 0 ? lineNumbers.length + 1 : lineIndex + 1
      const finalString = template.substring(currentIndex)
      if (finalString) {
        tokens.push({
          type: 'raw',
          value: finalString,
          loc: {
            start: currentIndex,
            end: length - 1,
            ln: lineNumber
          }
        })
      }
      break
    }
    const { position, brace } = getNextBracePositionObject(bracePositions)
    const lineNumber = lineIndex < 0 ? lineNumbers.length + 1 : lineIndex + 1
    if (nextLinePosition !== -1 && nextLinePosition < position) {
      const str = template.substring(currentIndex, nextLinePosition)
      tokens.push({
        type: 'raw',
        value: str,
        loc: {
          start: currentIndex,
          end: nextLinePosition - 1,
          ln: lineNumber
        }
      })
      currentIndex = nextLinePosition
      continue
    }
    const str = template.substring(currentIndex, position)
    if (str) {
      tokens.push({
        type: 'raw',
        value: str,
        loc: {
          start: currentIndex,
          end: position - 1,
          ln: lineNumber
        }
      })
    }
    tokens.push({
      type: 'brace',
      value: brace,
      loc: {
        start: position,
        end: position + brace.length - 1,
        ln: lineNumber
      }
    })
    currentIndex = position + brace.length
  }
  return {
    tokens,
    lineNumbers
  }
}

/**
 * Find unescaped brace and join string tokens together.
 * Turn brace and string tokens into string and expression tokens.
 * Strip remaining brace tokens
 * @param {Token[]} tokens
 * @returns {Token[]}
 */
function pairUpBraces (tokens) {
  /** @type {Token[]} */
  const filteredTokens = []
  let currentBracePairId = null
  let isInBlockRaw = null
  const length = tokens.length
  const tokenHeap = { index: 0 }
  let startHeapIndex = null
  let startOutputIndex = null
  for (;tokenHeap.index < length; tokenHeap.index++) {
    const currentToken = tokens[tokenHeap.index]
    const previousToken = tokens[tokenHeap.index - 1]
    const isInBraces = (currentBracePairId !== null)
    const isSubsequentRaw = (currentToken.type === 'raw' && previousToken?.type === 'raw')
    const shouldOnlyAddFirstRawInBraces = isInBraces && isSubsequentRaw
    if (shouldOnlyAddFirstRawInBraces) {
      continue
    }
    const addRaw = (currentToken.type !== 'brace')
    if (addRaw) {
      filteredTokens.push(currentToken)
      continue
    }
    if (isInBlockRaw && !isBraceInnerRaw(currentToken.value)) {
      filteredTokens.push(currentToken)
      continue
    }
    const { id, isEnd } = getBracePairEndObject(currentToken.value)
    const isStartingBrace = (!isEnd && !isInBraces)
    const isBadStartingBrace = (!isEnd && isInBraces)
    if (isBadStartingBrace) {
      // reprocess as raw
      currentToken.type = 'raw'
      tokenHeap.index--
      continue
    } else if (isStartingBrace) {
      isInBlockRaw = false
      currentBracePairId = id
      startHeapIndex = tokenHeap.index + 1
      filteredTokens.push(currentToken)
      startOutputIndex = filteredTokens.length
      continue
    }
    filteredTokens.push(currentToken)
    // the last token is the token between the braces
    // the following function will check if this ending bracket is inside a string or not
    // it will skip tokens if necessary
    tokenHeap.index = startHeapIndex
    /** @type {Token} */
    const expressionToken = braceExpressionTokenizer(tokens, tokenHeap, currentBracePairId)
    expressionToken.brace = filteredTokens[startOutputIndex - 1].value
    filteredTokens[startOutputIndex] = expressionToken
    if (isBraceInnerRaw(currentToken.value)) {
      const isRawEnd = (expressionToken.arguments?.[0]?.value?.[0] === '/')
      if (isRawEnd) expressionToken.type = 'block_end'
      else expressionToken.type = 'block_raw'
      isInBlockRaw = !isRawEnd
    }
    currentBracePairId = null
  }
  if (currentBracePairId !== null) {
    throw new Error('Brace pair is still open')
  }
  const filteredTokensLength = filteredTokens.length
  const rawBlockStarts = []
  for (let i = 0; i < filteredTokensLength; i++) {
    const entry = filteredTokens[i]
    const nextEntry = filteredTokens[i + 1]
    if (nextEntry?.type === 'block_end') {
      continue
    }
    if (entry.type === 'block_end') {
      rawBlockStarts.pop()
      continue
    }
    if (entry.type === 'block_raw') {
      rawBlockStarts.push(entry)
      i++
      continue
    }
    if (!rawBlockStarts.length) continue
    entry.type = 'raw'
  }
  for (let i = 0; i < filteredTokensLength; i++) {
    const entry = filteredTokens[i]
    if (['block_raw', 'block_end'].includes(entry.type)) {
      entry.type = 'expression'
    }
  }
  /** @type {Token[]} */
  const finalTokens = filteredTokens.filter(token => token.type !== 'brace')
  return finalTokens
}

/**
 * Find an unescaped ending brace from an offset and join intermediate string tokens together.
 * Turn brace and string tokens into string and expression tokens.
 * @param {Token[]} tokens
 * @param {number} [currentBracePairId=0] The initial brace id
 * @param {{ index: number; }} [tokenHeap] The position in the tokens list
 * @returns {Token[]}
 */
function braceExpressionTokenizer (
  tokens,
  tokenHeap = {
    index: 0
  },
  currentBracePairId = 0
) {
  /** @type {Token} */
  const startToken = tokens[tokenHeap.index]
  /** @type {Token} */
  const expressionToken = {
    type: startToken.type,
    loc: { ...startToken.loc }
  }
  const previousToken = tokens[tokenHeap.index - 2]

  // check if the brackets are escaped, comment, raw etc
  const {
    start: currentBracePairStart,
    end: currentBracePairEnd,
    isEscaped,
    isRawExpression,
    isRawInner,
    isComment
  } = getBracePairObject(currentBracePairId)

  const isInlineRaw = isPreviousTokenInlineRaw(previousToken)

  if (!isEscaped) {
    expressionToken.escape = false
  }
  if (isRawInner) {
    expressionToken.type = 'block_raw'
    expressionToken.tokens = []
  }
  if (isComment && isRawExpression) {
    expressionToken.type = 'comment_raw'
  } else if (isComment) {
    expressionToken.type = 'comment'
  }
  if (isInlineRaw) {
    // inline escapes https://handlebarsjs.com/guide/expressions.html#escaping-handlebars-expressions
    // remove slash from end of previous token
    previousToken.removeTrailingRawEscaping = true
    // add braces into string value
    expressionToken.value = currentBracePairStart + startToken.value + currentBracePairEnd
    expressionToken.loc.start -= currentBracePairStart.length
    expressionToken.loc.end += currentBracePairEnd.length
    expressionToken.type = 'raw'
    tokenHeap.index++
    return expressionToken
  }

  let currentTokenExpressionBuffer = ''

  /** @type {TokenArgument} */
  const tokenArguments = []
  const tokensLength = tokens.length
  let isInStringType = null
  const isInBracketType = []
  const bracketPositions = []
  let foundLines = 0
  let currentIndex = 0
  for (;tokenHeap.index < tokensLength; tokenHeap.index++) {
    /** @type {Token} */
    const token = tokens[tokenHeap.index]
    currentIndex = token.loc.start
    const isOutOfStringBrace = (isInStringType === null && isBrace(token.value))
    if (isOutOfStringBrace) {
      const { isEnd, end } = getBracePairEndObject(token.value)
      const isMatchingPairEnd = (currentBracePairEnd === end)
      if (isEnd && isMatchingPairEnd) {
        // found and stopped at the real end brace
        startToken.loc.end = token.loc.start - 1
        break
      }
      // {{!-- is a raw comment CAN contain mismatched ending braces
      const isBadMismatch = (!isMatchingPairEnd && !isRawExpression)
      // if (isBadMismatch && !isEnd) {} // dealt with earlier by reprocessing as raw
      if (isBadMismatch) {
        throw new Error('Found non-matching brace end')
      }
    }
    const expression = expressionToken.value ?? token.value
    if (isTokenRawExpression(expressionToken)) {
      // don't parse the expression of these braces
      currentTokenExpressionBuffer += expression
      continue
    }
    const chars = expression.split('')
    const charsLength = chars.length
    for (let charIndex = 0; charIndex < charsLength; charIndex++) {
      const char = chars[charIndex]
      currentIndex = token.loc.start + charIndex
      if (char === '\n') {
        // newline in string
        foundLines++
      }
      const isSeparator = isCharBraceExpressionSeparator(char)
      if (!isSeparator) {
        // any character which isn't a separator is added to the buffer
        currentTokenExpressionBuffer += char
        continue
      }
      let addSeparatorToken = true
      const isStringSeparator = isCharBraceExpressionStringSeparator(char)
      if (!isStringSeparator && isInStringType) {
        // any non-string separator is added to the buffer
        currentTokenExpressionBuffer += char
        continue
      }
      const isBracketSeparator = isCharBraceExpressionBracketSeparator(char)
      if (isBracketSeparator) {
        // this section is for error checking of nested brackets ()
        const lastBracketId = isInBracketType.slice(-1)[0]
        const { id, isEnd, isStart } = getBracketPairEndObject(char)
        const isIdenticalMatchingStartBrace = ((lastBracketId === undefined && isEnd === isStart))
        if (!isEnd || isIdenticalMatchingStartBrace) {
          // start new expression brackets
          isInBracketType.push(id)
          bracketPositions.push(currentIndex)
        }
        if (isEnd && !isIdenticalMatchingStartBrace && lastBracketId === undefined) {
          // todo: test this
          throw new Error('Closing bracket without opening bracket')
        }
        if (isEnd && !isIdenticalMatchingStartBrace && lastBracketId !== undefined && lastBracketId !== id) {
          throw new Error('Found bad ending bracket')
        }
        if (isEnd && !isIdenticalMatchingStartBrace && lastBracketId !== undefined && lastBracketId === id) {
          // end of expression brackets
          isInBracketType.pop()
          bracketPositions.pop()
        }
      }
      const isStringStart = (isStringSeparator && isInStringType === null)
      if (isStringStart) {
        // add string starting speech mark to the buffer
        // open the string
        currentTokenExpressionBuffer += char
        isInStringType = char
        continue
      }
      const isMidString = (isStringSeparator && isInStringType !== char)
      if (isMidString) {
        // add any character mid string which isn't the closing speech mark to the buffer
        currentTokenExpressionBuffer += char
        continue
      }
      const isStringEnd = (isStringSeparator && isInStringType === char)
      if (isStringEnd) {
        // add string closing speech mark to the buffer
        // do not repeat the speech mark as a token
        // close the string
        currentTokenExpressionBuffer += char
        isInStringType = null
        addSeparatorToken = false
        currentIndex++
      }
      const hasBufferedArgument = Boolean(currentTokenExpressionBuffer.length)
      if (hasBufferedArgument) {
        // add string or non-string part to the argument list at non-string separator
        /** @type {TokenArgument} */
        const arg = {
          type: 'braces_expression_argument',
          value: currentTokenExpressionBuffer,
          loc: {
            start: currentIndex - currentTokenExpressionBuffer.length,
            end: currentIndex - 1,
            ln: token.loc.ln + foundLines
          }
        }
        tokenArguments.push(arg)
        currentTokenExpressionBuffer = ''
      }
      if (addSeparatorToken) {
        // add any non-string separator to the argument list which is not inside a string
        /** @type {TokenArgument} */
        const arg = {
          type: 'braces_expression_separator',
          value: char,
          loc: {
            start: currentIndex, // - char.length,
            end: currentIndex, // - 1,
            ln: token.loc.ln + foundLines
          }
        }
        tokenArguments.push(arg)
      }
    }
  }
  const hasBufferedArgument = Boolean(currentTokenExpressionBuffer.length)
  if (hasBufferedArgument) {
    // add any remaining non-string part to the argument list at end
    tokenArguments.push({
      type: 'braces_expression_argument',
      value: currentTokenExpressionBuffer,
      loc: {
        start: currentIndex - currentTokenExpressionBuffer.length,
        end: currentIndex - 1,
        ln: expressionToken.loc.ln + foundLines
      }
    })
    currentTokenExpressionBuffer = ''
  }
  if (isTokenRawExpression(expressionToken)) {
    expressionToken.value = tokenArguments.map(arg => arg.value).join('')
    expressionToken.loc.end = tokenArguments[tokenArguments.length - 1].loc.end
    return expressionToken
  }
  // collect lookup path parts together into single arguments
  // as they contain separator characters []./ they get broken up into multiple parts
  // they need reforming into single arguments
  const argumentsLength = tokenArguments.length
  /** @type {TokenArgument[]} */
  const groupedArgs = []
  /** @type {TokenArgument[]} */
  const currentGroup = []
  for (let index = 0; index < argumentsLength; index++) {
    const tokenArgument = tokenArguments[index]
    const isBreakSeparator = (tokenArgument.type === 'braces_expression_separator' &&
      isCharBraceExpressionArgumentBreakSeparator(tokenArgument.value))
    if (isBreakSeparator) {
      const hasGroup = Boolean(currentGroup.length)
      if (hasGroup) {
        groupedArgs.push({
          type: 'braces_expression_argument',
          value: currentGroup.map(arg => arg.value).join(''),
          loc: {
            start: currentGroup[0].loc.start,
            end: currentGroup[currentGroup.length - 1].loc.end,
            ln: currentGroup[0].loc.ln
          }
        })
      }
      groupedArgs.push(tokenArgument)
      currentGroup.length = 0
      continue
    }
    currentGroup.push(tokenArgument)
  }
  const hasGroup = Boolean(currentGroup.length)
  if (hasGroup) {
    groupedArgs.push({
      type: 'braces_expression_argument',
      value: currentGroup.map(arg => arg.value).join(''),
      loc: {
        start: currentGroup[0].loc.start,
        end: currentGroup[currentGroup.length - 1].loc.end,
        ln: currentGroup[0].loc.ln
      }
    })
  }
  expressionToken.type = 'expression'
  expressionToken.arguments = groupedArgs
  expressionToken.loc.end = tokenArguments[tokenArguments.length - 1].loc.end
  if (isInBracketType.length) {
    throw new Error(`Missing closing bracket from: ${bracketPositions[bracketPositions.length - 1]}`)
  }
  return expressionToken
}

/**
 * Turns expression tokens into relevantly typed tokens and parses their arguments
 * @param {Token[]} tokens
 * @returns {Token[]}
 */
function classifyExpressionTokens (tokens) {
  const length = tokens.length
  const classifiedTokens = []
  // let isInBlockRaw = false
  // let rawBlockToken
  for (let index = 0; index < length; index++) {
    const currentToken = tokens[index]
    classifiedTokens.push({
      ...currentToken
    })
    if (currentToken.type !== 'expression') continue
    const classifiedExpressionToken = bracesTokenClassifierByExpressionArguments(currentToken)
    if (isBraceNotEscaped(currentToken.brace) && isTokenBlockType(classifiedExpressionToken)) {
      throw new Error('Cannot use escape control braces on block')
    }
    // replace last token
    classifiedTokens[classifiedTokens.length - 1] = classifiedExpressionToken
    classifiedTokens[classifiedTokens.length - 1].loc = { ...currentToken.loc }
  }
  return classifiedTokens
}

/**
 * Captures the trim '~ values from the token arguments.
 * Classifies arguments based upon their type and position.
 * Classifies a token from its arguments types and positions.
 * @param {Token} expressionToken
 * @returns {Token}
 */
function bracesTokenClassifierByExpressionArguments (expressionToken) {
  /** @type {Token} */
  const classifiedExpressionToken = {}

  let args = expressionToken.arguments.slice(0)

  if (Object.hasOwn(expressionToken, 'escape')) {
    classifiedExpressionToken.escape = expressionToken.escape
  }

  // https://handlebarsjs.com/guide/expressions.html#whitespace-control
  // https://handlebarsjs.com/guide/block-helpers.html#raw-blocks
  const firstArgument = args[0]
  const firstBracesCharacter = firstArgument.value[0]
  if (firstBracesCharacter === '~') {
    classifiedExpressionToken.trimBefore = true
    args[0] = {
      type: firstArgument.type,
      value: firstArgument.value.substring(1),
      loc: { ...firstArgument.loc }
    }
  }
  const lastArgument = args.slice(-1)[0]
  const lastCharacter = (lastArgument.value).slice(-1)
  if (lastCharacter === '~') {
    classifiedExpressionToken.trimAfter = true
    args[args.length - 1] = {
      type: lastArgument.type,
      value: (lastArgument.value).slice(0, -1),
      loc: { ...lastArgument.loc }
    }
  }

  args = bracesArgumentsClassifier(args)
  classifiedExpressionToken.loc = args[0].loc

  // pull the appropriate braces expressionToken values from the classified arguments
  const isRawBlock = isBraceInnerRaw(expressionToken.brace)
  if (isRawBlock && args[0].type === 'helper') {
    classifiedExpressionToken.type = 'block_raw'
  } else {
    classifiedExpressionToken.type = args[0].type
  }

  const isNamedSingleArgument = (args.length === 1)
  if (isNamedSingleArgument) {
    // lookup helper, block_end and simple block_else only have one argument
    //   and a name
    if (Object.hasOwn(args[0], 'value')) classifiedExpressionToken.value = args[0].value
    if (Object.hasOwn(args[0], 'name')) classifiedExpressionToken.name = args[0].name
    if (isRawBlock) return classifiedExpressionToken
    const isPrimitive = isTokenPrimitiveType(classifiedExpressionToken)
    if (!isPrimitive) return classifiedExpressionToken
    if (classifiedExpressionToken.type !== 'string') return classifiedExpressionToken
    classifiedExpressionToken.type = 'lookup'
    classifiedExpressionToken.name = String(classifiedExpressionToken.value)
    return classifiedExpressionToken
  }

  const isNamedBySecondArgument = isTokenNamedBySecondArgument(args[0])
  const nameArgument = isNamedBySecondArgument ? 1 : 0
  classifiedExpressionToken.name = args[nameArgument].name

  const isArgumentsFromSecond = isTokenArgumentsAfterSecond(args[0])
  const skipArguments = isArgumentsFromSecond ? 2 : 1
  const argumentPart = args.slice(skipArguments)
  classifiedExpressionToken.arguments = getNonHashArguments(argumentPart)

  // https://handlebarsjs.com/guide/block-helpers.html#hash-arguments
  const hash = getHashArguments(argumentPart)
  if (hash) classifiedExpressionToken.hash = hash

  return classifiedExpressionToken
}

/**
 * Get arguments with no key as an array.
 * @param {TokenArgument[]} args
 * @returns {TokenArgument[]}
 */
function getNonHashArguments (args) {
  return args.filter(arg => !Object.hasOwn(arg, 'key'))
}
/**
 * Get arguments with key as a hash object.
 * @param {TokenArgument[]} args
 * @returns {Object.<string,TokenArgument>}|null}
 */
function getHashArguments (args) {
  return args.reduce((hash, arg) => {
    if (!Object.hasOwn(arg, 'key')) return hash
    if (!hash) hash = {}
    hash[arg.key] = arg
    return hash
  }, null)
}

/**
 * Classifies arguments based upon their type and position.
 * Nests bracket expressions.
 * @param {TokenArgument[]} args
 * @param {{ index: number; }} [argumentHeap={ index: 0 }]
 * @returns {TokenArgument[]}
 */
function bracesArgumentsClassifier (args, parentArgument, argumentHeap = { index: 0, currentBracketPairId: null }) {
  /** @type {TokenArgument[]} */
  const outputArguments = []
  const length = args.length
  // process separators: remove spaces, nest brackets
  for (;argumentHeap.index < length; argumentHeap.index++) {
    const arg = args[argumentHeap.index]
    if (arg.type !== 'braces_expression_separator') {
      outputArguments.push(arg)
      continue
    }

    const isSpace = (arg.value === ' ')
    // remove spaces
    if (isSpace) continue

    // nest bracketed () sections
    const endObject = getBracketPairEndObject(arg.value)

    // at end, return arguments expression
    const isIdenticalMatchingStartBracket = (argumentHeap.currentBracketPairId === null && endObject.isEnd === endObject.isStart && endObject.isEnd)
    if (endObject.isEnd && !isIdenticalMatchingStartBracket) {
      argumentHeap.currentBracketPairId = null
      break
    }

    const lastArgument = outputArguments[outputArguments.length - 1]

    argumentHeap.currentBracketPairId = endObject.id
    // start new sub expression
    // like {{math (math end '-' start) '/' total}}
    argumentHeap.index++
    // https://handlebarsjs.com/guide/expressions.html#subexpressions
    // https://handlebarsjs.com/guide/partials.html#dynamic-partials
    // cannot be lookup must be helper, as per above
    // https://handlebarsjs.com/guide/block-helpers.html#block-parameters
    // or as, as per above
    const subExpression = {}
    const isAs = (lastArgument.value === 'as')
    subExpression.type = isAs
      ? 'as'
      : 'helper'
    if (isAs) {
      // https://handlebarsjs.com/guide/block-helpers.html#block-parameters
      subExpression.arguments = bracesArgumentsClassifier(args, subExpression, argumentHeap)
      subExpression.loc = lastArgument.loc
      subExpression.loc.end = args[argumentHeap.index - 1].loc.end
      outputArguments[outputArguments.length - 1] = subExpression
      continue
    }
    subExpression.name = args[argumentHeap.index].value
    subExpression.loc = { ...args[argumentHeap.index].loc }
    // https://handlebarsjs.com/guide/expressions.html#subexpressions
    // pass the argumentHeap through so that the parent can keep track and increment
    //   args position
    // drop the first returned arg as it's always the arg that is being
    //   turned into a helper
    const helperArgs = bracesArgumentsClassifier(args, subExpression, argumentHeap).slice(1)
    // if (!helperArgs.length) {
    //   subExpression.type = 'lookup'
    // } else {
    subExpression.arguments = getNonHashArguments(helperArgs)
    subExpression.hash = getHashArguments(helperArgs)
    // }
    subExpression.loc.end = args[argumentHeap.index - 1].loc.end
    const isHashArgument = (lastArgument.value[lastArgument.value.length - 1] === '=')
    if (isHashArgument) {
      subExpression.key = lastArgument.value.slice(0, -1).trim()
      outputArguments[outputArguments.length - 1] = subExpression
    } else {
      outputArguments.push(subExpression)
    }
  }
  // classify remaining arguments
  const outputLength = outputArguments.length
  for (let index = 0; index < outputLength; index++) {
    const arg = outputArguments[index]
    if (arg.type !== 'braces_expression_argument') continue
    outputArguments[index] = bracesArgumentClassifier(arg, index, outputArguments, parentArgument, argumentHeap)
  }
  return outputArguments
}

/**
 * Returns a TokenArgument from a value and position in the arguments array.
 * Can add a key token for hash argument values.
 * @param {TokenArgument} arg
 * @param {number} index
 * @param {TokenArgument[]} outputArguments
 * @param {{ index: number; }} argumentHeap
 * @returns {TokenArgument}
 */
function bracesArgumentClassifier (arg, index, outputArguments, parentArgument, argumentHeap) {
  const isKeyValuePair = arg.value.includes('=')
  const [key, value] = isKeyValuePair ? arg.value.split('=') : [argumentHeap.index, arg.value]
  const classifiedArg = bracesArgumentValueClassifier(value, index, outputArguments, parentArgument, argumentHeap)
  if (isKeyValuePair) classifiedArg.key = key
  classifiedArg.index = index
  return classifiedArg
}

/**
 * Returns a TokenArgument from a value and position in the arguments array.
 * @param {any} value
 * @param {number} index
 * @param {TokenArgument[]} outputArguments
 * @returns {TokenArgument}
 */
function bracesArgumentValueClassifier (value, index, outputArguments, parentArgument) {
  const currentArgument = outputArguments[index]
  if (parentArgument?.type === 'as') {
    // https:// handlebarsjs.com/guide/block-helpers.html#block-parameters
    switch (index) {
      case 0:
        return {
          type: 'value',
          name: value,
          loc: { ...currentArgument.loc }
        }
      case 1:
        return {
          type: 'key',
          name: value,
          loc: { ...currentArgument.loc }
        }
    }
  }
  // https://handlebarsjs.com/guide/expressions.html#literal-arguments
  if (['true', 'false'].includes(value)) {
    return {
      type: 'boolean',
      value: (value === 'true'),
      loc: { ...currentArgument.loc }
    }
  }
  if (['null'].includes(value)) {
    return {
      type: 'null',
      value: null,
      loc: { ...currentArgument.loc }
    }
  }
  if (['undefined'].includes(value)) {
    return {
      type: 'undefined',
      value: undefined,
      loc: { ...currentArgument.loc }
    }
  }
  if (!isNaN(Number(value))) {
    return {
      type: 'number',
      value: Number(value),
      loc: { ...currentArgument.loc }
    }
  }
  const isEncasedInSpeechMarks = (isCharBraceExpressionStringSeparator(value[0]) && isCharBraceExpressionStringSeparator(value.slice(-1)))
  if (isEncasedInSpeechMarks) {
    return {
      type: 'string',
      value, // : value.slice(1, -1),
      isEncasedInSpeechMarks,
      loc: { ...currentArgument.loc }
    }
  }
  const isFirstArgument = (index === 0)
  if (isFirstArgument) {
    const firstChar = value[0]
    const isBlockPartial = (value === '#>')
    if (isBlockPartial) {
      return {
        type: 'block_partial',
        loc: {
          ...currentArgument.loc,
          start: (currentArgument.loc.start + 2)
        }
      }
    } const isInlinePartial = (value.slice(0, 2) === '#*')
    if (isInlinePartial) {
      //  https://handlebarsjs.com/guide/partials.html#inline-partials
      return {
        type: 'inline_partial',
        name: value.slice(2),
        loc: {
          ...currentArgument.loc,
          start: (currentArgument.loc.start + 2)
        }
      }
    }
    const isBlockHelper = (firstChar === '#')
    if (isBlockHelper) {
      return {
        type: 'block_helper',
        name: value.slice(1),
        loc: {
          ...currentArgument.loc,
          start: (currentArgument.loc.start + 1)
        }
      }
    }
    const isElse = (value === 'else')
    if (isElse) {
      return {
        type: 'block_else',
        loc: { ...currentArgument.loc }
      }
    }
    const isBlockEnd = (firstChar === '/')
    if (isBlockEnd) {
      return {
        type: 'block_end',
        name: value.slice(1),
        loc: {
          ...currentArgument.loc,
          start: (currentArgument.loc.start + 1)
        }
      }
    }
    const isPartial = (firstChar === '>')
    if (isPartial) {
      return {
        type: 'partial',
        loc: {
          ...currentArgument.loc,
          start: (currentArgument.loc.start + 1)
        }
      }
    }
    if (outputArguments.length > 1) {
      // assume that this is a helper as it has more than one argument
      return {
        type: 'helper',
        name: value,
        loc: { ...currentArgument.loc }
      }
    }
  }
  const isSecondArgument = (index === 1)
  if (isSecondArgument) {
    const firstArgument = outputArguments[0]
    const isBlockPartial = (firstArgument.type === 'block_partial')
    if (isBlockPartial) {
      return {
        type: 'raw',
        name: value, // to name the token
        value, // to specify the partial name at invocation
        loc: { ...currentArgument.loc }
      }
    }
    const isPartial = (firstArgument.type === 'partial')
    if (isPartial) {
      return {
        type: 'raw',
        name: value, // to name the token
        value, // to specify the partial name at invocation
        loc: { ...currentArgument.loc }
      }
    }
    const isElse = (firstArgument.type === 'block_else')
    if (isElse) {
      return {
        type: 'helper',
        name: value,
        loc: { ...currentArgument.loc }
      }
    }
  }
  return {
    type: 'lookup',
    name: value,
    loc: { ...currentArgument.loc }
  }
}

function processTokenIndents (tokens) {
  const length = tokens.length
  if (length === 1) return
  let removeTrailing = null
  let isFreshLine = true
  for (let i = 0; i < length; i++) {
    const currentToken = tokens[i]
    const previousToken = tokens[i - 1]
    const isBlock = isTokenBlockType(currentToken)
    const isString = isTokenStringType(currentToken)
    const isPrevString = isTokenStringType(previousToken)
    const isPrevBlock = isTokenBlockType(previousToken)
    const shouldRemoveIndentFromIndentedSingleBracesAtNewLine = (isString && isFreshLine && hasInitialNewLineSpaces(currentToken) && removeTrailing)
    if (shouldRemoveIndentFromIndentedSingleBracesAtNewLine) {
      removeTrailing.removeTrailingSpaces = true
      removeTrailing = null
    }
    const shouldRemoveNewlineAfterIndentedSingleBraces = (isString && isPrevBlock && isFreshLine)
    if (shouldRemoveNewlineAfterIndentedSingleBraces) {
      currentToken.removeInitialNewlineAndSpaces = true
    }
    const checkIfStillOnFreshLine = isString
    if (checkIfStillOnFreshLine) {
      isFreshLine = hasInitialNewLineSpaces(currentToken) || hasTrailingNewlineSpaces(currentToken) || (isFreshLine && hasOnlySpaces(currentToken))
    }
    const isNonStringNonBlockLineIsNotFresh = (!isString && !isBlock)
    if (isNonStringNonBlockLineIsNotFresh) {
      isFreshLine = false
    }
    const isSecondBlockOnIndentedSingleBracesDoNotRemoveInitialIndent = (isBlock && isFreshLine && removeTrailing)
    if (isSecondBlockOnIndentedSingleBracesDoNotRemoveInitialIndent) {
      removeTrailing = null
      isFreshLine = false
    }
    const isLastBlockOnAFreshLineRemoveIndent = (isBlock && i === length - 1 && isFreshLine && isPrevString)
    if (isLastBlockOnAFreshLineRemoveIndent) {
      previousToken.removeTrailingSpaces = true
      break
    }
    const isBlockOnAFreshLineMarkIndentForRemovalIfLineRemainsFresh = (isBlock && isFreshLine && isPrevString)
    if (isBlockOnAFreshLineMarkIndentForRemovalIfLineRemainsFresh) {
      removeTrailing = previousToken
    }
  }
}

/**
 * Make start and end loc positions relative to the line not the document as they are at this point.
 * @param {Token[]} tokens
 * @param {Array<number>} lineNumbers
 */
function processSourcePositions (tokens, lineNumbers) {
  for (const token of tokens) {
    token.loc = createSourceLocation(token.loc.start, token.loc.end, lineNumbers)
    if (token.arguments) {
      for (const argument of token.arguments) {
        argument.loc = createSourceLocation(argument.loc.start, argument.loc.end, lineNumbers)
        const args = [].concat(argument.arguments ?? [], Object.values(argument.hash ?? {})).toSorted((a, b) => a.index - b.index)
        if (args.length) processSourcePositions(args, lineNumbers)
      }
    }
    if (token.hash) {
      for (const argument of Object.values(token.hash)) {
        argument.loc = createSourceLocation(argument.loc.start, argument.loc.end, lineNumbers)
        const args = [].concat(argument.arguments ?? [], Object.values(argument.hash ?? {})).toSorted((a, b) => a.index - b.index)
        if (args.length) processSourcePositions(args, lineNumbers)
      }
    }
  }
}

/**
 * Nest the tokens according to their named relationships to each other.
 * @param {Token[]} tokens
 * @param {Token} [rootToken=null]
 * @param {Token} [parentToken=null]
 * @param {{ index: number }} [tokenHeap={index: -1}]
 * @returns {Token[]}
 */
function nestBlockTokens (tokens, rootToken = null, parentToken = null, tokenHeap = { index: -1 }) {
  const blockTokens = []
  while (++tokenHeap.index < tokens.length) {
    const currentToken = tokens[tokenHeap.index]
    switch (currentToken.type) {
      case 'inline_partial':
        // https://handlebarsjs.com/guide/partials.html#inline-partials
      // eslint-disable-next-line no-fallthrough
      case 'block_partial':
        // https://handlebarsjs.com/guide/partials.html#partial-blocks
      // eslint-disable-next-line no-fallthrough
      case 'block_raw':
      case 'block_helper': {
        // https://handlebarsjs.com/guide/block-helpers.html#block-helpers
        blockTokens.push(currentToken)
        // cascade trimming behaviour
        if (currentToken.trimAfter) {
          delete currentToken.trimAfter
          currentToken.trimInsideStart = true
        }
        currentToken.tokens = nestBlockTokens(tokens, currentToken, currentToken, tokenHeap)
        break
      }
      case 'block_else': {
        // setup previous helper inverse block ast
        parentToken.secondary = currentToken
        // change to a block_helper from block_else when a name is defined
        currentToken.type = currentToken.name
          ? 'block_else_helper'
          : 'block_else'
        // cascade trimming behaviour
        if (currentToken.trimBefore) {
          delete currentToken.trimBefore
          parentToken.trimInsideEnd = true
        }
        if (currentToken.trimAfter) {
          delete currentToken.trimAfter
          currentToken.trimInsideStart = true
        }
        currentToken.tokens = nestBlockTokens(tokens, rootToken, currentToken, tokenHeap)
        return blockTokens
      }
      case 'block_end': {
        // cascade trimming behaviour
        rootToken.endLoc = currentToken.loc
        if (currentToken.trimBefore) {
          delete currentToken.trimBefore
          parentToken.trimInsideEnd = true
        }
        if (currentToken.trimAfter) {
          delete currentToken.trimAfter
          rootToken.trimAfter = true
        }
        // error if closing tag doesn't match the rules
        if (currentToken.name !== rootToken.name) {
          throw new Error('Closing block is not the same as the current open block')
        }
        return blockTokens
      }
      default:
        blockTokens.push(currentToken)
    }
  }
  return blockTokens
}
