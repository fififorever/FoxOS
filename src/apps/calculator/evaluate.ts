/**
 * Safe arithmetic evaluator (no eval). Supports + - × ÷ %, parentheses, unary minus and decimals.
 * Grammar: expr = term (('+'|'-') term)*; term = factor (('*'|'/') factor)*; factor = '-' factor | number '%'? | '(' expr ')'
 */
export function evaluate(expression: string): number {
  const src = expression.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '')
  let pos = 0

  const peek = () => src[pos]
  const fail = (): never => {
    throw new Error('Invalid expression')
  }

  function number(): number {
    const start = pos
    while (pos < src.length && /[\d.]/.test(src[pos])) pos++
    const text = src.slice(start, pos)
    if (!text || text.split('.').length > 2) fail()
    let value = parseFloat(text)
    if (peek() === '%') {
      pos++
      value /= 100
    }
    return value
  }

  function factor(): number {
    if (peek() === '-') {
      pos++
      return -factor()
    }
    if (peek() === '+') {
      pos++
      return factor()
    }
    if (peek() === '(') {
      pos++
      const value = expr()
      if (peek() === ')') pos++ // tolerate a missing closing parenthesis at the end
      return value
    }
    return number()
  }

  function term(): number {
    let value = factor()
    while (peek() === '*' || peek() === '/') {
      const op = src[pos++]
      const rhs = factor()
      if (op === '/' && rhs === 0) throw new Error('Cannot divide by zero')
      value = op === '*' ? value * rhs : value / rhs
    }
    return value
  }

  function expr(): number {
    let value = term()
    while (peek() === '+' || peek() === '-') {
      const op = src[pos++]
      const rhs = term()
      value = op === '+' ? value + rhs : value - rhs
    }
    return value
  }

  const result = expr()
  if (pos !== src.length || !Number.isFinite(result)) fail()
  // Trim floating-point noise such as 0.1 + 0.2 = 0.30000000000000004.
  return parseFloat(result.toPrecision(12))
}

export function formatNumber(value: number): string {
  if (Math.abs(value) >= 1e15 || (Math.abs(value) < 1e-9 && value !== 0)) return value.toExponential(6)
  return String(value)
}
