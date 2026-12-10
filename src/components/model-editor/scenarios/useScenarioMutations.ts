import { useMemo } from 'react';

import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation } from '@apollo/client/react';

import type {
  CreateScenarioInput,
  SetEditorScenarioParameterMutationVariables,
  UpdateScenarioInput,
} from '@/common/__generated__/graphql';
import { useInstance } from '@/common/instance';
import { draftHeadTokenVar, staleVersionNotificationVar } from '../queries';
import { useEditorApolloContext } from '../useEditorApolloContext';
import {
  CREATE_SCENARIO,
  DELETE_SCENARIO,
  SET_SCENARIO_PARAMETER,
  UPDATE_SCENARIO,
} from './queries';

/** The backend refused the change; `message` is its reason, meant for the user. */
export class ScenarioRejectedError extends Error {}

type OperationMessages = { messages: readonly { message: string }[] };

function rejection(info: OperationMessages): ScenarioRejectedError {
  return new ScenarioRejectedError(info.messages.map((m) => m.message).join('\n'));
}

/** What a scenario write changes for the rest of the editor. */
const SCENARIO_QUERIES = ['EditorScenarios', 'EditorPublishState', 'EditorActiveScenario'];

/** As above, for a write that can change which actions are on: the list's figures follow. */
const VALUE_QUERIES = [...SCENARIO_QUERIES, 'EditorScenarioActionCount'];

/**
 * Create, update and delete the model's scenarios. Each function handles the
 * editor's write plumbing (draft-head version token, stale-version notice),
 * refetches the scenario list, and throws `ScenarioRejectedError` with the
 * backend's reason when the change is refused.
 */
export function useScenarioMutations() {
  const instance = useInstance();
  const client = useApolloClient();
  const editorContext = useEditorApolloContext();
  const [createMutation] = useMutation(CREATE_SCENARIO);
  const [updateMutation] = useMutation(UPDATE_SCENARIO);
  const [deleteMutation] = useMutation(DELETE_SCENARIO);
  const [setParameterMutation] = useMutation(SET_SCENARIO_PARAMETER);

  return useMemo(() => {
    const instanceId = instance.id;

    /** Raise the stale-version notice when another tab won the race, then rethrow. */
    async function write<T>(run: () => Promise<T>): Promise<T> {
      try {
        return await run();
      } catch (err) {
        const isStale =
          CombinedGraphQLErrors.is(err) &&
          err.errors.some((e) => e.extensions?.code === 'stale_version');
        if (isStale) {
          staleVersionNotificationVar(true);
          void client.refetchQueries({ include: ['EditorPublishState'] });
        }
        throw err;
      }
    }

    const options = {
      context: editorContext,
      awaitRefetchQueries: true,
    };

    return {
      /** Returns the created scenario's UUID and the id that `model(scenario:)` takes. */
      async createScenario(
        this: void,
        input: CreateScenarioInput
      ): Promise<{ uuid: string; id: string }> {
        const result = await write(() =>
          createMutation({
            ...options,
            variables: { instanceId, input, version: draftHeadTokenVar() },
            refetchQueries: SCENARIO_QUERIES,
          })
        );
        const payload = result.data?.instanceEditor.createScenario;
        if (payload?.__typename === 'OperationInfo') throw rejection(payload);
        if (!payload) throw new Error('No scenario returned');
        return { uuid: payload.uuid, id: payload.id };
      },

      /**
       * @param refetchGraph the scenario is the active one, so the graph's numbers may change
       */
      async updateScenario(
        this: void,
        id: string,
        input: UpdateScenarioInput,
        { refetchGraph = false }: { refetchGraph?: boolean } = {}
      ): Promise<void> {
        const result = await write(() =>
          updateMutation({
            ...options,
            variables: { instanceId, id, input, version: draftHeadTokenVar() },
            refetchQueries: refetchGraph ? [...VALUE_QUERIES, 'NodeGraph'] : VALUE_QUERIES,
          })
        );
        const payload = result.data?.instanceEditor.updateScenario;
        if (payload?.__typename === 'OperationInfo') throw rejection(payload);
      },

      async deleteScenario(this: void, id: string): Promise<void> {
        const result = await write(() =>
          deleteMutation({
            ...options,
            variables: { instanceId, id, version: draftHeadTokenVar() },
            refetchQueries: SCENARIO_QUERIES,
          })
        );
        const payload = result.data?.instanceEditor.deleteScenario;
        if (payload) throw rejection(payload);
      },

      /**
       * Set the value a scenario gives a parameter, or with `reset` remove it so
       * that the scenario follows the default again. An action's own parameter
       * is addressed as `<action id>.<parameter id>`.
       *
       * @param refetchGraph the scenario is the active one, so the graph's numbers change
       */
      async setParameter(
        this: void,
        scenarioId: string,
        parameterId: string,
        change: { value: boolean | number | string } | { reset: true },
        { refetchGraph = false }: { refetchGraph?: boolean } = {}
      ): Promise<void> {
        const reset = 'reset' in change;
        const result = await write(() =>
          setParameterMutation({
            ...options,
            variables: {
              instanceId,
              parameterId,
              scenarioId,
              // The generated JSON scalar type admits objects and arrays only; the
              // setter takes the parameter's bare value.
              value: (reset
                ? null
                : change.value) as SetEditorScenarioParameterMutationVariables['value'],
              reset,
              version: draftHeadTokenVar(),
            },
            refetchQueries: refetchGraph ? [...VALUE_QUERIES, 'NodeGraph'] : VALUE_QUERIES,
          })
        );
        const payload = result.data?.instanceEditor.setInstanceParameter;
        if (payload?.__typename === 'OperationInfo') throw rejection(payload);
      },
    };
  }, [
    instance.id,
    client,
    editorContext,
    createMutation,
    updateMutation,
    deleteMutation,
    setParameterMutation,
  ]);
}
