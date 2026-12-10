import { type TypedDocumentNode, gql } from '@apollo/client';

import type {
  CreateEditorScenarioMutation,
  CreateEditorScenarioMutationVariables,
  DeleteEditorScenarioMutation,
  DeleteEditorScenarioMutationVariables,
  EditorActivateScenarioMutation,
  EditorActivateScenarioMutationVariables,
  EditorResetSessionMutation,
  EditorResetSessionMutationVariables,
  EditorScenarioActionCountQuery,
  EditorScenarioActionCountQueryVariables,
  EditorScenarioValuesQuery,
  EditorScenarioValuesQueryVariables,
  EditorScenariosQuery,
  EditorScenariosQueryVariables,
  EditorSessionValuesQuery,
  EditorSessionValuesQueryVariables,
  EditorSetSessionParameterMutation,
  EditorSetSessionParameterMutationVariables,
  SetEditorScenarioParameterMutation,
  SetEditorScenarioParameterMutationVariables,
  UpdateEditorScenarioMutation,
  UpdateEditorScenarioMutationVariables,
} from '@/common/__generated__/graphql';
import { EDITOR_OPERATION_INFO_FIELDS } from '../queries';

const EDITOR_SCENARIO_FIELDS = gql`
  fragment EditorScenarioFields on ScenarioType {
    id
    uuid
    name
    description
    kind
    isDefault
    isActive
    isSelectable
    allActionsEnabled
    parameterOverrides {
      parameterId
      value
    }
  }
`;

/**
 * The model's scenarios as the editor lists them. Reads whichever slice the
 * editor is showing (draft or the published preview), like the node graph.
 */
export const GET_EDITOR_SCENARIOS: TypedDocumentNode<
  EditorScenariosQuery,
  EditorScenariosQueryVariables
> = gql`
  query EditorScenarios {
    instance {
      id
      model {
        scenarios {
          ...EditorScenarioFields
        }
        # The session's own scenario when it is the custom one: what it changes, and on top of what.
        activeScenario {
          id
          kind
          customizedParameters
          baseScenario {
            id
            uuid
            name
          }
        }
      }
    }
  }
  ${EDITOR_SCENARIO_FIELDS}
`;

/**
 * The scenario mutations write to the draft. A refusal (a role already held, a
 * scenario that belongs to the template, a scenario something still refers
 * to, ...) comes back as `OperationInfo` in the payload, not as a GraphQL error.
 */
export const CREATE_SCENARIO: TypedDocumentNode<
  CreateEditorScenarioMutation,
  CreateEditorScenarioMutationVariables
> = gql`
  mutation CreateEditorScenario($instanceId: ID!, $input: CreateScenarioInput!, $version: UUID) {
    instanceEditor(instanceId: $instanceId, version: $version) {
      createScenario(input: $input) {
        __typename
        ... on ScenarioType {
          ...EditorScenarioFields
        }
        ... on OperationInfo {
          ...EditorOperationInfoFields
        }
      }
    }
  }
  ${EDITOR_SCENARIO_FIELDS}
  ${EDITOR_OPERATION_INFO_FIELDS}
`;

export const UPDATE_SCENARIO: TypedDocumentNode<
  UpdateEditorScenarioMutation,
  UpdateEditorScenarioMutationVariables
> = gql`
  mutation UpdateEditorScenario(
    $instanceId: ID!
    $id: UUID!
    $input: UpdateScenarioInput!
    $version: UUID
  ) {
    instanceEditor(instanceId: $instanceId, version: $version) {
      updateScenario(id: $id, input: $input) {
        __typename
        ... on ScenarioType {
          ...EditorScenarioFields
        }
        ... on OperationInfo {
          ...EditorOperationInfoFields
        }
      }
    }
  }
  ${EDITOR_SCENARIO_FIELDS}
  ${EDITOR_OPERATION_INFO_FIELDS}
`;

/** Returns null when the scenario was deleted, and the reasons when it was not. */
export const DELETE_SCENARIO: TypedDocumentNode<
  DeleteEditorScenarioMutation,
  DeleteEditorScenarioMutationVariables
> = gql`
  mutation DeleteEditorScenario($instanceId: ID!, $id: UUID!, $version: UUID) {
    instanceEditor(instanceId: $instanceId, version: $version) {
      deleteScenario(id: $id) {
        ...EditorOperationInfoFields
      }
    }
  }
  ${EDITOR_OPERATION_INFO_FIELDS}
`;

/**
 * Make a scenario the active one for this session, so that the graph is
 * computed under it. This is session state shared with the public site; it
 * does not change the model.
 */
export const ACTIVATE_SCENARIO: TypedDocumentNode<
  EditorActivateScenarioMutation,
  EditorActivateScenarioMutationVariables
> = gql`
  mutation EditorActivateScenario($id: ID!) {
    activateScenario(id: $id) {
      ok
      activeScenario {
        id
        name
        isActive
      }
    }
  }
`;

