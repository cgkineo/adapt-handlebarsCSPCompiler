import {
  REGEX_BACK_REFERENCE,
  REGEX_THIS_REFERENCE,
  MISSING_PROPERTY,
  getPropertyByPathString,
  unescapeExpression,
  escapeExpression
} from './utils/properties.js'
import {
  isTokenEscapedByDefault
} from './utils/tokens.js'
import Evaluated from './utils/Evaluated.js'
import { parse } from './parser.js'
import { removeInitialNewlineAndSpaces, removeTrailingSpaces } from './utils/whitespace.js'
import { isCharBraceExpressionStringSeparator } from './utils/braceExpressions.js'

/**
 * @typedef {import('./utils/tokens.js').ast} ast
 * @typedef {import('./utils/tokens.js').Token} Token
 */

/**
 * Renders a string from the ast and some context data.
 * @param {ast} ast
 * @param {any} context
 * @param {Object} options
 * @param {Object} options.Handlebars
 * @param {Object} [options.keepPartials=false]
 * @returns {string}
 */
export function evaluate (ast, context, {
  keepPartials = false,
  Handlebars
} = {}) {
  const options = {
    data: {
      root: context
    }
  }
  options.lookupProperty = lookupProperty.bind(this, options, [{ context, options }])
  const config = {
    Handlebars,
    keepPartials
  }
  const evaluated = evaluateTokens(ast, context, options, [{ context, options }], config)
  const str = convertEvaluatedToString(evaluated, null, config)
  return str
}

/**
 * @param {Token[]} tokens
 * @param {any} context Current execution context
 * @param {Object} options Current execution options { data: {} }
 * @param {Object[]} depthStack Current execution context[] objects, newest first
 * @param {Object} config Contains Handlebars global
 * @returns
 */
function evaluateTokens (tokens, context, options, depthStack, config, allowMissing = true) {
  if (!tokens) return []
  if (!Array.isArray(tokens)) tokens = [tokens]
  if (!tokens.length) return []
  const length = tokens.length
  /** @type {Evaluated[]} */
  const output = []
  for (let index = 0; index < length; index++) {
    const token = tokens[index]
    const evaluated = evaluateToken(token, context, options, depthStack, config, allowMissing)
    if (!evaluated) continue
    output.push(evaluated)
  }
  return output
}

/**
 * Generates hash arguments for the options { data: {}, hash: {} } property.
 * Generates hash arguments for the partial parameters.
 * Sorted by hash key.
 * @link https://handlebarsjs.com/guide/block-helpers.html#hash-arguments
 * @param {Object.<string,Token>} hash Hash of named tokens
 * @param {any} context Current execution context
 * @param {Object} options Current execution options { data: {} }
 * @param {Object[]} depthStack Current execution context[] objects, newest first
 * @param {Object} config Contains Handlebars global
 * @returns {Object.<string,Evaluated>}
 */
function evaluateHashTokens (hash, context, options, depthStack, config) {
  if (!hash) return []
  const keyTokenPairs = Object
    .entries(hash)
    .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
  /** @type {Object.<string,Evaluated>} */
  const output = {}
  const length = keyTokenPairs.length
  for (let index = 0; index < length; index++) {
    const [key, token] = keyTokenPairs[index]
    const evaluated = evaluateToken(token, context, options, depthStack, config, false)
    output[key] = evaluated.value
  }
  return output
}

/**
 * Return Evaluated instance containing the value of the token and the token.
 * @param {Token} token
 * @param {any} context
 * @param {Object} options
 * @param {Object[]} depthStack
 * @param {Object} config
 * @returns {Evaluated}
 */
