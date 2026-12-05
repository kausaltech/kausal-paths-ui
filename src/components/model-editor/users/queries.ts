import { type TypedDocumentNode, gql } from '@apollo/client';

import type {
  AddPersonGroupMemberMutation,
  AddPersonGroupMemberMutationVariables,
  CreatePersonGroupMutation,
  CreatePersonGroupMutationVariables,
  DeletePersonGroupMutation,
  DeletePersonGroupMutationVariables,
  InstancePersonGroupsQuery,
  InstancePersonGroupsQueryVariables,
  RemovePersonGroupMemberMutation,
  RemovePersonGroupMemberMutationVariables,
  RenamePersonGroupMutation,
  RenamePersonGroupMutationVariables,
} from '@/common/__generated__/graphql';

const OPERATION_MESSAGES = gql`
  fragment PersonGroupOperationMessages on OperationInfo {
    messages {
      kind
      message
      field
    }
  }
`;

const PERSON_GROUP_FIELDS = gql`
  fragment PersonGroupFields on PersonGroup {
    id
    name
    members {
      id
      email
      firstName
      lastName
    }
  }
`;

/**
 * Person groups and the members who can join them. `personGroups` and `users`
 * are returned to instance admins only (`viewerIsAdmin`); everyone else gets
 * empty lists.
 */
export const GET_INSTANCE_PERSON_GROUPS: TypedDocumentNode<
  InstancePersonGroupsQuery,
  InstancePersonGroupsQueryVariables
> = gql`
  query InstancePersonGroups {
    instance {
      id
      viewerIsAdmin
      features {
        enableUserManagement
      }
      users {
        suspendedAt
        user {
          id
          email
          firstName
          lastName
        }
      }
      personGroups {
        ...PersonGroupFields
      }
    }
  }
  ${PERSON_GROUP_FIELDS}
`;

export const CREATE_PERSON_GROUP: TypedDocumentNode<
  CreatePersonGroupMutation,
  CreatePersonGroupMutationVariables
> = gql`
  mutation CreatePersonGroup($instanceId: ID!, $name: String!) {
    instanceAdmin(instanceId: $instanceId) {
      createPersonGroup(name: $name) {
        __typename
        ... on PersonGroup {
          ...PersonGroupFields
        }
        ...PersonGroupOperationMessages
      }
    }
  }
  ${PERSON_GROUP_FIELDS}
  ${OPERATION_MESSAGES}
`;

export const RENAME_PERSON_GROUP: TypedDocumentNode<
  RenamePersonGroupMutation,
  RenamePersonGroupMutationVariables
> = gql`
  mutation RenamePersonGroup($instanceId: ID!, $groupId: ID!, $name: String!) {
    instanceAdmin(instanceId: $instanceId) {
      renamePersonGroup(groupId: $groupId, name: $name) {
        __typename
        ... on PersonGroup {
          ...PersonGroupFields
        }
        ...PersonGroupOperationMessages
      }
    }
  }
  ${PERSON_GROUP_FIELDS}
  ${OPERATION_MESSAGES}
`;

export const DELETE_PERSON_GROUP: TypedDocumentNode<
  DeletePersonGroupMutation,
  DeletePersonGroupMutationVariables
> = gql`
  mutation DeletePersonGroup($instanceId: ID!, $groupId: ID!) {
    instanceAdmin(instanceId: $instanceId) {
      deletePersonGroup(groupId: $groupId) {
        ...PersonGroupOperationMessages
      }
    }
  }
  ${OPERATION_MESSAGES}
`;

export const ADD_PERSON_GROUP_MEMBER: TypedDocumentNode<
  AddPersonGroupMemberMutation,
  AddPersonGroupMemberMutationVariables
> = gql`
  mutation AddPersonGroupMember($instanceId: ID!, $groupId: ID!, $userId: ID!) {
    instanceAdmin(instanceId: $instanceId) {
      addPersonGroupMember(groupId: $groupId, userId: $userId) {
        __typename
        ... on PersonGroup {
          ...PersonGroupFields
        }
        ...PersonGroupOperationMessages
      }
    }
  }
  ${PERSON_GROUP_FIELDS}
  ${OPERATION_MESSAGES}
`;

export const REMOVE_PERSON_GROUP_MEMBER: TypedDocumentNode<
  RemovePersonGroupMemberMutation,
  RemovePersonGroupMemberMutationVariables
> = gql`
  mutation RemovePersonGroupMember($instanceId: ID!, $groupId: ID!, $userId: ID!) {
    instanceAdmin(instanceId: $instanceId) {
      removePersonGroupMember(groupId: $groupId, userId: $userId) {
        __typename
        ... on PersonGroup {
          ...PersonGroupFields
        }
        ...PersonGroupOperationMessages
      }
    }
  }
  ${PERSON_GROUP_FIELDS}
  ${OPERATION_MESSAGES}
`;
