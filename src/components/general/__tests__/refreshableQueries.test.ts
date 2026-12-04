import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import {
  REPO_ROOT,
  collectDefinedOperations,
  resolveDocumentArrayNames,
} from '../../../queries/__tests__/graphqlOperations.ts';

const MODULE_PATH = path.join(REPO_ROOT, 'src/components/general/refreshableQueries.ts');

void describe('RefreshPrompt refetched queries', () => {
  const definedOperations = collectDefinedOperations();
  const entries = resolveDocumentArrayNames(MODULE_PATH, 'REFRESHABLE_QUERIES');

  void it('refetches at least one query', () => {
    assert.ok(entries.length > 0);
  });

  for (const { name, location } of entries) {
    void it(`"${name}" names a query defined in the source`, () => {
      const definitions = definedOperations.get(name);
      assert.ok(
        definitions,
        `${location}: no GraphQL operation named "${name}" exists, so refetchQueries would silently skip it`
      );
      assert.deepEqual(
        definitions.map((op) => op.operation),
        ['query'],
        `${location}: expected exactly one query named "${name}", found ${definitions.map((op) => `${op.operation} at ${op.file}`).join(', ')}`
      );
    });
  }
});