function evaluateToken (token, context, options, depthStack, config, allowMissing = true) {
  switch (token.type) {
    case 'as':
      // https://handlebarsjs.com/guide/block-helpers.html#block-parameters
      return null
    case 'comment':
    case 'comment_raw':
    case 'undefined':
      return new Evaluated(undefined, token)
    case 'null':
      return new Evaluated(null, token)
    case 'raw': {
      let value = String(token.value)
      if (token.removeTrailingRawEscaping) {
        value = value.slice(0, -1)
      }
      if (token.removeInitialNewlineAndSpaces) {
        value = removeInitialNewlineAndSpaces(value)
      }
      if (token.removeTrailingSpaces) {
        value = removeTrailingSpaces(value)
      }
      return new Evaluated(value, token)
    }
    case 'boolean':
      return new Evaluated(token.value, token)
    case 'number':
      return new Evaluated(token.value, token)
    case 'string': {
      let value = String(token.value)
      if (token.isEncasedInSpeechMarks) {
        value = value.slice(1, -1)
      }
      return new Evaluated(value, token)
    }
    case 'block_else': {
      const evaluated = evaluateTokens(token.tokens, context, options, depthStack, config)
      const str = convertEvaluatedToString(evaluated, token, config)
      return new Evaluated(str, token)
    }
    case 'lookup':
    {
      const propertyPathString = token.name
      const value = options.lookupProperty(context, propertyPathString)
      if (!allowMissing) {
        return (value === MISSING_PROPERTY)
          ? new Evaluated(undefined, token)
          : new Evaluated(value, token)
      }
      const hasHelper = Object.hasOwn(config.Handlebars.helpers, propertyPathString)
      const hasMissingHelper = Object.hasOwn(config.Handlebars.helpers, 'helperMissing')
      const shouldReturnValue = (value !== MISSING_PROPERTY || (!hasHelper && !hasMissingHelper))
      // https://handlebarsjs.com/guide/hooks.html#default-behavior
      if (shouldReturnValue) return new Evaluated(value, token)
    }
    // eslint-disable-next-line no-fallthrough
    case 'block_raw':
    case 'block_helper':
    case 'block_else_helper':
    case 'helper': {
      let valueArgs = []
      const helperName = token.name
      let helper = config.Handlebars.helpers[helperName]
      const isBlockHelperMissing = (!helper && (token.type === 'block_helper' || token.type === 'block_else_helper'))
      const propertyValue = options.lookupProperty(context, helperName)
      if (isBlockHelperMissing && propertyValue !== MISSING_PROPERTY) {
        // https://handlebarsjs.com/guide/hooks.html#blockhelpermissing
        valueArgs.push(propertyValue)
        helper = config.Handlebars.helpers.blockHelperMissing
      }
      // https:// handlebarsjs.com/guide/hooks.html#helpermissing
      if (!helper) helper = config.Handlebars.helpers.helperMissing
      if (!helper) throw new Error('Helper not found')
      const optionsArg = {
        // https://handlebarsjs.com/guide/expressions.html#subexpressions
        inverse: function (contextA, optionsA) {
          if (!token.secondary) return undefined
          const optionsB = { ...options, ...(optionsA ?? {}) }
          const stackA = [].concat(depthStack)
          const isNewStack = Boolean(optionsA)
          const contextB = applyAsAlias(token.arguments, contextA, optionsB)
          if (isNewStack) stackA.unshift({ context: contextB, options: optionsB })
          optionsB.lookupProperty = lookupProperty.bind(this, optionsB, stackA)
          const evaluated = evaluateTokens(token.secondary, contextB, optionsB, stackA, config)
          const str = convertEvaluatedToString(evaluated, token.secondary, config)
          return str
        },
        fn: function (contextA, optionsA) {
          if (!token.tokens?.length) return undefined
          const optionsB = { ...options, ...(optionsA ?? {}) }
          const stackA = [].concat(depthStack)
          const isNewStack = Boolean(optionsA)
          const contextB = applyAsAlias(token.arguments, contextA, optionsB)
          if (isNewStack) stackA.unshift({ context: contextB, options: optionsB })
          optionsB.lookupProperty = lookupProperty.bind(this, optionsB, stackA)
          const evaluated = evaluateTokens(token.tokens, contextB, optionsB, stackA, config)
          const str = convertEvaluatedToString(evaluated, token, config)
          return str
        },
        hash: evaluateHashTokens(token.hash, context, options, depthStack, config),
        data: options?.data,
        name: helperName,
        lookupProperty: lookupProperty.bind(this, options, depthStack)
      }
      const rawValueArgs = evaluateTokens(token.arguments, context, options, depthStack, config, false)
      valueArgs = valueArgs.concat(rawValueArgs.map(valueArg => valueArg.value))
      const value = helper.call(context, ...valueArgs, optionsArg)
      if (isBlockHelperMissing && propertyValue === MISSING_PROPERTY && !token.arguments?.length) {
        // ollie: I have no idea why this is needed, but this is how handlebars works
        helper = config.Handlebars.helpers.blockHelperMissing
        const newValue = helper.call(context, value, optionsArg)
        return new Evaluated(newValue, token)
      }
      return new Evaluated(value, token)
    }
    case 'block_partial':
    case 'partial': {
      // https://handlebarsjs.com/guide/partials.html#dynamic-partials
      // https://handlebarsjs.com/guide/expressions.html#subexpressions
      const rawValueArgs = evaluateTokens(token.arguments, context, options, depthStack, config, false)
      const valueArgs = rawValueArgs.map(valueArg => valueArg.value)
      const newDepthStack = [depthStack[0]]
      const partialName = valueArgs[0]
      const partials = [...depthStack.map(({ options }) => options.partials), config.Handlebars.partials].reduce((partials, options) => Object.assign(partials, options), {})
      let partial = partials[partialName]
      const typeOf = typeof partials[partialName]
      const isPartialNotCompiled = (typeOf === 'string')
      if (isPartialNotCompiled) {
        // if handlebars is not compiling partials, then compile this partial
        const partialTokens = parse(partial)
        partial = (context, options) => {
          const evaluated = evaluateTokens(partialTokens, context, options, [context], config)
          const str = convertEvaluatedToString(evaluated, null, config)
          return str
        }
        // allow csp version to compile partials once and keep them
        if (config.keepPartials) config.Handlebars.partials[partialName] = partial
      }
      const usePartialNotFoundFailoverBlock = (!partial && token.type === 'block_partial')
      if (usePartialNotFoundFailoverBlock) {
        // failover block https://handlebarsjs.com/guide/partials.html#partial-blocks
        const evaluated = evaluateTokens(token.tokens, context, options, depthStack, config)
        const str = convertEvaluatedToString(evaluated, token, config)
        return new Evaluated(str, token)
      }
      const isPartialNotFound = !partial
      if (isPartialNotFound) throw new Error('Partial not found')
      const optionsArg = {
        hash: evaluateHashTokens(token.hash, context, options, depthStack, config),
        data: {
          ...context,
          root: context
        },
        name: partialName
      }
      // start depth stack from latest
      optionsArg.lookupProperty = lookupProperty.bind(this, optionsArg, newDepthStack)
      const alternateContext = valueArgs[1]
      const partialContext = { ...(alternateContext ?? context), ...optionsArg.hash }
      const value = partial.call(context, partialContext, optionsArg)
      return new Evaluated(value, token)
    }
    case 'inline_partial': {
      // https://handlebarsjs.com/guide/partials.html#inline-partials
      const rawValueArgs = evaluateTokens(token.arguments, context, options, depthStack, config, false)
      const valueArgs = rawValueArgs.map(valueArg => valueArg.value)
      const partialName = valueArgs[0]
      const partialTokens = token.tokens
      const partial = (context, options) => {
        const evaluated = evaluateTokens(partialTokens, context, options, [{ context, options }], config)
        const str = convertEvaluatedToString(evaluated, token, config)
        return str
      }
      // add partial to current execution context
      options.partials = {}
      options.partials[partialName] = partial
      return new Evaluated(undefined, token)
    }
  }
}

