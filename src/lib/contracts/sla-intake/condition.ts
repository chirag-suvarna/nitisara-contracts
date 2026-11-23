/** Evaluates the small, fixed CEL subset used by the trusted SLA rule pack. */

type Value = string | number | boolean | readonly string[] | undefined;
export type Facts = Readonly<Record<string, Value>>;
type Predicate = (facts: Facts) => Value;

function tokenize(source: string): string[] {
  if (source.length > 2048) throw new Error("SLA rule expression is too long");
  const tokens: string[] = [];
  const pattern = /\s*(&&|\|\||==|!=|>=|<=|[!()[\],<>]|'[^']*'|\d+(?:\.\d+)?|[A-Za-z_][A-Za-z_0-9]*)/gy;
  let position = 0;
  while (position < source.length) {
    pattern.lastIndex = position;
    const match = pattern.exec(source);
    if (!match) throw new Error("Unsupported SLA rule expression");
    tokens.push(match[1]);
    if (tokens.length > 256) throw new Error("SLA rule expression has too many tokens");
    position = pattern.lastIndex;
  }
  return tokens;
}

/** Compiles only pack-owned expressions; no source text is executed as JavaScript. */
export function compileCondition(source: string): (facts: Facts) => boolean {
  const tokens = tokenize(source);
  let index = 0;
  let nesting = 0;
  let unaryDepth = 0;
  const peek = () => tokens[index];
  const take = () => tokens[index++];
  const expect = (token: string) => {
    if (take() !== token) throw new Error("Malformed SLA rule expression");
  };

  function primary(): Predicate {
    const token = take();
    if (token === "(") {
      nesting += 1;
      if (nesting > 32) throw new Error("SLA rule expression is too deeply nested");
      const inner = or();
      expect(")");
      nesting -= 1;
      return inner;
    }
    if (token === "[") {
      const items: string[] = [];
      while (peek() !== "]") {
        const item = take();
        if (!item?.startsWith("'") || !item.endsWith("'")) throw new Error("Malformed SLA rule list");
        items.push(item.slice(1, -1));
        if (peek() === ",") take();
        else if (peek() !== "]") throw new Error("Malformed SLA rule list");
      }
      expect("]");
      return () => items;
    }
    if (token?.startsWith("'") && token.endsWith("'")) return () => token.slice(1, -1);
    if (token === "true") return () => true;
    if (token === "false") return () => false;
    if (token && /^\d/.test(token)) return () => Number(token);
    if (token && /^[A-Za-z_]/.test(token)) return (facts) => facts[token];
    throw new Error("Malformed SLA rule expression");
  }

  function unary(): Predicate {
    if (peek() === "!") {
      unaryDepth += 1;
      if (unaryDepth > 32) throw new Error("SLA rule expression has too many negations");
      take();
      const inner = unary();
      unaryDepth -= 1;
      return (facts) => !Boolean(inner(facts));
    }
    return primary();
  }

  function comparison(): Predicate {
    let left = unary();
    const operator = peek();
    if (!["==", "!=", ">=", "<=", ">", "<", "in"].includes(operator ?? "")) return left;
    take();
    const right = unary();
    const prior = left;
    left = (facts) => {
      const a = prior(facts);
      const b = right(facts);
      if (operator === "in") return Array.isArray(b) && b.includes(String(a));
      if (operator === "==") return a === b;
      if (operator === "!=") return a !== b;
      if (typeof a !== "number" || typeof b !== "number") return false;
      if (operator === ">=") return a >= b;
      if (operator === "<=") return a <= b;
      if (operator === ">") return a > b;
      return a < b;
    };
    return left;
  }

  function and(): Predicate {
    let left = comparison();
    while (peek() === "&&") {
      take();
      const right = comparison();
      const prior = left;
      left = (facts) => Boolean(prior(facts)) && Boolean(right(facts));
    }
    return left;
  }

  function or(): Predicate {
    let left = and();
    while (peek() === "||") {
      take();
      const right = and();
      const prior = left;
      left = (facts) => Boolean(prior(facts)) || Boolean(right(facts));
    }
    return left;
  }

  const result = or();
  if (index !== tokens.length) throw new Error("Malformed SLA rule expression");
  return (facts) => Boolean(result(facts));
}
