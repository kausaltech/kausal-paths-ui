import { Box, Chip, CircularProgress, IconButton, Tooltip, Typography } from '@mui/material';

import { useQuery } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { X } from 'react-bootstrap-icons';

import { type EditorScenariosQuery, ScenarioKind } from '@/common/__generated__/graphql';
import { useEditorApolloContext } from '../useEditorApolloContext';
import { GET_EDITOR_SCENARIOS } from './queries';

type EditorScenario = EditorScenariosQuery['instance']['model']['scenarios'][number];

/** Translation key of a scenario's role chip; ordinary scenarios have none. */
const ROLE_LABEL_KEYS = {
  [ScenarioKind.Default]: 'scenarios-role-default',
  [ScenarioKind.Baseline]: 'scenarios-role-baseline',
  [ScenarioKind.ProgressTracking]: 'scenarios-role-progress-tracking',
} as const;

function roleLabelKey(kind: ScenarioKind | null) {
  if (kind === null || kind === ScenarioKind.Custom) return null;
  return ROLE_LABEL_KEYS[kind];
}

function ScenarioRow({ scenario }: { scenario: EditorScenario }) {
  const t = useTranslations('model-editor');
  const roleKey = roleLabelKey(scenario.kind);

  return (
    <Box
      component="li"
      sx={{
        px: 2,
        py: 1.5,
        borderBottom: '1px solid',
        borderColor: 'divider',
        display: 'flex',
        flexDirection: 'column',
        gap: 0.5,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.75 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 500, mr: 0.25 }}>{scenario.name}</Typography>
        {roleKey && <Chip label={t(roleKey)} size="small" variant="outlined" />}
        {scenario.isActive && (
          <Tooltip title={t('scenarios-active-desc')} arrow describeChild>
            <Chip label={t('scenarios-active')} size="small" color="primary" />
          </Tooltip>
        )}
        {!scenario.isSelectable && (
          <Chip
            label={t('scenarios-hidden-from-visitors')}
            size="small"
            variant="outlined"
            sx={{ color: 'text.secondary', borderStyle: 'dashed' }}
          />
        )}
      </Box>
      {scenario.description && (
        <Typography
          variant="body2"
          sx={{
            fontSize: 12,
            color: 'text.secondary',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {scenario.description}
        </Typography>
      )}
    </Box>
  );
}

type Props = {
  /** The query only runs while the panel is open. */
  open: boolean;
  onClose: () => void;
};

/**
 * The Scenarios side panel of the node graph view: the model's scenarios with
 * their role and state. The visitor's own custom scenario lives in the session
 * rather than in the model, so it is not a row here.
 */
export default function ScenariosPanel({ open, onClose }: Props) {
  const t = useTranslations('model-editor');
  const editorContext = useEditorApolloContext();
  const { data, loading, error } = useQuery(GET_EDITOR_SCENARIOS, {
    fetchPolicy: 'cache-and-network',
    context: editorContext,
    skip: !open,
  });
  const scenarios = (data?.instance.model.scenarios ?? []).filter(
    (scenario) => scenario.kind !== ScenarioKind.Custom
  );

  return (
    <Box
      component="section"
      aria-labelledby="scenarios-panel-title"
      sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2,
          py: 1.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
          flexShrink: 0,
        }}
      >
        <Typography
          id="scenarios-panel-title"
          variant="h6"
          component="h2"
          sx={{ fontSize: 16, fontWeight: 600 }}
        >
          {t('scenarios-title')}
        </Typography>
        <IconButton size="small" onClick={onClose} aria-label={t('common-close')}>
          <X size={20} />
        </IconButton>
      </Box>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {loading && scenarios.length === 0 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress />
          </Box>
        )}
        {error && (
          <Typography color="error" sx={{ px: 2, py: 2 }}>
            {t('scenarios-failed-to-load', { error: error.message })}
          </Typography>
        )}
        {!loading && !error && scenarios.length === 0 && (
          <Typography sx={{ color: 'text.secondary', px: 2, py: 2 }}>
            {t('scenarios-none')}
          </Typography>
        )}
        {scenarios.length > 0 && (
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {scenarios.map((scenario) => (
              <ScenarioRow key={scenario.uuid} scenario={scenario} />
            ))}
          </Box>
        )}
      </Box>
    </Box>
  );
}
