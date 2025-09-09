/**
 * @param {*} start
 * @param {*} end
 * @param {number[]} lineNumbers
 * @returns
 */
export function createSourceLocation (start, end, lineNumbers) {
  // line index is the line after this one
  const lineIndex = lineNumbers.findIndex(pos => start < pos)
  const lineStart = lineNumbers[
    lineIndex < 0 // is start after last entry
      ? lineNumbers.length - 1 // choose last entry
      : lineIndex - 1 // else choose previous line start
  ] ?? 0 // is from start
  const lineNumber = lineIndex < 0 ? lineNumbers.length + 1 : lineIndex + 1
  return {
    start: start - lineStart,
    end: end - lineStart,
    ln: lineNumber
  }
}
