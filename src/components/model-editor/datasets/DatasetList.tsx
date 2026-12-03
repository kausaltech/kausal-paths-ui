import { type MouseEvent, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Link,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Tooltip,
  Typography,
} from '@mui/material';

import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import {
  ChatLeft,
  ChevronDown,
  Database,
  Eye,
  Files,
  LockFill,
  PencilSquare,
  Plus,
  ThreeDotsVertical,
  Trash,
} from 'react-bootstrap-icons';

import type { InstanceDatasetsQuery } from '@/common/__generated__/graphql';
import { useInstance } from '@/common/instance';
import GraphQLError from '@/components/common/GraphQLError';
import { useIsDatasetContributor } from '../editorAccess';
import { useEditorDateFormat } from '../useEditorDateFormat';
import { useIsEditorReadOnly } from '../useIsEditorReadOnly';
import { CreateDatasetDialog } from './CreateDatasetDialog';
import { CREATE_DATASET, DELETE_DATASET, GET_INSTANCE_DATASETS } from './queries';
import { getUserName } from './shared';

function getDatasetsBase(pathname: string): string {
  const idx = pathname.indexOf('/model');
  return idx >= 0 ? pathname.slice(0, idx) + '/model/datasets' : '/model/datasets';
}

type DatasetRowActionsProps = {
  onOpen: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  canChange: boolean;
  /** Whether the user may create datasets, which duplicating one does. */
  canCreate: boolean;
  canDelete: boolean;
  isProtected: boolean;
  onOpenChange?: (open: boolean) => void;
};

function DatasetRowActions({
  onOpen,
  onDuplicate,
  onDelete,
  canChange,
  canCreate,
  canDelete,
  isProtected,
  onOpenChange,
}: DatasetRowActionsProps) {
  const t = useTranslations('model-editor');
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = (e: MouseEvent<HTMLElement>) => {
    setAnchorEl(e.currentTarget);
    onOpenChange?.(true);
  };
  const close = () => {
    setAnchorEl(null);
    onOpenChange?.(false);
  };
  const wrap = (handler: () => void) => () => {
    close();
    handler();
  };
  return (
    <>
      <Tooltip title={t('datasets-actions')}>
        <IconButton size="small" onClick={open} aria-label={t('datasets-actions-menu')}>
          <ThreeDotsVertical />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchorEl}
        open={anchorEl !== null}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ list: { dense: true } }}
      >
        <MenuItem onClick={wrap(onOpen)}>
          <ListItemIcon>{canChange ? <PencilSquare size={14} /> : <Eye size={14} />}</ListItemIcon>
          <ListItemText>{canChange ? t('datasets-edit') : t('common-view')}</ListItemText>
        </MenuItem>
        {canChange && canCreate && !isProtected && (
          <MenuItem onClick={wrap(onDuplicate)}>
            <ListItemIcon>
              <Files size={14} />
            </ListItemIcon>
            <ListItemText>{t('datasets-duplicate')}</ListItemText>
          </MenuItem>
        )}
        {canDelete && (
          <MenuItem onClick={wrap(onDelete)}>
            <ListItemIcon>
              <Trash size={14} />
            </ListItemIcon>
            <ListItemText>{t('datasets-delete')}</ListItemText>
          </MenuItem>
        )}
      </Menu>
    </>
  );
}

type SortKey = 'name' | 'dimensions' | 'metrics' | 'sources' | 'comments' | 'lastModified';
type SortOrder = 'asc' | 'desc';

type DatasetRow = NonNullable<
  NonNullable<InstanceDatasetsQuery['instance']['editor']>['datasets']
>[number];

function getSortValue(ds: DatasetRow, key: SortKey): string | number {
  switch (key) {
    case 'name':
      return ds.name?.toLowerCase() ?? '';
    case 'dimensions':
      return ds.dimensions.length;
    case 'metrics':
      return ds.metrics.length;
    case 'sources':
      return ds.dataSources.length;
    case 'comments':
      return ds.dataPointComments.length;
    case 'lastModified':
      return ds.lastModifiedAt ? new Date(ds.lastModifiedAt).getTime() : 0;
  }
}

