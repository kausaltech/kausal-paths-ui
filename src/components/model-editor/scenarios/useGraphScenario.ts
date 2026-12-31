import { useQuery, useReactiveVar } from '@apollo/client/react';

import {
  type EditorScenarioFieldsFragment,
  type EditorScenariosQuery,
  ScenarioKind,
} from '@/common/__generated__/graphql';
import { useEditorApolloContext } from '../useEditorApolloContext';
import { GET_EDITOR_SCENARIOS } from './queries';
import { draftOf, scenarioDraftsVar } from './state';
import type { SessionScenario, UnsavedChanges } from './useSaveSessionScenario';

type ActiveScenario = EditorScenariosQuery['instance']['model']['activeScenario'];

/** The session's own changes on top of a scenario: the custom scenario, with a known base. */
function sessionScenario(active: ActiveScenario | undefined): SessionScenario | null {
  // The session can be left on its custom scenario with no changes: it then
  // computes exactly what its base does, and `parameterIds` is empty.
  if (active?.kind !== ScenarioKind.Custom || !active.baseScenario) return null;
  return {
    baseId: active.baseScenario.id,
    baseUuid: active.baseScenario.uuid,
    baseName: active.baseScenario.name,
    parameterIds: active.customizedParameters,
  };
}

/**
 * The model's scenarios, and the one the graph is computed from together with
 * everything unsaved on it. The visitor's custom scenario lives in the session
 * rather than in the model, so it is not a scenario of its own here: its
 * changes are unsaved changes to the scenario they were made on.
 *
 * @param keepFresh fetch again on mount; for the one place that is always
 *   mounted, so that the others can read what it keeps current
 */
export function useGraphScenario({ keepFresh = false }: { keepFresh?: boolean } = {}) {
  const editorContext = useEditorApolloContext();
  const { data, loading, error } = useQuery(GET_EDITOR_SCENARIOS, {
    fetchPolicy: keepFresh ? 'cache-and-network' : 'cache-first',
    context: editorContext,
  });
  const drafts = useReactiveVar(scenarioDraftsVar);
  const scenarios: readonly EditorScenarioFieldsFragment[] = (
    data?.instance.model.scenarios ?? []
  ).filter((scenario) => scenario.kind !== ScenarioKind.Custom);
  const active = data?.instance.model.activeScenario;
  const session = sessionScenario(active);
  const graphScenario =
    scenarios.find((item) => (session ? item.uuid === session.baseUuid : item.isActive)) ?? null;
  const unsaved: UnsavedChanges | null = graphScenario
    ? { scenario: graphScenario, draft: draftOf(drafts, graphScenario.uuid), session }
    : null;

  return {
    scenarios,
    /** The scenario the graph is computed from; null while loading or when the session has none of the model's. */
    graphScenario,
    /** Everything unsaved on `graphScenario`. */
    unsaved,
    loading,
    error,
  };
}
