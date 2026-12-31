import { useApolloClient } from '@apollo/client/react';
import * as Sentry from '@sentry/nextjs';

import type {
  CreateScenarioInput,
  EditorScenarioFieldsFragment,
} from '@/common/__generated__/graphql';
import { useEditorApolloContext } from '../useEditorApolloContext';
import {
  ACTIVATE_SCENARIO,
  GET_SCENARIO_VALUES,
  GET_SESSION_VALUES,
  RESET_SESSION,
  SET_SESSION_PARAMETER,
} from './queries';
import {
  type ScenarioDraft,
  type ValueChange,
  clearDraft,
  clearDraftProperties,
  setDraftValue,
} from './state';
import { useScenarioMutations } from './useScenarioMutations';
import { type Value, effectiveValues, sameValue } from './values';

type Scenario = EditorScenarioFieldsFragment;

/** The queries behind the output preview: a node's output, and an action's impact on a node. */
const OUTPUT_PREVIEW_QUERIES: ReadonlySet<string> = new Set(['NodeOutputData', 'ActionNodeImpact']);

/**
 * The session's unsaved changes: the scenario they were made on top of, and
 * the parameters they change. They come from trying things out on the graph.
 * The backend calls this the custom scenario; the editor presents it as the
 * base scenario, modified.
 */
export type SessionScenario = {
  /** What `activateScenario` and `model(scenario:)` take for the base. */
  baseId: string;
  baseUuid: string;
  baseName: string;
  parameterIds: readonly string[];
};

/**
 * Everything unsaved on one scenario: the edits made in its panel
 * (`draft`), and the session's changes when they were made on this scenario.
 * Where both change the same value, the panel's edit is the later one and wins.
 */
export type UnsavedChanges = {
  scenario: Scenario;
  draft: ScenarioDraft;
  session: SessionScenario | null;
};

/** The session's changes that a panel edit does not replace. */
export function sessionOnlyIds(unsaved: UnsavedChanges): string[] {
  return (unsaved.session?.parameterIds ?? []).filter((id) => !(id in unsaved.draft.values));
}

export function unsavedCount(unsaved: UnsavedChanges): number {
  return (
    Object.keys(unsaved.draft.properties).length +
    Object.keys(unsaved.draft.values).length +
    sessionOnlyIds(unsaved).length
  );
}

/**
 * Save and discard for a scenario's unsaved changes.
 *
 * The backend has no single operation for a save, so it is done in steps, one
 * write per changed value. It is not atomic. Each save returns `notStored`:
 * the parameters whose value the scenario does not compute with afterwards,
 * whether because a write failed or because the backend dropped the value.
 * Those changes stay unsaved, so that they can be tried again.
 */
