import { isTokenBlockType, isTokenPrimitiveType } from './utils/tokens.js'

/**
 * @typedef {import('./utils/tokens.js').ast} ast
 * @typedef {import('./utils/tokens.js').Token} Token
 */

/**
 * Turn ast back into a template. Uses normal space for whitespace.
 * @param {ast} ast
 * @param {Object} [context] Recursive internal context
 * @param {string[]} [context.lines] Output lines array
 * @param {boolean} [context.isInExpression=false] Argument output
 * @param {boolean} [context.trimInsideEnd=false]
 * @returns {string}
 */
export function hydrate (ast, {
  lines = [],
  isInExpression = false,
  trimInsideEnd = false
} = {}) {
  function addToLine (value, loc, offset = 0) {
    const original = (lines[loc.ln - 1] ?? '')
    const padded = original.padEnd(loc.end, ' ')
    const start = loc.start + offset
    lines[loc.ln - 1] = padded.substring(0, start) + value + padded.substring(loc.end)
  }
  function addArgumentValueToLine (arg, offset = 0) {
    if (arg.key) {
      addToLine(`${arg.key}=${String(arg.value)}`, arg.loc, offset)
      return
    }
    addToLine(String(arg.value), arg.loc, offset)
  }
  function addArgumentNameToLine (arg, offset = 0) {
    if (arg.key) {
      addToLine(`${arg.key}=${String(arg.name)}`, arg.loc, offset)
      return
    }
    addToLine(String(arg.name), arg.loc, offset)
  }
  const tokensLength = ast.length
  for (let tokenIndex = 0; tokenIndex < tokensLength; tokenIndex++) {
    const token = ast[tokenIndex]
    if (token.type === 'raw' || token.type === 'string') {
      addArgumentValueToLine(token)
      continue
    }
    const hasNoBraces = (['lookup', 'helper'].includes(token.type) && isInExpression) ||
      (isTokenPrimitiveType(token) && isInExpression) ||
      ['raw'].includes(token.type)
    const hasNoName = ['block_else_helper', 'block_else', 'block_partial', 'partial', 'comment', 'comment_raw'].includes(token.type)
    const isNameFirstArgument = ['block_else_helper'].includes(token.type)
    const isRaw = ['raw', 'comment_raw', 'comment'].includes(token.type)
    const isBlockRaw = token.type === 'block_raw'
    const prefix = {
      block_else: 'else',
      block_else_helper: 'else',
      block_helper: '#',
      block_partial: '#>',
      inline_partial: '#*',
      partial: '>',
      comment: '!',
      comment_raw: '!--'
    }
    const isOpenTrimLeft = ((trimInsideEnd && tokenIndex === 0) || token.trimBefore)
    const intro = [
      !hasNoBraces && isBlockRaw && '{{{{',
      !hasNoBraces && !isBlockRaw && token.escape === false && '{{{',
      !hasNoBraces && !isBlockRaw && token.escape !== false && '{{',
      isOpenTrimLeft && '~',
      prefix[token.type],
      !hasNoName && token.name,
      isNameFirstArgument && ` ${token.name}`,
      isRaw && token.value
    ].filter(Boolean).join('')
    const offset = isInExpression || token.type === 'raw'
      ? 0
      : token.type === 'comment'
        ? -3
        : token.type === 'comment_raw'
          ? -5
          : token.type === 'block_raw'
            ? -4
            : !hasNoBraces && token.escape === false
                ? -3
                : -2
    addToLine(intro, token.loc, offset)
    switch (token.type) {
      case 'boolean':
      case 'number':
      case 'null':
      case 'undefined':
        addArgumentValueToLine(token)
        break
      case 'helper':
      case 'block_raw':
      case 'block_helper':
      case 'block_else':
      case 'block_else_helper':
      case 'block_partial':
      case 'inline_partial':
      case 'partial': {
        const args = [].concat(token.arguments ?? [], Object.values(token.hash ?? {})).toSorted((a, b) => a.index - b.index)
        for (const argument of args) {
          switch (argument.type) {
            case 'boolean':
            case 'number':
            case 'null':
            case 'undefined':
              addArgumentValueToLine(argument)
              break
            case 'lookup':
              addArgumentNameToLine(argument)
              break
            case 'raw':
              // only for first argument of partial, which is usually discarded in evaluation
              addArgumentValueToLine(argument)
              break
            case 'string':
              addArgumentValueToLine(argument)
              break
            case 'helper': {
              const keyName = argument.key ? `${argument.key}=(` : '('
              addToLine(keyName, {
                ...argument.loc,
                start: argument.loc.start - keyName.length,
                end: argument.loc.start - 1
              })
              addToLine(argument.name, argument.loc)
              const subArgs = [].concat(argument.arguments, Object.values(argument.hash ?? {})).toSorted((a, b) => a.index - b.index)
              hydrate(subArgs, { lines, isInExpression: true })
              const lastArgument = argument.arguments[argument.arguments.length - 1] ?? argument
              addToLine(')', {
                ...lastArgument.loc,
                start: argument.loc.end + 1,
                end: argument.loc.end + 1
              })
              break
            }
            case 'as': {
              addToLine('as', argument.loc)
              addToLine('|', {
                ...argument.arguments[0].loc,
                start: argument.arguments[0].loc.start - 1,
                end: argument.arguments[0].loc.start - 1
              })
              addToLine(argument.arguments[0].name, argument.arguments[0].loc)
              if (argument.arguments.length > 1) {
                addToLine(argument.arguments[1].name, argument.arguments[1].loc)
              }
              const lastArgument = argument.arguments[argument.arguments.length - 1]
              addToLine('|', {
                ...lastArgument.loc,
                start: lastArgument.loc.end + 1,
                end: lastArgument.loc.end + 1
              })
              break
            }
          }
        }
        break
      }
    }
    const hasNormalEndBrace = (token.type !== 'raw' && token.type !== 'comment_raw' && token.type !== 'block_raw')
    const isCommentRaw = (token.type === 'comment_raw')
    const isBlock = isTokenBlockType(token)
    const outroRightTrim = (token.trimAfter && !isBlock) ||
      (isBlock && token?.trimInsideStart)
    const outro = [
      outroRightTrim && '~',
      !isInExpression && !hasNormalEndBrace && isBlockRaw && '}}}}',
      !isInExpression && hasNormalEndBrace && token.escape === false && '}}}',
      !isInExpression && hasNormalEndBrace && token.escape !== false && '}}',
      !isInExpression && isCommentRaw && '--}}'
    ].filter(Boolean).join('')
    if (outro.length) {
      const location = { ln: token.loc.ln }
      Object.assign(location, {
        start: token.loc.end + 1,
        end: token.loc.end + outro.length
      })
      addToLine(outro, location, outroRightTrim ? -1 : 0)
    }
    switch (token.type) {
      case 'block_raw':
      case 'block_helper':
      case 'block_else':
      case 'block_else_helper':
      case 'block_partial':
      case 'inline_partial':
        if (token?.tokens?.length) {
          hydrate(token.tokens, { lines, isInExpression: false, trimInsideEnd: false })
        }
        if (token.secondary) {
          hydrate([token.secondary], { lines, isInExpression: false, trimInsideEnd: token.secondary.trimInsideEnd })
        }
        break
    }
    switch (token.type) {
      case 'block_raw':
      case 'block_helper':
      case 'block_partial':
      case 'inline_partial': {
        // if (isInExpression || hasNoBraces) break
        const isCloseTrimLeft = (isBlock && token.secondary?.trimInsideEnd) ||
          (isBlock && !token.secondary && token?.trimInsideEnd) ||
          trimInsideEnd
        const isCloseTrimRight = isBlock && token.trimAfter
        const close = [
          isBlockRaw ? '{{{{' : '{{',
          isCloseTrimLeft && '~',
          '/',
          token.name,
          isCloseTrimRight && '~',
          isBlockRaw ? '}}}}' : '}}'
        ].filter(Boolean).join('')
        const offset = isBlockRaw ? -4 : -2
        addToLine(close, token.endLoc, offset)
        break
      }
    }
  }
  return lines.join('')
}
