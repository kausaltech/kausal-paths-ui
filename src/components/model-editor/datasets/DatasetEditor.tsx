import { useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Drawer,
  Paper,
  Snackbar,
  Stack,
  Typography,
} from '@mui/material';

import { skipToken, useFragment, useMutation, useQuery } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import {
  ArrowLeft,
  CaretDownFill,
  CaretRightFill,
  InfoCircle,
  LockFill,
  Sliders,
} from 'react-bootstrap-icons';

import type {
  CreateDataSourceInput,
  DataSourceFieldsFragment,
  DatasetSourceReferenceFieldsFragment,
  DatasetSummaryFieldsFragment,
  InstanceDatasetQuery,
} from '@/common/__generated__/graphql';
import { useInstance } from '@/common/instance';
import GraphQLError from '@/components/common/GraphQLError';
import { useIsDatasetContributor } from '../editorAccess';
import { getModelEditorBase, getModelEditorSection } from '../paths';
import { useIsEntityReadOnly } from '../useIsEditorReadOnly';
import { ConnectedNodeChips } from './ConnectedNodeChips';
import DataPointDetailsPanel from './DataPointDetailsPanel';
import DatasetDataGrid from './DatasetDataGrid';
import DatasetDetailsPanel from './DatasetDetailsPanel';
import { type MetricFormValues } from './MetricDialog';
import { sortMetricsBySiblings } from './dataset-editor-utils';
import {
  CREATE_DATA_SOURCE,
  CREATE_METRIC,
  CREATE_SOURCE_REFERENCE,
  DATASET_SUMMARY_FIELDS,
  DELETE_METRIC,
  DELETE_SOURCE_REFERENCE,
  GET_DATASET_CONNECTED_NODES,
  GET_INSTANCE_DATASET,
  UPDATE_DATASET,
  UPDATE_METRIC,
} from './queries';
import { type CommentWithDataPoint, type SelectedCell } from './shared';
import { useDataPointComments } from './useDataPointComments';

type Props = {
  datasetId: string;
};