/**
 * Change a value in the session, as a visitor's own change does: the graph is
 * computed with it at once, and nothing is stored in the model. The backend
 * refuses a parameter that visitors may not change.
 */
export const SET_SESSION_PARAMETER: TypedDocumentNode<
  EditorSetSessionParameterMutation,
  EditorSetSessionParameterMutationVariables
> = gql`
  mutation EditorSetSessionParameter(
    $id: ID!
    $numberValue: Float
    $boolValue: Boolean
    $stringValue: String
  ) {
    setParameter(
      id: $id
      numberValue: $numberValue
      boolValue: $boolValue
      stringValue: $stringValue
    ) {
      ok
    }
  }
`;

/**
 * Drop the changes the session has made on top of its base scenario: one of
 * them, or all when no id is given. When none are left the backend falls back
 * to the default scenario, so activate the base again afterwards to stay on it.
 */
export const RESET_SESSION: TypedDocumentNode<
  EditorResetSessionMutation,
  EditorResetSessionMutationVariables
> = gql`
  mutation EditorResetSession($id: ID) {
    resetParameter(id: $id) {
      ok
    }
  }
`;

const EDITOR_SCENARIO_PARAMETER = gql`
  fragment EditorScenarioParameter on ParameterInterface {
    __typename
    id
    nodeRelativeId
    label
    description
    owner
    isCustomizable
    ... on BoolParameterType {
      boolValue: value
      boolDefault: defaultValue
    }
    ... on NumberParameterType {
      numberValue: value
      numberDefault: defaultValue
      minValue
      maxValue
      step
      unit {
        id
        short
      }
    }
    ... on StringParameterType {
      stringValue: value
      stringDefault: defaultValue
    }
    ... on ChoiceParameterType {
      choiceValue: value
      choiceDefault: defaultValue
      choices {
        id
        label
      }
    }
  }
`;

/**
 * What one scenario computes with: each action's switch and own parameters,
 * and the global parameters, at their effective values in that scenario.
 *
 * Send this with `fetchPolicy: 'no-cache'`. Parameters and actions are cached
 * by id, so a cached result would overwrite the values of the session's
 * active scenario with those of the scenario being inspected.
 */
export const GET_SCENARIO_VALUES: TypedDocumentNode<
  EditorScenarioValuesQuery,
  EditorScenarioValuesQueryVariables
> = gql`
  query EditorScenarioValues($scenario: ID!) {
    instance {
      id
      actionGroups {
        id
        name
        order
      }
      model(scenario: $scenario) {
        parameters {
          ...EditorScenarioParameter
        }
        actions {
          id
          name
          isEnabled
          group {
            id
          }
          parameters {
            ...EditorScenarioParameter
          }
        }
      }
    }
  }
  ${EDITOR_SCENARIO_PARAMETER}
`;

/**
 * The values the session computes with right now, which for a custom scenario
 * include the visitor's own changes. Send it with `fetchPolicy: 'no-cache'`.
 */
export const GET_SESSION_VALUES: TypedDocumentNode<
  EditorSessionValuesQuery,
  EditorSessionValuesQueryVariables
> = gql`
  query EditorSessionValues {
    instance {
      id
      model {
        parameters {
          ...EditorScenarioParameter
        }
        actions {
          id
          name
          isEnabled
          parameters {
            ...EditorScenarioParameter
          }
        }
      }
    }
  }
  ${EDITOR_SCENARIO_PARAMETER}
`;

/**
 * Which actions are on in one scenario, for the figure on its row in the
 * list. Like `GET_SCENARIO_VALUES`, send it with `fetchPolicy: 'no-cache'`.
 */
export const GET_SCENARIO_ACTION_COUNT: TypedDocumentNode<
  EditorScenarioActionCountQuery,
  EditorScenarioActionCountQueryVariables
> = gql`
  query EditorScenarioActionCount($scenario: ID!) {
    instance {
      id
      model(scenario: $scenario) {
        actions {
          id
          isEnabled
        }
      }
    }
  }
`;

/** Set (or, with `reset`, clear) the value one scenario gives a parameter. */
export const SET_SCENARIO_PARAMETER: TypedDocumentNode<
  SetEditorScenarioParameterMutation,
  SetEditorScenarioParameterMutationVariables
> = gql`
  mutation SetEditorScenarioParameter(
    $instanceId: ID!
    $parameterId: String!
    $value: JSON
    $scenarioId: String!
    $reset: Boolean!
    $version: UUID
  ) {
    instanceEditor(instanceId: $instanceId, version: $version) {
      setInstanceParameter(
        parameterId: $parameterId
        value: $value
        scenarioId: $scenarioId
        reset: $reset
      ) {
        __typename
        ... on InstanceType {
          id
        }
        ... on OperationInfo {
          ...EditorOperationInfoFields
        }
      }
    }
  }
  ${EDITOR_OPERATION_INFO_FIELDS}
`;
