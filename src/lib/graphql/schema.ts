import { buildSchema, graphql, parse, validate, type ExecutionResult } from "graphql";

import { DEFAULT_PROJECT_SLUG } from "../config/slug";

export const SERVICE_VERSION = "v1";
export const GRAPHQL_QUERY_MAX = 8192;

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
  query: string;
  variables?: Record<string, unknown>;
};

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
    const document = parse(record.query);
    if (validate(schema, document).length > 0) return null;
  } catch {
    return null;
  }

  const prepared: PreparedQuery = { query: record.query };
  if (record.variables && typeof record.variables === "object" && !Array.isArray(record.variables)) {
    prepared.variables = record.variables as Record<string, unknown>;
  }
  return prepared;
}

export function runGraphql(
  query: string,
  variables?: Record<string, unknown>,
  serviceName: string = DEFAULT_PROJECT_SLUG,
): Promise<ExecutionResult> {
  return graphql({
    schema,
    source: query,
    rootValue: {
      service: {
        name: serviceName,
        version: SERVICE_VERSION,
      },
    },
    variableValues: variables,
  });
}