export default function DatasetList() {
  const t = useTranslations('model-editor');
  const df = useEditorDateFormat();
  const editorReadOnly = useIsEditorReadOnly();
  // A dataset contributor edits the data of their datasets; creating, duplicating
  // and deleting datasets stays with the instance's editors.
  const isContributor = useIsDatasetContributor();
  const { data, loading, error } = useQuery(GET_INSTANCE_DATASETS, {
    fetchPolicy: 'cache-and-network',
  });
  const router = useRouter();
  const pathname = usePathname();
  const base = getDatasetsBase(pathname);
  const [notice, setNotice] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const instance = useInstance();
  const [createDataset] = useMutation(CREATE_DATASET);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  // Two-phase delete: a plain confirmation first; if the backend reports
  // dataset_has_data_points, the dialog escalates to a data-loss warning and
  // the next confirm retries with force=true.
  const [deleteDataset, { loading: deleting }] = useMutation(DELETE_DATASET);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteNeedsForce, setDeleteNeedsForce] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const openDelete = (ds: DatasetRow) => {
    setDeleteTarget({ id: ds.id, name: ds.name ?? '' });
    setDeleteNeedsForce(false);
    setDeleteError('');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleteError('');
    try {
      const result = await deleteDataset({
        variables: {
          instanceId: instance.id,
          datasetId: deleteTarget.id,
          force: deleteNeedsForce,
        },
        refetchQueries: [GET_INSTANCE_DATASETS],
      });
      const payload = result.data?.instanceEditor.deleteDataset;
      if (payload?.__typename === 'ModelDeletePayload' && payload.ok) {
        setDeleteTarget(null);
      } else if (payload?.__typename === 'OperationInfo') {
        setDeleteError(payload.messages.map((m) => m.message).join(' '));
      } else {
        setDeleteError(t('common-failed'));
      }
    } catch (err) {
      const errorCode = (code: string) =>
        CombinedGraphQLErrors.is(err) && err.errors.some((e) => e.extensions?.code === code);
      if (errorCode('dataset_has_data_points')) {
        setDeleteNeedsForce(true);
      } else if (errorCode('dataset_in_use')) {
        setDeleteError(t('datasets-delete-in-use'));
      } else if (errorCode('dataset_pinned')) {
        setDeleteError(t('datasets-delete-pinned'));
      } else {
        setDeleteError(err instanceof Error ? err.message : t('common-failed'));
      }
    }
  };

  // "Duplicate" copies the schema only (dimensions and metrics), not the data
  // points — the backend has no full-copy mutation yet.
  const handleDuplicate = async (ds: DatasetRow) => {
    if (duplicatingId !== null) return;
    setDuplicatingId(ds.id);
    try {
      const result = await createDataset({
        variables: {
          instanceId: instance.id,
          input: {
            name: t('datasets-copy-of', { name: ds.name ?? '' }),
            dimensions: ds.dimensions.map((d) => d.id),
            metrics: ds.metrics.map((m) => ({
              id: null,
              label: m.label ?? '',
              unit: m.unitInfo?.standard ?? '',
              quantity: m.quantity?.id ?? null,
            })),
            identifier: null,
            id: null,
          },
        },
        refetchQueries: [GET_INSTANCE_DATASETS],
      });
      const payload = result.data?.instanceEditor.createDataset;
      if (payload?.__typename === 'Dataset') {
        router.push(`${base}/${encodeURIComponent(payload.id)}`);
      } else if (payload?.__typename === 'OperationInfo') {
        setNotice(payload.messages.map((m) => m.message).join(' '));
      } else {
        setNotice(t('common-failed'));
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t('common-failed'));
    } finally {
      setDuplicatingId(null);
    }
  };
  const [openMenuRowId, setOpenMenuRowId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  // Captured once at mount; relative timestamps are good-enough without ticking.
  const [now] = useState(() => Date.now());

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortOrder('asc');
    }
  };

  const datasets = useMemo(
    () => data?.instance.editor?.datasets ?? [],
    [data?.instance.editor?.datasets]
  );

  // External placeholder datasets live in a separate, read-only section.
  const mainDatasets = useMemo(
    () => datasets.filter((ds) => !ds.isExternalPlaceholder),
    [datasets]
  );
  const externalDatasets = useMemo(
    () =>
      datasets
        .filter((ds) => ds.isExternalPlaceholder)
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')),
    [datasets]
  );

  const sortedDatasets = useMemo(() => {
    const arr = [...mainDatasets];
    arr.sort((a, b) => {
      const av = getSortValue(a, sortKey);
      const bv = getSortValue(b, sortKey);
      if (av < bv) return sortOrder === 'asc' ? -1 : 1;
      if (av > bv) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
    return arr;
  }, [mainDatasets, sortKey, sortOrder]);

  if (loading && !data) {
    return (
      <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }
  if (error) return <GraphQLError error={error} />;

  return (
    <Container maxWidth="lg" sx={{ pt: 20, pb: 3, mx: 0 }}>
      <Stack
        direction="row"
        sx={{
          alignItems: 'center',
          justifyContent: 'space-between',
          mb: 2,
        }}
      >
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: 'center',
          }}
        >
          <Database size={22} />
          <Typography variant="h5">{t('datasets-title')}</Typography>
        </Stack>
        {!isContributor && (
          <Button
            variant="contained"
            startIcon={<Plus />}
            onClick={() => setCreateOpen(true)}
            disabled={editorReadOnly}
          >
            {t('datasets-new-dataset')}
          </Button>
        )}
      </Stack>
      {isContributor && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('datasets-contributor-notice')}
        </Alert>
      )}
      {data?.instance.editor === null && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('datasets-editor-data-unavailable')}
        </Alert>
      )}
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell sortDirection={sortKey === 'name' ? sortOrder : false}>
                <TableSortLabel
                  active={sortKey === 'name'}
                  direction={sortKey === 'name' ? sortOrder : 'asc'}
                  onClick={() => handleSort('name')}
                >
                  {t('datasets-name')}
                </TableSortLabel>
              </TableCell>
              <TableCell align="right" sortDirection={sortKey === 'dimensions' ? sortOrder : false}>
                <TableSortLabel
                  active={sortKey === 'dimensions'}
                  direction={sortKey === 'dimensions' ? sortOrder : 'asc'}
                  onClick={() => handleSort('dimensions')}
                >
                  {t('datasets-dimensions')}
                </TableSortLabel>
              </TableCell>
              <TableCell align="right" sortDirection={sortKey === 'metrics' ? sortOrder : false}>
                <TableSortLabel
                  active={sortKey === 'metrics'}
                  direction={sortKey === 'metrics' ? sortOrder : 'asc'}
                  onClick={() => handleSort('metrics')}
                >
                  {t('datasets-metrics')}
                </TableSortLabel>
              </TableCell>
              <TableCell align="right" sortDirection={sortKey === 'sources' ? sortOrder : false}>
                <TableSortLabel
                  active={sortKey === 'sources'}
                  direction={sortKey === 'sources' ? sortOrder : 'asc'}
                  onClick={() => handleSort('sources')}
                >
                  {t('datasets-sources')}
                </TableSortLabel>
              </TableCell>
              <TableCell align="right" sortDirection={sortKey === 'comments' ? sortOrder : false}>
                <TableSortLabel
                  active={sortKey === 'comments'}
                  direction={sortKey === 'comments' ? sortOrder : 'asc'}
                  onClick={() => handleSort('comments')}
                >
                  {t('datasets-comments')}
                </TableSortLabel>
              </TableCell>
              <TableCell
                align="right"
                sortDirection={sortKey === 'lastModified' ? sortOrder : false}
              >
                <TableSortLabel
                  active={sortKey === 'lastModified'}
                  direction={sortKey === 'lastModified' ? sortOrder : 'asc'}
                  onClick={() => handleSort('lastModified')}
                >
                  {t('datasets-last-edited')}
                </TableSortLabel>
              </TableCell>
              <TableCell align="right" sx={{ width: 120 }}>
                {t('datasets-actions')}
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedDatasets.length === 0 && (
              <TableRow>
                <TableCell colSpan={7}>
                  <Typography
                    sx={{
                      color: 'text.secondary',
                      py: 2,
                    }}
                  >
                    {t('datasets-none-defined')}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
            {sortedDatasets.map((ds) => (
              <TableRow
                key={ds.id}
                hover
                selected={openMenuRowId === ds.id}
                sx={{ cursor: 'pointer' }}
                onClick={() => router.push(`${base}/${encodeURIComponent(ds.id)}`)}
              >
                <TableCell>
                  <Box>
                    <Box component="span">{ds.name}</Box>
                    {!ds.isEditable && (
                      <Chip
                        icon={<LockFill size={10} />}
                        label={t('entity-protected')}
                        size="small"
                        variant="outlined"
                        sx={{ ml: 1, height: 20, fontSize: 10 }}
                      />
                    )}
                    {ds.identifier && (
                      <Typography
                        variant="caption"
                        component="div"
                        sx={{
                          color: 'text.disabled',
                          fontFamily: 'monospace',
                          lineHeight: 1.2,
                        }}
                      >
                        {ds.identifier}
                      </Typography>
                    )}
                  </Box>
                </TableCell>
                <TableCell align="right">
                  {ds.dimensions.length > 0 ? (
                    <Tooltip title={ds.dimensions.map((d) => d.name).join(', ')}>
                      <Chip label={ds.dimensions.length} size="small" />
                    </Tooltip>
                  ) : (
                    <Typography
                      variant="body2"
                      sx={{
                        color: 'text.disabled',
                      }}
                    >
                      —
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="right">
                  {ds.metrics.length > 0 ? (
                    <Tooltip
                      title={ds.metrics.map((m) => m.unitInfo?.standard || m.label).join(', ')}
                    >
                      <Chip label={ds.metrics.length} size="small" />
                    </Tooltip>
                  ) : (
                    <Typography
                      variant="body2"
                      sx={{
                        color: 'text.disabled',
                      }}
                    >
                      —
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="right">
                  {ds.dataSources.length > 0 ? (
                    <Tooltip title={ds.dataSources.map((s) => s.label).join('; ')}>
                      <Chip label={ds.dataSources.length} size="small" />
                    </Tooltip>
                  ) : (
                    <Typography
                      variant="body2"
                      sx={{
                        color: 'text.disabled',
                      }}
                    >
                      —
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="right">
                  {ds.dataPointComments.length > 0 ? (
                    <Stack
                      direction="row"
                      spacing={0.5}
                      sx={{
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                      }}
                    >
                      <ChatLeft size={12} />
                      <span>{ds.dataPointComments.length}</span>
                    </Stack>
                  ) : (
                    <Typography
                      variant="body2"
                      sx={{
                        color: 'text.disabled',
                      }}
                    >
                      —
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="right">
                  {ds.lastModifiedAt ? (
                    <Tooltip
                      title={
                        ds.lastModifiedBy
                          ? `${df.dateTime(ds.lastModifiedAt)} · ${getUserName(ds.lastModifiedBy, t)}`
                          : df.dateTime(ds.lastModifiedAt)
                      }
                    >
                      <Typography
                        variant="body2"
                        component="span"
                        sx={{
                          color: 'text.secondary',
                        }}
                      >
                        {df.relativeTime(ds.lastModifiedAt, now)}
                      </Typography>
                    </Tooltip>
                  ) : (
                    <Typography
                      variant="body2"
                      sx={{
                        color: 'text.disabled',
                      }}
                    >
                      —
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                  <DatasetRowActions
                    onOpen={() => router.push(`${base}/${encodeURIComponent(ds.id)}`)}
                    canChange={!editorReadOnly && ds.userPermissions?.change === true}
                    canCreate={!editorReadOnly && !isContributor}
                    canDelete={
                      !editorReadOnly && !isContributor && ds.userPermissions?.delete === true
                    }
                    isProtected={!ds.isEditable}
                    onDuplicate={() => void handleDuplicate(ds)}
                    onDelete={() => openDelete(ds)}
                    onOpenChange={(open) => setOpenMenuRowId(open ? ds.id : null)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {externalDatasets.length > 0 && (
        <Accordion sx={{ mt: 3 }} disableGutters>
          <AccordionSummary expandIcon={<ChevronDown />}>
            <Typography variant="subtitle1">
              {t('datasets-external-datasets')} ({externalDatasets.length})
            </Typography>
          </AccordionSummary>
          <AccordionDetails sx={{ p: 0 }}>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t('datasets-name')}</TableCell>
                    <TableCell>{t('datasets-identifier')}</TableCell>
                    <TableCell>{t('datasets-source')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {externalDatasets.map((ds) => {
                    const repoUrl = ds.externalRef?.repoUrl ?? null;
                    return (
                      <TableRow key={ds.id}>
                        <TableCell>{ds.name}</TableCell>
                        <TableCell sx={{ fontFamily: 'monospace' }}>
                          {ds.identifier || '—'}
                        </TableCell>
                        <TableCell>
                          {repoUrl ? (
                            <Link
                              href={repoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              sx={{ wordBreak: 'break-all' }}
                            >
                              {repoUrl}
                            </Link>
                          ) : (
                            <Typography
                              variant="body2"
                              sx={{
                                color: 'text.disabled',
                              }}
                            >
                              —
                            </Typography>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </AccordionDetails>
        </Accordion>
      )}

      <CreateDatasetDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(datasetId) => router.push(`${base}/${encodeURIComponent(datasetId)}`)}
      />

      <Dialog
        open={deleteTarget !== null}
        onClose={deleting ? undefined : () => setDeleteTarget(null)}
      >
        <DialogTitle>{t('datasets-delete-dataset')}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {deleteNeedsForce
              ? t('datasets-delete-dataset-has-data', { name: deleteTarget?.name ?? '' })
              : t('datasets-delete-dataset-confirm', { name: deleteTarget?.name ?? '' })}
          </DialogContentText>
          {deleteError && (
            <Typography color="error" sx={{ mt: 1, fontSize: '0.9rem' }}>
              {deleteError}
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} disabled={deleting}>
            {t('common-cancel')}
          </Button>
          <Button
            onClick={() => void handleConfirmDelete()}
            color="error"
            variant="contained"
            disabled={deleting}
          >
            {deleting ? t('common-deleting') : t('common-delete')}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={notice !== null}
        autoHideDuration={4000}
        onClose={() => setNotice(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="info" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      </Snackbar>
    </Container>
  );
}
