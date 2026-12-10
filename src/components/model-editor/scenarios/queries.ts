import { type TypedDocumentNode, gql } from '@apollo/client';

import type {
  CreateEditorScenarioMutation,
  CreateEditorScenarioMutationVariables,
  DeleteEditorScenarioMutation,
  DeleteEditorScenarioMutationVariables,
  EditorActivateScenarioMutation,
  EditorActivateScenarioMutationVariables,
  EditorScenariosQuery,
  EditorScenariosQueryVariables,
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
