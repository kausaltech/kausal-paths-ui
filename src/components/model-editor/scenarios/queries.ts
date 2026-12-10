import { type TypedDocumentNode, gql } from '@apollo/client';

import type {
  EditorScenariosQuery,
  EditorScenariosQueryVariables,
} from '@/common/__generated__/graphql';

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
      }
    }
  }
`;
