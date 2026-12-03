'use client';

import { useState } from 'react';

import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Paper,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';

import { useMutation, useQuery } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { PencilSquare, Plus, Trash } from 'react-bootstrap-icons';

import type { PersonGroupFieldsFragment } from '@/common/__generated__/graphql';
import { useInstance } from '@/common/instance';
import { type MutationPayload, operationError, personDisplayName } from './operationResult';
import {
  ADD_PERSON_GROUP_MEMBER,
  CREATE_PERSON_GROUP,
  DELETE_PERSON_GROUP,
  GET_INSTANCE_PERSON_GROUPS,
  REMOVE_PERSON_GROUP_MEMBER,
  RENAME_PERSON_GROUP,
} from './queries';

type Member = PersonGroupFieldsFragment['members'][number];

type NameDialog = { mode: 'create' } | { mode: 'rename'; group: PersonGroupFieldsFragment };

type Toast = { message: string; severity: 'success' | 'error' };

/**
 * The instance's person groups: create, rename and delete them, and manage
 * their members. A group's roles on datasets are set on each dataset's page.
 *
 * Renders nothing unless the viewer administers the instance and the instance
 * has user management enabled; the backend refuses the mutations otherwise.
 */
export default function PersonGroupsSection() {
  const t = useTranslations('model-editor');
  const instance = useInstance();
  const { data, refetch } = useQuery(GET_INSTANCE_PERSON_GROUPS, {
    fetchPolicy: 'cache-and-network',
  });

  const [createGroup] = useMutation(CREATE_PERSON_GROUP);
  const [renameGroup] = useMutation(RENAME_PERSON_GROUP);
  const [deleteGroup] = useMutation(DELETE_PERSON_GROUP);
  const [addMember] = useMutation(ADD_PERSON_GROUP_MEMBER);
  const [removeMember] = useMutation(REMOVE_PERSON_GROUP_MEMBER);

  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [nameValue, setNameValue] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PersonGroupFieldsFragment | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const instanceData = data?.instance;
  if (!instanceData?.viewerIsAdmin || !instanceData.features.enableUserManagement) {
    return null;
  }

  const groups = instanceData.personGroups;
  const activeMembers: Member[] = instanceData.users
    .filter((m) => m.suspendedAt == null)
    .map((m) => m.user);

  /** Run a mutation; return the problem it reported, or null on success. */
  const run = async (mutate: () => Promise<MutationPayload>): Promise<string | null> => {
    setBusy(true);
    try {
      const problem = operationError(await mutate(), t('users-operation-failed'));
      if (problem === null) await refetch();
      return problem;
    } catch (e) {
      return e instanceof Error ? e.message : t('users-operation-failed');
    } finally {
      setBusy(false);
    }
  };

  const report = (problem: string | null, success: string) => {
    setToast(
      problem === null
        ? { message: success, severity: 'success' }
        : { message: problem, severity: 'error' }
    );
  };

  const openCreate = () => {
    setNameDialog({ mode: 'create' });
    setNameValue('');
    setNameError(null);
  };

  const openRename = (group: PersonGroupFieldsFragment) => {
    setNameDialog({ mode: 'rename', group });
    setNameValue(group.name);
    setNameError(null);
  };

  const submitName = async () => {
    if (!nameDialog) return;
    const name = nameValue.trim();
    if (!name) {
      setNameError(t('groups-name-required'));
      return;
    }
    const problem =
      nameDialog.mode === 'create'
        ? await run(async () => {
            const res = await createGroup({ variables: { instanceId: instance.id, name } });
            return res.data?.instanceAdmin.createPersonGroup;
          })
        : await run(async () => {
            const res = await renameGroup({
              variables: { instanceId: instance.id, groupId: nameDialog.group.id, name },
            });
            return res.data?.instanceAdmin.renamePersonGroup;
          });
    if (problem !== null) {
      setNameError(problem);
      return;
    }
    setNameDialog(null);
    setToast({
      message:
        nameDialog.mode === 'create' ? t('groups-created', { name }) : t('common-changes-saved'),
      severity: 'success',
    });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const group = deleteTarget;
    const problem = await run(async () => {
      const res = await deleteGroup({ variables: { instanceId: instance.id, groupId: group.id } });
      return res.data?.instanceAdmin.deletePersonGroup;
    });
    setDeleteTarget(null);
    report(problem, t('groups-deleted', { name: group.name }));
  };

  const handleAddMember = async (group: PersonGroupFieldsFragment, user: Member) => {
    const problem = await run(async () => {
      const res = await addMember({
        variables: { instanceId: instance.id, groupId: group.id, userId: user.id },
      });
      return res.data?.instanceAdmin.addPersonGroupMember;
    });
    report(problem, t('groups-member-added', { name: personDisplayName(user), group: group.name }));
  };

  const handleRemoveMember = async (group: PersonGroupFieldsFragment, user: Member) => {
    const problem = await run(async () => {
      const res = await removeMember({
        variables: { instanceId: instance.id, groupId: group.id, userId: user.id },
      });
      return res.data?.instanceAdmin.removePersonGroupMember;
    });
    report(
      problem,
      t('groups-member-removed', { name: personDisplayName(user), group: group.name })
    );
  };

  return (
    <Box sx={{ mt: 4 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="h6">{t('groups-title')}</Typography>
        <Button variant="outlined" startIcon={<Plus size={16} />} onClick={openCreate}>
          {t('groups-new-group')}
        </Button>
      </Stack>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
        {t('groups-desc')}
      </Typography>

      {groups.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {t('groups-none')}
          </Typography>
        </Paper>
      ) : (
        <Stack spacing={1}>
          {groups.map((group) => {
            const memberIds = new Set(group.members.map((m) => m.id));
            const candidates = activeMembers.filter((m) => !memberIds.has(m.id));
            return (
              <Paper key={group.id} variant="outlined" sx={{ p: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 500, flex: 1, minWidth: 0 }}>
                    {group.name}
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {t('groups-members-count', { count: group.members.length })}
                  </Typography>
                  <Tooltip title={t('groups-rename-title')}>
                    <span>
                      <IconButton
                        size="small"
                        onClick={() => openRename(group)}
                        disabled={busy}
                        aria-label={t('groups-rename-title')}
                      >
                        <PencilSquare size={14} />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title={t('groups-delete-title')}>
                    <span>
                      <IconButton
                        size="small"
                        onClick={() => setDeleteTarget(group)}
                        disabled={busy}
                        aria-label={t('groups-delete-title')}
                      >
                        <Trash size={14} />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Box>
                {group.members.length > 0 && (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
                    {group.members.map((member) => (
                      <Tooltip key={member.id} title={member.email}>
                        <Chip
                          label={personDisplayName(member)}
                          size="small"
                          disabled={busy}
                          onDelete={() => void handleRemoveMember(group, member)}
                        />
                      </Tooltip>
                    ))}
                  </Box>
                )}
                <Autocomplete
                  sx={{ mt: 1.5, maxWidth: 360 }}
                  size="small"
                  options={candidates}
                  value={null}
                  blurOnSelect
                  disabled={busy}
                  getOptionLabel={(option) => personDisplayName(option)}
                  getOptionKey={(option) => option.id}
                  renderOption={(props, option) => (
                    <li {...props} key={option.id}>
                      <Box>
                        <Typography variant="body2">{personDisplayName(option)}</Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {option.email}
                        </Typography>
                      </Box>
                    </li>
                  )}
                  noOptionsText={t('groups-no-members-to-add')}
                  onChange={(_event, user) => {
                    if (user) void handleAddMember(group, user);
                  }}
                  renderInput={(params) => (
                    <TextField {...params} placeholder={t('groups-add-member')} />
                  )}
                />
              </Paper>
            );
          })}
        </Stack>
      )}

      <Dialog
        open={nameDialog !== null}
        onClose={busy ? undefined : () => setNameDialog(null)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>
          {nameDialog?.mode === 'rename' ? t('groups-rename-title') : t('groups-new-group')}
        </DialogTitle>
        <DialogContent>
          <TextField
            label={t('groups-name')}
            value={nameValue}
            onChange={(e) => {
              setNameValue(e.target.value);
              if (nameError) setNameError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitName();
            }}
            error={nameError !== null}
            helperText={nameError ?? ' '}
            autoFocus
            fullWidth
            disabled={busy}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNameDialog(null)} color="inherit" disabled={busy}>
            {t('common-cancel')}
          </Button>
          <Button onClick={() => void submitName()} variant="contained" disabled={busy}>
            {nameDialog?.mode === 'rename'
              ? busy
                ? t('common-saving')
                : t('common-save')
              : busy
                ? t('common-creating')
                : t('common-create')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleteTarget !== null} onClose={busy ? undefined : () => setDeleteTarget(null)}>
        <DialogTitle>{t('groups-delete-title')}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t('groups-delete-confirm', { name: deleteTarget?.name ?? '' })}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} color="inherit" disabled={busy}>
            {t('common-cancel')}
          </Button>
          <Button
            onClick={() => void confirmDelete()}
            color="error"
            variant="contained"
            disabled={busy}
          >
            {busy ? t('common-deleting') : t('common-delete')}
          </Button>
        </DialogActions>
      </Dialog>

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
    </Box>
  );
}
