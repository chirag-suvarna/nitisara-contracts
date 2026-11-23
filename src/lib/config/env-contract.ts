const PLATFORM_ENV = new Set(["NODE_ENV", "VERCEL_ENV", "NEXT_PHASE", "NEXT_RUNTIME"]);
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;

export function missingEnvExampleNames(sources: readonly string[], example: string): string[] {
  const declared = new Set([...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]));
  const referenced = new Set<string>();
  const addMatches = (source: string, pattern: RegExp, index = 1) => {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) {
      const name = match[index];
      if (name && ENV_NAME.test(name) && !PLATFORM_ENV.has(name)) referenced.add(name);
    }
  };

  for (const source of sources) {
    addMatches(source, /\bprocess\.env\.([A-Z][A-Z0-9_]*)/g);
    addMatches(source, /\bprocess\.env\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\]/g);
    addMatches(source, /\benv\.([A-Z][A-Z0-9_]*)/g);
    addMatches(source, /\benvText\(\s*[^,\n]+,\s*["']([A-Z][A-Z0-9_]*)["']/g);

    const readiness = source.match(/const REQUIRED\s*:[\s\S]*?=\s*\[([\s\S]*?)\];/);
    if (readiness) addMatches(readiness[1], /["']([A-Z][A-Z0-9_]*)["']/g);
    const missingEnv = source.match(/(?:const|let) missingEnv\s*=\s*\[([\s\S]*?)\]/);
    if (missingEnv) addMatches(missingEnv[1], /["']([A-Z][A-Z0-9_]*)["']/g);
  }

  return [...referenced].filter((name) => !declared.has(name)).sort();
}
