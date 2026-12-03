'use client';

import { useState } from 'react';
import Link from 'next/link';

import {
  Alert,
  Box,
  Button,
  IconButton,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';

import { type TypedDocumentNode, gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { Trash } from 'react-bootstrap-icons';

import {
  type DatasetAccessQuery,
  type DatasetAccessQueryVariables,
  type DatasetDetailFieldsFragment,
  DatasetGrantRole,
  type RemoveDatasetGroupRoleMutation,
  type RemoveDatasetGroupRoleMutationVariables,
  type SetDatasetGroupRoleMutation,
  type SetDatasetGroupRoleMutationVariables,
} from '@/common/__generated__/graphql';
import { useInstance } from '@/common/instance';
import { type MutationPayload, operationError } from '../users/operationResult';
import { GET_INSTANCE_DATASET } from './queries';

const GET_DATASET_ACCESS: TypedDocumentNode<DatasetAccessQuery, DatasetAccessQueryVariables> = gql`
  query DatasetAccess {
    instance {
      id
      viewerIsAdmin
      features {
        enableUserManagement
      }
      personGroups {
        id
        name
      }
    }
  }
`;

const SET_DATASET_GROUP_ROLE: TypedDocumentNode<
  SetDatasetGroupRoleMutation,
  SetDatasetGroupRoleMutationVariables
> = gql`
  mutation SetDatasetGroupRole(
    $instanceId: ID!
    $datasetId: ID!
    $groupId: ID!
    $role: DatasetGrantRole!
  ) {
    instanceAdmin(instanceId: $instanceId) {
      setDatasetGroupRole(datasetId: $datasetId, groupId: $groupId, role: $role) {
        __typename
        ... on OperationInfo {
          messages {
            kind
            message
            field
          }
        }
      }
    }
  }
`;

const REMOVE_DATASET_GROUP_ROLE: TypedDocumentNode<
  RemoveDatasetGroupRoleMutation,
  RemoveDatasetGroupRoleMutationVariables
> = gql`
  mutation RemoveDatasetGroupRole($instanceId: ID!, $datasetId: ID!, $groupId: ID!) {
    instanceAdmin(instanceId: $instanceId) {
      removeDatasetGroupRole(datasetId: $datasetId, groupId: $groupId) {
        messages {
          kind
          message
          field
        }
      }
    }
  }
`;

const ROLE_LABEL_KEY = {
  [DatasetGrantRole.Viewer]: 'datasets-access-role-viewer',
  [DatasetGrantRole.Editor]: 'datasets-access-role-editor',
  [DatasetGrantRole.Admin]: 'datasets-access-role-admin',
} as const;

/** The roles an admin can give; ADMIN can only be read, from grants made before. */
const GRANTABLE_ROLES = [DatasetGrantRole.Editor, DatasetGrantRole.Viewer] as const;

type Props = {
  datasetId: string;
  grants: DatasetDetailFieldsFragment['groupGrants'];
  usersPageHref: string;
  readOnly: boolean;
};

type Toast = { message: string; severity: 'success' | 'error' };

/**
 * Which person groups may view or edit this dataset, for instance admins.
 *
 * The grants come with the dataset (`DatasetDetailFields`); after a change the
 * dataset query is refetched. Renders nothing unless the viewer administers
 * the instance and the instance has user management enabled. Grants are not
 * part of the draft, so a change here takes effect at once, without publishing.
 */
export default function DatasetAccessSection({
  datasetId,
  grants,
  usersPageHref,
  readOnly,
}: Props) {
  const t = useTranslations('model-editor');
  const instance = useInstance();
  const { data } = useQuery(GET_DATASET_ACCESS, { fetchPolicy: 'cache-and-network' });
  const refetchDataset = {
    refetchQueries: [GET_INSTANCE_DATASET],
    awaitRefetchQueries: true,
  } as const;
  const [setRole] = useMutation(SET_DATASET_GROUP_ROLE, refetchDataset);
  const [removeRole] = useMutation(REMOVE_DATASET_GROUP_ROLE, refetchDataset);

  const [newGroupId, setNewGroupId] = useState('');
  const [newRole, setNewRole] = useState<DatasetGrantRole>(DatasetGrantRole.Editor);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const instanceData = data?.instance;
  if (!instanceData?.viewerIsAdmin || !instanceData.features.enableUserManagement) {
    return null;
  }

  const grantedIds = new Set(grants.map((g) => g.group.id));
  const ungrantedGroups = instanceData.personGroups.filter((g) => !grantedIds.has(g.id));
  const disabled = busy || readOnly;

  const run = async (mutate: () => Promise<MutationPayload>) => {
    setBusy(true);
    try {
      const problem = operationError(await mutate(), t('users-operation-failed'));
      if (problem !== null) {
        setToast({ message: problem, severity: 'error' });
        return false;
      }
      setToast({ message: t('common-changes-saved'), severity: 'success' });
      return true;
    } catch (e) {
      setToast({
        message: e instanceof Error ? e.message : t('users-operation-failed'),
        severity: 'error',
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const grant = (groupId: string, role: DatasetGrantRole) =>
    run(async () => {
      const res = await setRole({
        variables: { instanceId: instance.id, datasetId, groupId, role },
      });
      return res.data?.instanceAdmin.setDatasetGroupRole;
    });

  const revoke = (groupId: string) =>
    run(async () => {
      const res = await removeRole({
        variables: { instanceId: instance.id, datasetId, groupId },
      });
      return res.data?.instanceAdmin.removeDatasetGroupRole;
    });

  const handleAdd = async () => {
    if (!newGroupId) return;
    if (await grant(newGroupId, newRole)) setNewGroupId('');
  };

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
      <Typography variant="subtitle1" sx={{ mb: 1 }}>
        {t('datasets-access-title')}
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
        {t('datasets-access-desc')}
      </Typography>

      {grants.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
          {t('datasets-access-none')}
        </Typography>
      ) : (
        <Stack spacing={1} sx={{ mb: 2 }}>
          {grants.map((g) => (
            <Box key={g.group.id} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }}>
                {g.group.name}
              </Typography>
              <TextField
                select
                size="small"
                value={g.role}
                disabled={disabled}
                onChange={(e) => void grant(g.group.id, e.target.value as DatasetGrantRole)}
                sx={{ minWidth: 160 }}
                slotProps={{ htmlInput: { 'aria-label': t('datasets-access-role') } }}
              >
                {GRANTABLE_ROLES.map((role) => (
                  <MenuItem key={role} value={role}>
                    {t(ROLE_LABEL_KEY[role])}
                  </MenuItem>
                ))}
                {g.role === DatasetGrantRole.Admin && (
                  <MenuItem value={DatasetGrantRole.Admin} disabled>
                    {t(ROLE_LABEL_KEY[DatasetGrantRole.Admin])}
                  </MenuItem>
                )}
              </TextField>
              <Tooltip title={t('datasets-access-remove', { group: g.group.name })}>
                <span>
                  <IconButton
                    size="small"
                    onClick={() => void revoke(g.group.id)}
                    disabled={disabled}
                    aria-label={t('datasets-access-remove', { group: g.group.name })}
                  >
                    <Trash size={14} />
                  </IconButton>
                </span>
              </Tooltip>
            </Box>
          ))}
        </Stack>
      )}

      {instanceData.personGroups.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {t('datasets-access-no-groups')}{' '}
          <Link href={usersPageHref}>{t('datasets-access-manage-groups')}</Link>
        </Typography>
      ) : (
        !readOnly &&
        ungrantedGroups.length > 0 && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <TextField
              select
              size="small"
              label={t('datasets-access-group')}
              value={newGroupId}
              disabled={busy}
              onChange={(e) => setNewGroupId(e.target.value)}
              sx={{ minWidth: 200, flex: 1 }}
            >
              {ungrantedGroups.map((g) => (
                <MenuItem key={g.id} value={g.id}>
                  {g.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label={t('datasets-access-role')}
              value={newRole}
              disabled={busy}
              onChange={(e) => setNewRole(e.target.value as DatasetGrantRole)}
              sx={{ minWidth: 160 }}
            >
              {GRANTABLE_ROLES.map((role) => (
                <MenuItem key={role} value={role}>
                  {t(ROLE_LABEL_KEY[role])}
                </MenuItem>
              ))}
            </TextField>
            <Button
              variant="outlined"
              onClick={() => void handleAdd()}
              disabled={busy || !newGroupId}
            >
              {t('datasets-access-add')}
            </Button>
          </Box>
        )
      )}

      <Snackbar
        open={toast !== null}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={toast?.severity ?? 'success'} onClose={() => setToast(null)}>
          {toast?.message ?? ''}
        </Alert>
      </Snackbar>
    </Paper>
  );
}