export function useUnsavedActions() {
  const client = useApolloClient();
  const editorContext = useEditorApolloContext();
  const { createScenario, updateScenario, setParameter } = useScenarioMutations();

  /** Fetch again the computed outputs that are on screen, such as the output preview's. */
  function refetchOutputPreviews(): void {
    // Only the ones in use: Apollo warns about a name that no query has.
    const include = [...client.getObservableQueries('active')]
      .map((query) => query.queryName)
      .filter((name) => name !== undefined)
      .filter((name) => OUTPUT_PREVIEW_QUERIES.has(name));
    if (include.length > 0) void client.refetchQueries({ include });
  }

  /** The values the session computes with now, its own changes included. */
  async function readSession(): Promise<Map<string, Value | null>> {
    const current = await client.query({
      query: GET_SESSION_VALUES,
      context: editorContext,
      fetchPolicy: 'no-cache',
    });
    if (!current.data) throw new Error('Could not read the values of the session');
    return effectiveValues(current.data.instance.model);
  }

  /** The value changes to write: the session's, then the panel's on top. */
  async function collect(unsaved: UnsavedChanges): Promise<Map<string, ValueChange>> {
    const changes = new Map<string, ValueChange>();
    const ids = sessionOnlyIds(unsaved);
    if (ids.length > 0) {
      const current = await readSession();
      for (const parameterId of ids) {
        const value = current.get(parameterId);
        if (value === undefined || value === null) {
          Sentry.captureMessage('Skipping a session parameter whose value cannot be read', {
            level: 'warning',
            extra: { parameterId },
          });
          continue;
        }
        changes.set(parameterId, { value });
      }
    }
    for (const [parameterId, change] of Object.entries(unsaved.draft.values)) {
      changes.set(parameterId, change);
    }
    return changes;
  }

  /**
   * Write value changes onto a scenario, then compare what it computes with:
   * a write that succeeds can still be dropped by the backend (a value equal
   * to the parameter's own default). Returns the ids stored and those not stored.
   */
  async function write(
    target: { uuid: string; id: string },
    changes: Map<string, ValueChange>,
    expected: readonly string[]
  ): Promise<{ stored: string[]; notStored: string[] }> {
    // A change that could not be collected was never written.
    const notStored = expected.filter((parameterId) => !changes.has(parameterId));
    const written: string[] = [];
    for (const [parameterId, change] of changes) {
      try {
        await setParameter(target.uuid, parameterId, change);
        written.push(parameterId);
      } catch {
        notStored.push(parameterId);
      }
    }
    const valuesWritten = written.filter((parameterId) => {
      const change = changes.get(parameterId);
      return change !== undefined && 'value' in change;
    });
    if (valuesWritten.length > 0) {
      const saved = await client.query({
        query: GET_SCENARIO_VALUES,
        variables: { scenario: target.id },
        context: editorContext,
        fetchPolicy: 'no-cache',
      });
      if (!saved.data) throw new Error('Could not read the values of the scenario');
      const current = effectiveValues(saved.data.instance.model);
      for (const parameterId of valuesWritten) {
        const change = changes.get(parameterId);
        if (change === undefined || !('value' in change)) continue;
        if (!sameValue(current.get(parameterId) ?? null, change.value)) notStored.push(parameterId);
      }
    }
    return { stored: written.filter((id) => !notStored.includes(id)), notStored };
  }

  /** Drop the session's changes and go back to the scenario they were made on. */
  async function dropSession(session: SessionScenario): Promise<void> {
    await client.mutate({ mutation: RESET_SESSION, context: editorContext });
    // Resetting leaves the session on the default scenario, whatever the base was.
    await client.mutate({
      mutation: ACTIVATE_SCENARIO,
      variables: { id: session.baseId },
      context: editorContext,
      refetchQueries: 'active',
      awaitRefetchQueries: true,
    });
  }

  /** After a save: drop the session's changes, except the ones that were not stored. */
  async function dropStoredFromSession(
    session: SessionScenario,
    notStored: readonly string[]
  ): Promise<void> {
    const toDrop = session.parameterIds.filter((id) => !notStored.includes(id));
    if (toDrop.length === session.parameterIds.length) {
      await dropSession(session);
      return;
    }
    // One by one: the session stays on its scenario as long as it has a change left.
    for (const id of toDrop) {
      await client.mutate({ mutation: RESET_SESSION, variables: { id }, context: editorContext });
    }
    await client.refetchQueries({ include: 'active' });
  }

  /**
   * Drop one of the session's changes. When it was the last, the backend
   * leaves the session on the default scenario, so go back to the base.
   */
  async function dropSessionOne(session: SessionScenario, parameterId: string): Promise<void> {
    await client.mutate({
      mutation: RESET_SESSION,
      variables: { id: parameterId },
      context: editorContext,
    });
    if (session.parameterIds.every((id) => id === parameterId)) {
      await client.mutate({
        mutation: ACTIVATE_SCENARIO,
        variables: { id: session.baseId },
        context: editorContext,
        refetchQueries: 'active',
        awaitRefetchQueries: true,
      });
    } else {
      await client.refetchQueries({ include: 'active' });
    }
  }

  return {
    /**
     * Change a value of the scenario on the graph, in the session: the graph
     * shows it at once and it stays unsaved. Rejects for a parameter that
     * visitors may not change, which the session does not hold.
     */
    async setSessionValue(this: void, parameterId: string, value: Value): Promise<void> {
      const result = await client.mutate({
        mutation: SET_SESSION_PARAMETER,
        variables: {
          id: parameterId,
          boolValue: typeof value === 'boolean' ? value : undefined,
          numberValue: typeof value === 'number' ? value : undefined,
          stringValue: typeof value === 'string' ? value : undefined,
        },
        context: editorContext,
      });
      if (!result.data?.setParameter.ok) throw new Error('The session did not take the value');
      // Not awaited: computing the outputs can be slow, and the edited row is
      // disabled until this function is done.
      refetchOutputPreviews();
      await client.refetchQueries({
        include: ['EditorScenarios', 'EditorSessionValues', 'NodeGraph'],
      });
    },

    /** Store every unsaved change in the scenario. One that is not stored stays unsaved. */
    async save(this: void, unsaved: UnsavedChanges): Promise<{ notStored: string[] }> {
      const { scenario, draft, session } = unsaved;
      // Read the session first: if this fails, nothing has been written.
      const changes = await collect(unsaved);
      // Properties first: if the backend refuses them, no value has been written either.
      if (Object.keys(draft.properties).length > 0) {
        await updateScenario(scenario.uuid, draft.properties);
        clearDraftProperties(scenario.uuid);
      }
      const expected = [...sessionOnlyIds(unsaved), ...Object.keys(draft.values)];
      const { stored, notStored } = await write(scenario, changes, expected);
      for (const parameterId of stored) setDraftValue(scenario.uuid, parameterId, undefined);
      if (session) await dropStoredFromSession(session, notStored);
      else await client.refetchQueries({ include: 'active' });
      return { notStored };
    },

    /** Make another scenario the one on the graph. */
    async activate(this: void, scenarioId: string): Promise<void> {
      await client.mutate({
        mutation: ACTIVATE_SCENARIO,
        variables: { id: scenarioId },
        context: editorContext,
        refetchQueries: 'active',
        awaitRefetchQueries: true,
      });
    },

    /**
     * Drop every unsaved change of a scenario and make another one the scenario
     * on the graph, without going back to the first in between.
     */
    async discardAndActivate(
      this: void,
      unsaved: UnsavedChanges,
      scenarioId: string
    ): Promise<void> {
      clearDraft(unsaved.scenario.uuid);
      if (unsaved.session) {
        await client.mutate({ mutation: RESET_SESSION, context: editorContext });
      }
      await client.mutate({
        mutation: ACTIVATE_SCENARIO,
        variables: { id: scenarioId },
        context: editorContext,
        refetchQueries: 'active',
        awaitRefetchQueries: true,
      });
    },

    /** Drop every unsaved change. */
    async discard(this: void, unsaved: UnsavedChanges): Promise<void> {
      clearDraft(unsaved.scenario.uuid);
      if (unsaved.session) await dropSession(unsaved.session);
    },

    /**
     * Store the scenario with its unsaved value changes as a new scenario: a
     * copy of it with the changes written on top. This leaves the original and
     * its unsaved changes as they are; the caller moves on to the new scenario.
     * Unsaved properties are not carried over; the new scenario gets its own.
     * A change that was not stored becomes an unsaved change of the new scenario,
     * as the caller drops the original's.
     */
    async saveAsNew(
      this: void,
      input: Omit<CreateScenarioInput, 'copyFrom'>,
      unsaved: UnsavedChanges
    ): Promise<{ uuid: string; id: string; notStored: string[] }> {
      // Read the session first: if this fails, nothing has been created.
      const changes = await collect(unsaved);
      const created = await createScenario({ ...input, copyFrom: unsaved.scenario.uuid });
      const expected = [...sessionOnlyIds(unsaved), ...Object.keys(unsaved.draft.values)];
      const { notStored } = await write(created, changes, expected);
      for (const parameterId of notStored) {
        const change = changes.get(parameterId);
        if (change) setDraftValue(created.uuid, parameterId, change);
      }
      return { uuid: created.uuid, id: created.id, notStored };
    },

    /**
     * Create a scenario that starts as a copy of the default scenario.
     *
     * The copy names the actions whose state differs from `allActionsEnabled`,
     * so the flag does not change what it computes. It matters later: the
     * backend drops an action's value that equals the model's own, and the
     * action then takes the flag's state. With the flag on the side most actions
     * are on in the default scenario, that is the right state for most of them.
     */
    async createFromDefault(
      this: void,
      input: Omit<CreateScenarioInput, 'copyFrom' | 'allActionsEnabled'>,
      defaultScenario: Scenario
    ): Promise<{ uuid: string; id: string }> {
      const current = await client.query({
        query: GET_SCENARIO_VALUES,
        variables: { scenario: defaultScenario.id },
        context: editorContext,
        fetchPolicy: 'no-cache',
      });
      if (!current.data) throw new Error('Could not read the values of the default scenario');
      const { actions } = current.data.instance.model;
      const enabledCount = actions.filter((action) => action.isEnabled).length;
      return createScenario({
        ...input,
        copyFrom: defaultScenario.uuid,
        allActionsEnabled: enabledCount * 2 > actions.length,
      });
    },

    /** Store one unsaved value change. `stored` is false when the scenario does not compute with it. */
    async saveOne(
      this: void,
      unsaved: UnsavedChanges,
      parameterId: string
    ): Promise<{ stored: boolean }> {
      const { scenario, draft, session } = unsaved;
      const only: UnsavedChanges = {
        scenario,
        draft: {
          properties: {},
          values: parameterId in draft.values ? { [parameterId]: draft.values[parameterId] } : {},
        },
        session: session && {
          ...session,
          parameterIds: session.parameterIds.filter((id) => id === parameterId),
        },
      };
      const changes = await collect(only);
      const { notStored } = await write(scenario, changes, [parameterId]);
      const stored = notStored.length === 0;
      if (stored) setDraftValue(scenario.uuid, parameterId, undefined);
      if (stored && session?.parameterIds.includes(parameterId)) {
        await dropSessionOne(session, parameterId);
      } else {
        await client.refetchQueries({ include: 'active' });
      }
      return { stored };
    },

    /** Drop one unsaved value change: the panel's edit if there is one, else the session's. */
    async discardOne(this: void, unsaved: UnsavedChanges, parameterId: string): Promise<void> {
      if (parameterId in unsaved.draft.values) {
        setDraftValue(unsaved.scenario.uuid, parameterId, undefined);
        return;
      }
      if (unsaved.session) await dropSessionOne(unsaved.session, parameterId);
    },
  };
}