export default function DatasetEditor({ datasetId }: Props) {
  const t = useTranslations('model-editor');
  const isContributor = useIsDatasetContributor();
  const { data, loading, error, refetch } = useQuery(GET_INSTANCE_DATASET, {
    variables: { datasetId },
    fetchPolicy: 'cache-and-network',
  });
  // Read whatever the list query already cached for this dataset, so we can
  // render the page chrome (name, identifier, dimensions, etc.) immediately
  // while the detail query is still in flight. `complete` is false until every
  // field in DatasetSummaryFields is present.
  const { data: cachedSummary, complete: cachedSummaryComplete } =
    useFragment<DatasetSummaryFieldsFragment>({
      fragment: DATASET_SUMMARY_FIELDS,
      fragmentName: 'DatasetSummaryFields',
      from: { __typename: 'Dataset', id: datasetId },
    });
  const summaryFromCache = cachedSummaryComplete ? cachedSummary : null;
  const instance = useInstance();
  const { submitComment, setResolved } = useDataPointComments({
    instanceId: instance.id,
    datasetId,
    onRefetch: refetch,
  });
  const [createSourceReference] = useMutation(CREATE_SOURCE_REFERENCE);
  const [deleteSourceReference] = useMutation(DELETE_SOURCE_REFERENCE);
  const [createDataSource] = useMutation(CREATE_DATA_SOURCE);
  const [createMetric] = useMutation(CREATE_METRIC);
  const [updateDataset] = useMutation(UPDATE_DATASET);
  const [updateMetric] = useMutation(UPDATE_METRIC);
  const [deleteMetric] = useMutation(DELETE_METRIC);
  const router = useRouter();
  const pathname = usePathname();
  const listBase = getModelEditorSection(pathname, 'datasets');
  const modelEditorBase = getModelEditorBase(pathname);

  const dataset = data?.instance.editor?.dataset ?? null;
  const readOnly = useIsEntityReadOnly(dataset);

  const [notice, setNotice] = useState<string | null>(null);
  const [openPanel, setOpenPanel] = useState<'details' | 'datapoint' | null>(null);
  const [selectedDataPointId, setSelectedDataPointId] = useState<string | null>(null);
  // Identifying details of the focused data cell (year / metric / categories /
  // value), reported by the grid. Set for empty cells too — those have no
  // dataPointId, so the panel shows the chips with a "no value" hint.
  const [selectedCell, setSelectedCell] = useState<SelectedCell | null>(null);
  const [showViolations, setShowViolations] = useState(false);
  const drawerOpen = openPanel !== null;
  const DETAILS_WIDTH = 420;

  const commentsWithDataPoint = useMemo<CommentWithDataPoint[]>(() => {
    if (!dataset) return [];
    const all: CommentWithDataPoint[] = [];
    for (const dp of dataset.dataPoints) {
      for (const c of dp.comments) all.push({ ...c, dataPointId: dp.id });
    }
    all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return all;
  }, [dataset]);

  const sourceReferences = useMemo<readonly DatasetSourceReferenceFieldsFragment[]>(
    () => dataset?.sourceReferences ?? [],
    [dataset]
  );
  const availableDataSources = useMemo<readonly DataSourceFieldsFragment[]>(
    () => data?.instance.editor?.dataSources ?? [],
    [data]
  );

  const sortedMetrics = useMemo(
    () => (dataset ? sortMetricsBySiblings(dataset.metrics) : []),
    [dataset]
  );

  const usedCategoryUuids = useMemo(() => {
    const used = new Set<string>();
    if (!dataset) return used;
    for (const dp of dataset.dataPoints) {
      for (const cat of dp.dimensionCategories) used.add(cat.uuid);
    }
    return used;
  }, [dataset]);

  const connectedNodeIds = useMemo(() => {
    if (!dataset) return [] as string[];
    const ids = new Set<string>();
    // model.nodes(id:) accepts node UUIDs as well as identifiers.
    for (const binding of dataset.portBindings) ids.add(binding.portRef.nodeUuid);
    return [...ids];
  }, [dataset]);
  const connectedNodeCount = connectedNodeIds.length;

  // The nodes a dataset feeds are read through the node editor, which a dataset
  // contributor cannot open; they see no "Used by nodes" links.
  const { data: connectedNodesData } = useQuery(
    GET_DATASET_CONNECTED_NODES,
    connectedNodeIds.length > 0 && !isContributor
      ? { variables: { ids: connectedNodeIds }, fetchPolicy: 'cache-and-network' }
      : skipToken
  );
  const connectedNodes = connectedNodesData?.instance.model.nodes ?? [];
  const navigateToNode = (id: string) =>
    router.push(`${modelEditorBase}/nodes?node=${encodeURIComponent(id)}`);

  if (loading && !data) {
    return (
      <Box sx={{ pt: 20, pb: 3, px: 3, height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Button
          startIcon={<ArrowLeft />}
          onClick={() => router.push(listBase)}
          sx={{ mb: 2, alignSelf: 'flex-start' }}
        >
          {t('datasets-back-to-datasets')}
        </Button>
        <Paper sx={{ p: 3, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {summaryFromCache && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="h3">{summaryFromCache.name}</Typography>
              {summaryFromCache.identifier && (
                <Typography
                  variant="subtitle2"
                  sx={{
                    color: 'text.secondary',
                    fontFamily: 'monospace',
                  }}
                >
                  {summaryFromCache.identifier}
                </Typography>
              )}
            </Box>
          )}
          <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CircularProgress />
          </Box>
        </Paper>
      </Box>
    );
  }
  if (error) return <GraphQLError error={error} />;
  if (!dataset) {
    return (
      <Box sx={{ pt: 20, pb: 3, px: 3 }}>
        <Button startIcon={<ArrowLeft />} onClick={() => router.push(listBase)}>
          {t('datasets-back-to-datasets')}
        </Button>
        <Alert severity="warning" sx={{ mt: 2 }}>
          {t('datasets-dataset-not-found')}
        </Alert>
      </Box>
    );
  }

  const isExternal = dataset.isExternalPlaceholder;
  const validationViolations = dataset.validationViolations;

  const validationMessage = (violation: (typeof validationViolations)[number]) => {
    if (violation.code === 'required_combinations' && violation.requirementGroup) {
      return t('datasets-validation-required-group', {
        metric: violation.metric,
        group: violation.requirementGroup,
        years: violation.years.join(', '),
      });
    }
    return violation.message;
  };

  // Source-reference handlers shared by the dataset-scope sources panel and the
  // per-data-point sources section. Pass dataPointId=null to attach at dataset
  // scope. Each refetches afterwards because, as with comments, the SSR-hydrated
  // InstanceDataset observer doesn't re-render from a passive cache broadcast in
  // this runtime (the cache.modify is kept for the instant case where it does).
  const handleAttachSource = async (dataSourceId: string, dataPointId: string | null) => {
    if (readOnly) throw new Error(t('entity-read-only-desc'));
    const result = await createSourceReference({
      variables: {
        instanceId: instance.id,
        datasetId: dataset.id,
        input: { dataSourceId, toDataset: dataPointId === null, dataPointId },
      },
      // Optimistically append the new ref to Dataset.sourceReferences(target: ALL).
      update: (cache, { data: muData }) => {
        const payload = muData?.instanceEditor.datasetEditor.createSourceReference;
        if (payload?.__typename !== 'DatasetSourceReference') return;
        const dsId = cache.identify({ __typename: 'Dataset', id: dataset.id });
        const refId = cache.identify(payload);
        if (!dsId || !refId) return;
        cache.modify({
          id: dsId,
          fields: {
            sourceReferences: (existing: readonly { __ref: string }[] = [], { storeFieldName }) => {
              if (!storeFieldName.includes('"ALL"')) return existing;
              return [...existing, { __ref: refId }];
            },
          },
        });
      },
    });
    const payload = result.data?.instanceEditor.datasetEditor.createSourceReference;
    if (payload?.__typename === 'OperationInfo') {
      throw new Error(payload.messages.map((m) => m.message).join('; '));
    }
    await refetch();
  };

  const handleDetachSource = async (referenceId: string) => {
    if (readOnly) throw new Error(t('entity-read-only-desc'));
    const result = await deleteSourceReference({
      variables: { instanceId: instance.id, datasetId: dataset.id, referenceId },
      // Evict the normalised entity so Apollo drops dangling refs everywhere.
      update: (cache, { data: muData }) => {
        const messages = muData?.instanceEditor.datasetEditor.deleteSourceReference?.messages ?? [];
        if (messages.length > 0) return;
        cache.evict({
          id: cache.identify({ __typename: 'DatasetSourceReference', id: referenceId }),
        });
        cache.gc();
      },
    });
    const messages =
      result.data?.instanceEditor.datasetEditor.deleteSourceReference?.messages ?? [];
    if (messages.length > 0) {
      throw new Error(messages.map((m) => m.message).join('; '));
    }
    await refetch();
  };

  const handleCreateDataSource = async (
    input: CreateDataSourceInput
  ): Promise<DataSourceFieldsFragment> => {
    if (readOnly) throw new Error(t('entity-read-only-desc'));
    const result = await createDataSource({
      variables: { instanceId: instance.id, input },
      // Append to instance.editor.dataSources so the picker lists it; the
      // caller preselects it, so no refetch is needed for the immediate flow.
      update: (cache, { data: muData }) => {
        const payload = muData?.instanceEditor.createDataSource;
        if (payload?.__typename !== 'DataSource') return;
        cache.updateQuery<InstanceDatasetQuery>(
          { query: GET_INSTANCE_DATASET, variables: { datasetId } },
          (existing) => {
            if (!existing?.instance.editor) return existing;
            return {
              ...existing,
              instance: {
                ...existing.instance,
                editor: {
                  ...existing.instance.editor,
                  dataSources: [...existing.instance.editor.dataSources, payload],
                },
              },
            };
          }
        );
      },
    });
    const payload = result.data?.instanceEditor.createDataSource;
    if (!payload) {
      throw new Error(t('datasets-create-data-source-no-payload'));
    }
    if (payload.__typename === 'OperationInfo') {
      throw new Error(payload.messages.map((m) => m.message).join('; '));
    }
    return payload;
  };

  // 'has-data-points' asks the caller to confirm deleting the metric's data
  // points and retry with force=true; other failures throw.
  const handleDeleteMetric = async (
    metricId: string,
    force: boolean
  ): Promise<'ok' | 'has-data-points'> => {
    if (readOnly) throw new Error(t('entity-read-only-desc'));
    const result = await deleteMetric({
      variables: { instanceId: instance.id, datasetId: dataset.id, metricId, force },
    });
    const messages = result.data?.instanceEditor.datasetEditor.deleteMetric?.messages ?? [];
    if (messages.length > 0) {
      if (!force && messages.some((m) => m.code === 'metric_has_data_points')) {
        return 'has-data-points';
      }
      throw new Error(messages.map((m) => m.message).join('; '));
    }
    // Refetch: the metric's grid column (and any of its data points) is gone.
    await refetch();
    return 'ok';
  };

  const handleRenameDataset = async (name: string) => {
    if (readOnly) throw new Error(t('entity-read-only-desc'));
    const result = await updateDataset({
      variables: {
        instanceId: instance.id,
        // `identifier: undefined` leaves it out of the request entirely — an
        // explicit null could be read as clearing it.
        input: { datasetId: dataset.id, name, identifier: undefined },
      },
    });
    const payload = result.data?.instanceEditor.updateDataset;
    if (payload?.__typename !== 'Dataset') {
      const messages =
        payload?.__typename === 'OperationInfo'
          ? payload.messages.map((m) => m.message).join('; ')
          : '';
      throw new Error(messages || t('common-failed'));
    }
    await refetch();
  };

  const handleCreateMetric = async (input: MetricFormValues) => {
    if (readOnly) throw new Error(t('entity-read-only-desc'));
    const result = await createMetric({
      variables: {
        instanceId: instance.id,
        datasetId: dataset.id,
        input: { id: null, label: input.label, unit: input.unit, quantity: input.quantity },
      },
    });
    const payload = result.data?.instanceEditor.datasetEditor.createMetric;
    if (payload?.__typename !== 'DatasetMetric') {
      const messages =
        payload?.__typename === 'OperationInfo'
          ? payload.messages.map((m) => m.message).join('; ')
          : '';
      throw new Error(messages || t('common-failed'));
    }
    // Refetch instead of writing the cache: the new metric adds a grid column,
    // and the SSR-hydrated InstanceDataset observer doesn't re-render from a
    // passive cache broadcast in this runtime.
    await refetch();
  };

  const handleUpdateMetric = async (metricId: string, input: MetricFormValues) => {
    if (readOnly) throw new Error(t('entity-read-only-desc'));
    const result = await updateMetric({
      variables: {
        instanceId: instance.id,
        datasetId: dataset.id,
        metricId,
        // Explicit null clears quantity; label/unit are always sent whole.
        input: { label: input.label, unit: input.unit, quantity: input.quantity },
      },
    });
    const payload = result.data?.instanceEditor.datasetEditor.updateMetric;
    if (payload?.__typename !== 'DatasetMetric') {
      const messages =
        payload?.__typename === 'OperationInfo'
          ? payload.messages.map((m) => m.message).join('; ')
          : '';
      throw new Error(messages || t('common-failed'));
    }
    // Refetch: the metric label is also a grid column header.
    await refetch();
  };

  return (
    <Box sx={{ display: 'flex', width: '100%' }}>
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          height: '100vh',
          pt: 20,
          pb: 3,
          px: 3,
          display: 'flex',
          flexDirection: 'column',
          transition: (theme) =>
            theme.transitions.create('margin', {
              easing: drawerOpen
                ? theme.transitions.easing.easeOut
                : theme.transitions.easing.sharp,
              duration: drawerOpen
                ? theme.transitions.duration.enteringScreen
                : theme.transitions.duration.leavingScreen,
            }),
          marginRight: drawerOpen ? `${DETAILS_WIDTH}px` : 0,
        }}
      >
        {/* Back to the list, and on to the nodes this dataset feeds: the way back
            for an editor who came here from a node. */}
        <Stack
          direction="row"
          spacing={2}
          sx={{ mb: 2, alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Button
            startIcon={<ArrowLeft />}
            onClick={() => router.push(listBase)}
            sx={{ flexShrink: 0 }}
          >
            {t('datasets-back-to-datasets')}
          </Button>
          {connectedNodes.length > 0 && (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
              <Typography variant="body2" sx={{ color: 'text.secondary', flexShrink: 0 }}>
                {t('datasets-used-by-nodes')}
              </Typography>
              <ConnectedNodeChips
                nodes={connectedNodes}
                onNavigateToNode={navigateToNode}
                justify="flex-end"
              />
            </Stack>
          )}
        </Stack>

        {isContributor && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t('datasets-contributor-notice')}
          </Alert>
        )}

        {/* Data points */}
        <Paper
          sx={{
            p: 3,
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Stack
            direction="row"
            sx={{
              alignItems: 'center',
              justifyContent: 'space-between',
              mb: 2,
            }}
          >
            <Box>
              <Stack
                direction="row"
                spacing={1}
                sx={{
                  alignItems: 'center',
                }}
              >
                <Typography variant="h3">{dataset.name}</Typography>
                {!dataset.isEditable && (
                  <Chip
                    icon={<LockFill size={12} />}
                    label={t('entity-protected')}
                    size="small"
                    variant="outlined"
                  />
                )}
              </Stack>
              {dataset.identifier && (
                <Typography
                  variant="subtitle2"
                  sx={{
                    color: 'text.secondary',
                    fontFamily: 'monospace',
                  }}
                >
                  {dataset.identifier}
                </Typography>
              )}
            </Box>
            <Stack direction="row" spacing={1}>
              <Button
                startIcon={<InfoCircle />}
                variant={openPanel === 'datapoint' ? 'contained' : 'text'}
                onClick={() => setOpenPanel((p) => (p === 'datapoint' ? null : 'datapoint'))}
              >
                {t('datasets-datapoint-details')}
              </Button>
              <Button
                startIcon={<Sliders />}
                variant={openPanel === 'details' ? 'contained' : 'text'}
                onClick={() => setOpenPanel((p) => (p === 'details' ? null : 'details'))}
              >
                {t('datasets-dataset-details')}
              </Button>
            </Stack>
          </Stack>
          {validationViolations.length > 0 && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              <Button
                size="small"
                color="inherit"
                onClick={() => setShowViolations((v) => !v)}
                startIcon={showViolations ? <CaretDownFill /> : <CaretRightFill />}
                sx={{ textTransform: 'none', p: 0, minWidth: 0, typography: 'subtitle2' }}
              >
                {t('datasets-validation-problem-count', { count: validationViolations.length })}
              </Button>
              <Collapse in={showViolations} unmountOnExit>
                <Box component="ul" sx={{ my: 0.5, pl: 2.5 }}>
                  {validationViolations.map((violation, index) => (
                    <Box component="li" key={`${violation.code}-${violation.metric}-${index}`}>
                      {validationMessage(violation)}
                    </Box>
                  ))}
                </Box>
                <Typography variant="body2">{t('datasets-validation-guidance')}</Typography>
              </Collapse>
            </Alert>
          )}
          {isExternal ? (
            <Alert severity="info">{t('datasets-external-source-info')}</Alert>
          ) : (
            <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <DatasetDataGrid
                dataset={dataset}
                readOnly={readOnly}
                onMutated={() => refetch()}
                onSelectedDataPointChange={setSelectedDataPointId}
                onSelectedCellChange={setSelectedCell}
                onOpenPanel={setOpenPanel}
              />
            </Box>
          )}
        </Paper>
      </Box>

      <Drawer
        variant="persistent"
        anchor="right"
        open={drawerOpen}
        sx={{
          '& .MuiDrawer-paper': {
            width: DETAILS_WIDTH,
            boxSizing: 'border-box',
            height: '100vh',
            boxShadow: (theme) => theme.shadows[4],
          },
        }}
      >
        <Box sx={{ p: 3, height: '100%', overflowY: 'auto' }}>
          {openPanel === 'datapoint' ? (
            <DataPointDetailsPanel
              dataset={dataset}
              dataPointId={selectedDataPointId}
              selectedCell={selectedCell}
              comments={commentsWithDataPoint}
              sourceReferences={sourceReferences}
              availableDataSources={availableDataSources}
              onAttachSource={handleAttachSource}
              onDetachSource={handleDetachSource}
              onCreateDataSource={handleCreateDataSource}
              onSubmitComment={submitComment}
              onSetResolved={setResolved}
              onGradeChanged={() => refetch()}
              readOnly={readOnly}
            />
          ) : (
            <DatasetDetailsPanel
              dataset={dataset}
              sourceReferences={sourceReferences}
              availableDataSources={availableDataSources}
              connectedNodes={connectedNodes}
              connectedNodeCount={connectedNodeCount}
              usedCategoryUuids={usedCategoryUuids}
              sortedMetrics={sortedMetrics}
              modelEditorBase={modelEditorBase}
              onAttachToDataset={(dataSourceId) => handleAttachSource(dataSourceId, null)}
              onDetachSource={handleDetachSource}
              onCreateDataSource={handleCreateDataSource}
              onCreateMetric={handleCreateMetric}
              onUpdateMetric={handleUpdateMetric}
              onDeleteMetric={handleDeleteMetric}
              onRenameDataset={handleRenameDataset}
              onNotice={setNotice}
              onNavigateToNode={navigateToNode}
              readOnly={readOnly}
            />
          )}
        </Box>
      </Drawer>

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
    </Box>
  );
}
