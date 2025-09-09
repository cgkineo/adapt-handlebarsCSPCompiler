/**
 * @typedef {import('./tokens.js').Token} Token
 */

/**
 * Encases a finished value and the token from which it originated.
 */
export default class Evaluated {
  /**
   * @param {any} value
   * @param {Token} token
   */
  constructor (value, token) {
    /** @type {any} */
    this.value = value
    /** @type {Token} */
    this.token = token
  }
}
