import {
  buildSchema,
  execute,
  Kind,
  parse,
  validate,
  type DocumentNode,
  type ExecutionResult,
  type FragmentDefinitionNode,
  type SelectionSetNode,
} from "graphql";

import { DEFAULT_PROJECT_SLUG } from "../config/slug";

export const SERVICE_VERSION = "v1";
export const GRAPHQL_QUERY_MAX = 8192;
export const GRAPHQL_TOKEN_MAX = 512;
export const GRAPHQL_FIELD_MAX = 64;
export const GRAPHQL_ALIAS_MAX = 32;
export const GRAPHQL_DEPTH_MAX = 8;

export const schema = buildSchema(`
  """Identity of this process. It exposes no stored records."""
  type ServiceStatus {
    """Stable service name."""
    name: String!
    """API version served by this process."""
    version: String!
  }

  """Read-only status queries."""
  type Query {
    """Current service identity."""
    service: ServiceStatus!
  }
`);

export type PreparedQuery = {
  document: DocumentNode;
  variables?: Record<string, unknown>;
};

function withinQueryBudget(document: DocumentNode): boolean {
  const fragments = new Map<string, FragmentDefinitionNode>();
  const operations = document.definitions.filter((definition) => definition.kind === Kind.OPERATION_DEFINITION);
  for (const definition of document.definitions) {
    if (definition.kind === Kind.FRAGMENT_DEFINITION) fragments.set(definition.name.value, definition);
  }
  if (operations.length !== 1) return false;

  let fields = 0;
  let aliases = 0;
  const activeFragments = new Set<string>();

  function inspect(selectionSet: SelectionSetNode, depth: number): boolean {
    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind.FIELD) {
        fields += 1;
        if (selection.alias) aliases += 1;
        const fieldDepth = depth + 1;
        if (fields > GRAPHQL_FIELD_MAX || aliases > GRAPHQL_ALIAS_MAX || fieldDepth > GRAPHQL_DEPTH_MAX) return false;
        if (selection.selectionSet && !inspect(selection.selectionSet, fieldDepth)) return false;
        continue;
      }

      if (selection.kind === Kind.INLINE_FRAGMENT) {
        if (!inspect(selection.selectionSet, depth + 1)) return false;
        continue;
      }

      const name = selection.name.value;
      const fragment = fragments.get(name);
      if (!fragment || activeFragments.has(name)) continue;
      activeFragments.add(name);
      const withinBudget = inspect(fragment.selectionSet, depth + 1);
      activeFragments.delete(name);
      if (!withinBudget) return false;
    }
    return true;
  }

  const operation = operations[0];
  return operation?.kind === Kind.OPERATION_DEFINITION && inspect(operation.selectionSet, 0);
}

export function prepareGraphql(input: unknown): PreparedQuery | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  if (typeof record.query !== "string" || record.query.length === 0 || record.query.length > GRAPHQL_QUERY_MAX) {
    return null;
  }
  if (record.variables != null && (typeof record.variables !== "object" || Array.isArray(record.variables))) {
    return null;
  }

  try {
    const document = parse(record.query, {
      noLocation: true,
      maxLexicalTokens: GRAPHQL_TOKEN_MAX,
      maxSourceLength: GRAPHQL_QUERY_MAX,
    });
    if (validate(schema, document).length > 0 || !withinQueryBudget(document)) return null;
    const prepared: PreparedQuery = { document };
    if (record.variables && typeof record.variables === "object" && !Array.isArray(record.variables)) {
      prepared.variables = record.variables as Record<string, unknown>;
    }
    return prepared;
  } catch {
    return null;
  }
}

export async function runGraphql(
  prepared: PreparedQuery,
  serviceName: string = DEFAULT_PROJECT_SLUG,
): Promise<ExecutionResult> {
  return await execute({
    schema,
    document: prepared.document,
    rootValue: {
      service: {
        name: serviceName,
        version: SERVICE_VERSION,
      },
    },
    variableValues: prepared.variables,
  });
}
