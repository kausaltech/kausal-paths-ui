import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { OperationTypeNode } from 'graphql';

import {
  REPO_ROOT,
  collectDefinedOperations,
  findStringRefetches,
  listSourceFiles,
} from './graphqlOperations.ts';

void describe('findStringRefetches', () => {
  void it('finds operation names in every refetch form', () => {
    const source = `
      const names = ['FromVariable'];
      const refetchQueries = ['Shorthand'];
      client.refetchQueries({ include: ['Include'] });
      client.refetchQueries({ include: 'active' });
      useMutation(MUTATION, { refetchQueries: ['Option', GET_DOC, { query: GET_DOC, variables: { id: 'x' } }] });
      useMutation(MUTATION, { refetchQueries });
      useMutation(MUTATION, { refetchQueries: names });
      useMutation(MUTATION, { refetchQueries: () => ['Callback'] });
      void (['NotARefetch']);
    `;
    assert.deepEqual(
      findStringRefetches('example.ts', source)
        .map((r) => r.name)
        .sort(),
      ['Callback', 'FromVariable', 'Include', 'Option', 'Shorthand']
    );
  });
});

void describe('refetchQueries operation names', () => {
  const definedOperations = collectDefinedOperations();
  const refetches = listSourceFiles().flatMap((file) =>
    findStringRefetches(path.relative(REPO_ROOT, file), readFileSync(file, 'utf8'))
  );

  void it('finds the operations defined in the source', () => {
    assert.ok(definedOperations.size > 0);
  });

  // Apollo silently ignores names that match no active query, so a renamed
  // operation would otherwise go unnoticed.
  void it('only names queries that exist', () => {
    const invalid = refetches.flatMap(({ name, location }) => {
      const definitions = definedOperations.get(name);
      if (!definitions) return [`${location}: no GraphQL operation is named "${name}"`];
      if (definitions.some((op) => op.operation !== OperationTypeNode.QUERY)) {
        return [
          `${location}: "${name}" is not (only) a query: ${definitions.map((op) => `${op.operation} at ${op.file}`).join(', ')}`,
        ];
      }
      return [];
    });
    assert.deepEqual(invalid, [], 'Prefer passing the query documents over operation-name strings');
  });
});
