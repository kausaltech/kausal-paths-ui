type OperationMessage = {
  message: string;
  field?: string | null;
};

export type MutationPayload =
  | {
      __typename: string;
      messages?: ReadonlyArray<OperationMessage>;
    }
  | null
  | undefined;

/**
 * Return the problem a mutation payload reports, or null if it reports none.
 *
 * The backend's mutations answer with their result type, or with `OperationInfo`
 * carrying messages when Django refused the change. A mutation without a result
 * answers null on success. Validation and permission errors arrive as GraphQL
 * errors instead, which Apollo throws, so callers must also catch.
 */
export function operationError(payload: MutationPayload, fallback: string): string | null {
  if (payload?.__typename !== 'OperationInfo') return null;
  const messages = payload.messages ?? [];
  if (messages.length === 0) return fallback;
  return messages.map((m) => (m.field ? `${m.field}: ${m.message}` : m.message)).join('; ');
}

export function personDisplayName(user: {
  email: string;
  firstName: string;
  lastName: string;
}): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.email;
}