/**
 * Used with .bind to provide context specific property lookup from executing templates.
 * @param {Object} options Current execution options { data: {} }
 * @param {Object[]} depthStack Current execution context[] objects, newest first
 * @param {any} context Current execution context
 * @param {string} pathString Path string of property to lookup
 * @returns {any}
 */
function lookupProperty (options, depthStack, context, pathString) {
  // property ../ https://handlebarsjs.com/guide/expressions.html#changing-the-context https://handlebarsjs.com/guide/expressions.html#path-expressions
  // path encoding https://handlebarsjs.com/guide/expressions.html#literal-segments
  const isEncasedInSpeechMarks = (isCharBraceExpressionStringSeparator(pathString[0]) && isCharBraceExpressionStringSeparator(pathString.slice(-1)))
  if (isEncasedInSpeechMarks) pathString = pathString.slice(1, -1)
  const isThis = (pathString === '' || pathString === 'this' || pathString === '.' || pathString === './')
  if (isThis) return context
  // https://handlebarsjs.com/guide/expressions.html#disambiguating-helpers-calls-and-property-lookup
  const isThisReference = String(pathString).startsWith('./')
  if (isThisReference) pathString = pathString.replace(REGEX_THIS_REFERENCE, '')
  const isThisNamed = String(pathString).startsWith('this/') || String(pathString).startsWith('this.')
  if (isThisNamed) pathString = pathString.substring(5)
  const isDataAttributeLookup = (pathString[0] === '@')
  if (isDataAttributeLookup) {
    if (!Object.hasOwn(options.data, pathString.slice(1))) return MISSING_PROPERTY
    return options.data[pathString.slice(1)]
  }
  const isBackReference = String(pathString).startsWith('../')
  if (isBackReference) {
    // calculate back reference context
    let backCount = 0
    while (String(pathString).startsWith('../')) {
      pathString = pathString.replace(REGEX_BACK_REFERENCE, '')
      backCount++
    }
    if (!Object.hasOwn(depthStack, backCount)) return MISSING_PROPERTY
    context = depthStack[backCount].context
  }
  const value = getPropertyByPathString(context, pathString)
  return value
}

