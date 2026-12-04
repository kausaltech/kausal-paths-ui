import { type DocumentNode, getOperationAST } from 'graphql';

import { GET_NODE_VISUALIZATIONS } from '@/queries/getNodeVisualizations';
import GET_OUTCOME_NODE from '@/queries/getOutcomeNode';
import GET_PAGE from '@/queries/getPage';

/**
 * Queries that the refresh prompt refetches when the user asks for the latest data.
 *
 * Add the query documents themselves here, not their operation names as strings:
 * Apollo silently ignores names that match no active query, so a hand-typed name
 * goes stale without any error when the operation is renamed.
 */
export const REFRESHABLE_QUERIES: readonly DocumentNode[] = [
  GET_PAGE,
  GET_NODE_VISUALIZATIONS,
  GET_OUTCOME_NODE,
];

export function getQueryName(document: DocumentNode): string {
  const name = getOperationAST(document)?.name?.value;
  if (!name) {
    throw new Error('Refetched queries must contain exactly one named operation');
  }
  return name;
}

/** Operation names of `REFRESHABLE_QUERIES`, for `refetchQueries({ include })`. */
export const REFRESHABLE_QUERY_NAMES: readonly string[] = REFRESHABLE_QUERIES.map(getQueryName);