function applyAsAlias (tokenArguments, context, options) {
  if (!tokenArguments) return context
  const asArgument = tokenArguments?.find(arg => arg.type === 'as')
  if (!asArgument) return context
  const newContext = { ...context }
  newContext[asArgument.arguments[0].name] = context
  if (asArgument.arguments.length === 1) return newContext
  newContext[asArgument.arguments[1].name] = options?.data?.index
  return newContext
}

const TRIM_LEFT = Symbol('left')
const TRIM_RIGHT = Symbol('right')

/**
 * Converts the Evaluated objects into strings, manages whitespace and concatenates.
 * @param {Evaluated[]} evaluated
 * @param {Object} innerToken
 * @param {Object} config
 * @returns {string}
 */
function convertEvaluatedToString (evaluated, innerToken, config) {
  const finishedOutput = ['']
  const length = evaluated.length
  // outside braces ~ notation trim
  for (let i = 0; i < length; i++) {
    const currentEvaluated = evaluated[i]
    const { token: childToken } = currentEvaluated
    const shouldTrimBefore = (childToken.trimBefore)
    if (shouldTrimBefore) finishedOutput.push(TRIM_LEFT, '')
    finishedOutput[finishedOutput.length - 1] += escapeValue(childToken, currentEvaluated.value, config)
    const shouldTrimAfter = (childToken.trimAfter)
    if (shouldTrimAfter) finishedOutput.push(TRIM_RIGHT, '')
  }
  // inside block ~ notation trim
  const { trimInsideEnd, trimInsideStart } = innerToken ?? {}
  if (trimInsideStart) finishedOutput.unshift(TRIM_RIGHT)
  if (trimInsideEnd) finishedOutput.push(TRIM_LEFT)
  let replacedValue = ''
  const outputLength = finishedOutput.length
  for (let index = 0; index < outputLength; index++) {
    const entry = finishedOutput[index]
    const prevEntry = finishedOutput[index - 1]
    const isString = (typeof entry === 'string')
    if (isString && prevEntry === TRIM_RIGHT) {
      replacedValue += entry.trimStart()
      continue
    }
    if (isString) {
      replacedValue += entry
      continue
    }
    if (entry === TRIM_LEFT) {
      replacedValue = replacedValue.trimEnd()
    }
  }
  return replacedValue
}

/**
 * Converts the token value to a string, manages null strings, safe strings and escaping.
 * @param {Object} token
 * @param {any} value
 * @param {Object} config
 * @returns {any}
 */
function escapeValue (token, value, config) {
  let isHtmlEscaped = token.escape ?? isTokenEscapedByDefault(token)
  // escape property depending on two or three braces https://handlebarsjs.com/guide/#html-escaping
  let finishedValue = ''
  const typeOf = typeof value
  const isNullString = (typeOf === 'object' && value === null) ||
    (typeOf === 'undefined') ||
    ((!['lookup', 'helper'].includes(token.type)) && (typeOf === 'number' || typeOf === 'boolean'))
  const isSafeString = (typeOf === 'object' && (value instanceof config.Handlebars.SafeString))
  const isString = (typeOf === 'string' || isSafeString)
  if (isNullString) {
    // null and undefined https://handlebarsjs.com/guide/expressions.html#literal-arguments
    finishedValue = ''
  } else if (isSafeString) {
    // https://handlebarsjs.com/guide/expressions.html#prevent-html-escaping-of-helper-return-values
    isHtmlEscaped = false
    finishedValue = value.string
  } else {
    finishedValue = value
  }
  if (!isString) return finishedValue
  if (isHtmlEscaped) {
    finishedValue = escapeExpression(finishedValue)
  }
  if (!isHtmlEscaped) {
    // https://handlebarsjs.com/guide/expressions.html#prevent-html-escaping-of-helper-return-values
    // values which are escaped should be unescaped if wrapped in safe string
    finishedValue = unescapeExpression(finishedValue)
  }
  return finishedValue
}
