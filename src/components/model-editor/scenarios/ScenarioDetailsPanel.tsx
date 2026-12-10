import { type ReactNode, useState } from 'react';

import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Drawer,
  FormControl,
  FormControlLabel,
  FormHelperText,
  IconButton,
  MenuItem,
  Select,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';

import { useMutation, useQuery } from '@apollo/client/react';
import { useTranslations } from 'next-intl';
import { X } from 'react-bootstrap-icons';

import { type EditorScenarioFieldsFragment, ScenarioKind } from '@/common/__generated__/graphql';
import { FieldLabel, LiveTextField } from '../node-details/fields';
import { useEditorApolloContext } from '../useEditorApolloContext';
import { useIsEditorReadOnly } from '../useIsEditorReadOnly';
import ScenarioValuesSection from './ScenarioValuesSection';
import { ACTIVATE_SCENARIO, GET_EDITOR_SCENARIOS } from './queries';
import { CREATABLE_ROLES, type CreatableRole, roleLabelKey } from './roles';
import { NEW_SCENARIO, selectScenario } from './state';
import { useScenarioMutations } from './useScenarioMutations';

type Scenario = EditorScenarioFieldsFragment;

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function PanelHeader({
  title,
  chips,
  onClose,
}: {
  title: string;
  chips?: ReactNode;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: 1.5,
        borderBottom: '1px solid',
        borderColor: 'divider',
        flexShrink: 0,
      }}
    >
      <Typography
        id="scenario-details-title"
        variant="h6"
        component="h2"
        noWrap
        sx={{ fontSize: 16, fontWeight: 600, minWidth: 0 }}
      >
        {title}
      </Typography>
      {chips}
      <IconButton
        size="small"
        onClick={onClose}
        aria-label={t('common-close')}
        sx={{ ml: 'auto', flexShrink: 0 }}
      >
        <X size={20} />
      </IconButton>
    </Box>
  );
}

function PanelBody({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        p: 2,
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      {children}
    </Box>
  );
}

function PanelFooter({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: 1.5,
        borderTop: '1px solid',
        borderColor: 'divider',
        flexShrink: 0,
      }}
    >
      {children}
    </Box>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Typography component="h3" sx={{ fontSize: 14, fontWeight: 600 }}>
      {children}
    </Typography>
  );
}

const buttonSx = { textTransform: 'none' } as const;

/**
 * A switch that commits on change. It stays at the requested position until
 * the refetched scenario confirms it, so it doesn't snap back while saving.
 */
function LiveSwitch({
  label,
  description,
  checked,
  disabled,
  onCommit,
}: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onCommit: (next: boolean) => Promise<unknown>;
}) {
  const [pending, setPending] = useState<boolean | null>(null);
  const saving = pending !== null;
  return (
    <Box>
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={pending ?? checked}
            disabled={(disabled ?? false) || saving}
            onChange={(e) => {
              const next = e.target.checked;
              setPending(next);
              // The caller reports the failure; here the switch only returns to the stored value.
              void onCommit(next)
                .catch(() => undefined)
                .finally(() => setPending(null));
            }}
          />
        }
        label={label}
        slotProps={{ typography: { sx: { fontSize: 13, ml: 0.5 } } }}
        sx={{ m: 0 }}
      />
      {description && (
        <Typography variant="body2" sx={{ fontSize: 11, color: 'text.secondary', mt: 0.25 }}>
          {description}
        </Typography>
      )}
    </Box>
  );
}

function DeleteScenarioDialog({
  scenario,
  open,
  onClose,
}: {
  scenario: Scenario;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  const { deleteScenario } = useScenarioMutations();
  const [deleting, setDeleting] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const close = () => {
    if (deleting) return;
    setRefusal(null);
    onClose();
  };
  const confirm = () => {
    setDeleting(true);
    setRefusal(null);
    deleteScenario(scenario.uuid)
      .then(() => selectScenario(null))
      // A scenario that pages, visualizations or nodes still refer to is
      // refused; the backend's message lists them.
      .catch((err: unknown) => setRefusal(errorMessage(err, t('scenarios-delete-failed'))))
      .finally(() => setDeleting(false));
  };

  return (
    <Dialog open={open} onClose={close} maxWidth="xs" fullWidth>
      <DialogTitle>{t('scenarios-delete-title')}</DialogTitle>
      <DialogContent>
        <DialogContentText>{t('scenarios-delete-body', { name: scenario.name })}</DialogContentText>
        {refusal && (
          <Alert severity="error" sx={{ mt: 2, whiteSpace: 'pre-line' }}>
            {refusal}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={deleting} sx={buttonSx}>
          {t('common-cancel')}
        </Button>
        <Button
          onClick={confirm}
          color="error"
          variant="contained"
          disabled={deleting}
          sx={buttonSx}
        >
          {deleting ? t('common-deleting') : t('common-delete')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** View and edit a scenario the model already has. */
function ExistingScenario({ scenario, onClose }: { scenario: Scenario; onClose: () => void }) {
  const t = useTranslations('model-editor');
  const readOnly = useIsEditorReadOnly();
  const { updateScenario, createScenario } = useScenarioMutations();
  const [activate, { loading: activating }] = useMutation(ACTIVATE_SCENARIO, {
    refetchQueries: 'active',
    awaitRefetchQueries: true,
  });
  const [error, setError] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const roleKey = roleLabelKey(scenario.kind);

  /** Save one change; a refusal is shown at the top of the panel and passed on to the field. */
  const save = (input: Parameters<typeof updateScenario>[1], refetchGraph = false) => {
    setError(null);
    return updateScenario(scenario.uuid, input, { refetchGraph }).catch((err: unknown) => {
      setError(errorMessage(err, t('common-save-failed')));
      throw err;
    });
  };

  const duplicate = () => {
    setDuplicating(true);
    setError(null);
    createScenario({
      id: crypto.randomUUID(),
      name: t('scenarios-copy-name', { name: scenario.name }),
      description: scenario.description || undefined,
      isSelectable: scenario.isSelectable,
      copyFrom: scenario.uuid,
    })
      .then((uuid) => selectScenario(uuid))
      .catch((err: unknown) => setError(errorMessage(err, t('scenarios-create-failed'))))
      .finally(() => setDuplicating(false));
  };

  const showOnGraph = () => {
    setError(null);
    activate({ variables: { id: scenario.id } }).catch((err: unknown) =>
      setError(errorMessage(err, t('scenarios-activate-failed')))
    );
  };

  return (
    <>
      <PanelHeader
        title={scenario.name}
        onClose={onClose}
        chips={
          <>
            {roleKey && <Chip label={t(roleKey)} size="small" variant="outlined" />}
            {scenario.isActive && (
              <Chip label={t('scenarios-active')} size="small" color="primary" />
            )}
          </>
        }
      />
      <PanelBody>
        {error && (
          <Alert severity="error" onClose={() => setError(null)} sx={{ whiteSpace: 'pre-line' }}>
            {error}
          </Alert>
        )}
        <SectionTitle>{t('scenarios-properties')}</SectionTitle>
        <LiveTextField
          label={t('scenarios-name')}
          nodeId={scenario.uuid}
          value={scenario.name}
          disabled={readOnly}
          onCommit={(next) => {
            const name = next.trim();
            if (!name) {
              setError(t('scenarios-name-required'));
              return Promise.reject(new Error('empty name'));
            }
            return save({ name });
          }}
        />
        <LiveTextField
          label={t('scenarios-description')}
          nodeId={scenario.uuid}
          value={scenario.description ?? ''}
          multiline
          disabled={readOnly}
          onCommit={(next) => save({ description: next.trim() })}
        />
        <LiveSwitch
          label={t('scenarios-visible-to-visitors')}
          checked={scenario.isSelectable}
          disabled={readOnly}
          onCommit={(next) => save({ isSelectable: next })}
        />
        <Box>
          <FieldLabel>{t('scenarios-role')}</FieldLabel>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Chip
              label={roleKey ? t(roleKey) : t('scenarios-role-none')}
              size="small"
              variant="outlined"
            />
            <Typography variant="body2" sx={{ fontSize: 11, color: 'text.secondary' }}>
              {t('scenarios-role-fixed-hint')}
            </Typography>
          </Box>
        </Box>
        {/* The default scenario's actions take their own declared state; the backend refuses the flag there. */}
        {!scenario.isDefault && (
          <LiveSwitch
            label={t('scenarios-actions-on-by-default')}
            description={t('scenarios-actions-on-by-default-desc')}
            checked={scenario.allActionsEnabled}
            disabled={readOnly}
            onCommit={(next) => save({ allActionsEnabled: next }, scenario.isActive)}
          />
        )}
        <ScenarioValuesSection scenario={scenario} readOnly={readOnly} onError={setError} />
      </PanelBody>
      <PanelFooter>
        {!readOnly && (
          <Button
            variant="outlined"
            size="small"
            onClick={duplicate}
            disabled={duplicating}
            sx={buttonSx}
          >
            {t('common-duplicate')}
          </Button>
        )}
        <Button
          variant="outlined"
          size="small"
          onClick={showOnGraph}
          disabled={scenario.isActive || activating}
          sx={buttonSx}
        >
          {t('scenarios-show-on-graph')}
        </Button>
        {!readOnly && !scenario.isDefault && (
          <Button
            variant="outlined"
            size="small"
            color="error"
            onClick={() => setDeleteOpen(true)}
            sx={{ ...buttonSx, ml: 'auto' }}
          >
            {t('common-delete')}
          </Button>
        )}
      </PanelFooter>
      <DeleteScenarioDialog
        scenario={scenario}
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
      />
    </>
  );
}

const NO_ROLE = 'none';
const EMPTY_SOURCE = '';

/**
 * A scenario that does not exist yet. Nothing is stored until Create: every
 * create is an entry in the model's change log, and the only undo is delete.
 */
function NewScenario({
  scenarios,
  onClose,
}: {
  scenarios: readonly Scenario[];
  onClose: () => void;
}) {
  const t = useTranslations('model-editor');
  const { createScenario } = useScenarioMutations();
  const [name, setName] = useState(t('scenarios-new-name'));
  const [description, setDescription] = useState('');
  const [isSelectable, setIsSelectable] = useState(true);
  const [role, setRole] = useState<CreatableRole | typeof NO_ROLE>(NO_ROLE);
  const [copyFrom, setCopyFrom] = useState(EMPTY_SOURCE);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A role is held by at most one scenario.
  const takenRoles = new Set(scenarios.map((scenario) => scenario.kind));
  const anyRoleTaken = CREATABLE_ROLES.some((kind) => takenRoles.has(kind));
  const trimmedName = name.trim();

  const create = () => {
    if (!trimmedName || creating) return;
    setCreating(true);
    setError(null);
    createScenario({
      // A client-made UUID, so the panel can switch straight to the new scenario.
      id: crypto.randomUUID(),
      name: trimmedName,
      description: description.trim() || undefined,
      isSelectable,
      kind: role === NO_ROLE ? undefined : role,
      copyFrom: copyFrom === EMPTY_SOURCE ? undefined : copyFrom,
    })
      .then((uuid) => selectScenario(uuid))
      .catch((err: unknown) => {
        setError(errorMessage(err, t('scenarios-create-failed')));
        setCreating(false);
      });
  };

  return (
    <>
      <PanelHeader
        title={t('scenarios-new-title')}
        onClose={onClose}
        chips={
          <Chip
            label={t('scenarios-not-saved')}
            size="small"
            variant="outlined"
            sx={{ color: 'text.secondary', borderStyle: 'dashed' }}
          />
        }
      />
      <PanelBody>
        {error && (
          <Alert severity="error" onClose={() => setError(null)} sx={{ whiteSpace: 'pre-line' }}>
            {error}
          </Alert>
        )}
        <SectionTitle>{t('scenarios-properties')}</SectionTitle>
        <Box>
          <FieldLabel>{t('scenarios-name')}</FieldLabel>
          <TextField
            value={name}
            onChange={(e) => setName(e.target.value)}
            size="small"
            fullWidth
            required
            autoFocus
            error={!trimmedName}
            helperText={!trimmedName ? t('scenarios-name-required') : undefined}
            onFocus={(e) => e.target.select()}
            slotProps={{
              input: { sx: { fontSize: 13 } },
              htmlInput: { 'aria-label': t('scenarios-name') },
            }}
          />
        </Box>
        <Box>
          <FieldLabel>{t('scenarios-description')}</FieldLabel>
          <TextField
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            size="small"
            fullWidth
            multiline
            minRows={3}
            slotProps={{
              input: { sx: { fontSize: 13 } },
              htmlInput: { 'aria-label': t('scenarios-description') },
            }}
          />
        </Box>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={isSelectable}
              onChange={(e) => setIsSelectable(e.target.checked)}
            />
          }
          label={t('scenarios-visible-to-visitors')}
          slotProps={{ typography: { sx: { fontSize: 13, ml: 0.5 } } }}
          sx={{ m: 0 }}
        />
        <Box>
          <FieldLabel>{t('scenarios-role')}</FieldLabel>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={role}
            aria-label={t('scenarios-role')}
            onChange={(_, next: CreatableRole | typeof NO_ROLE | null) => {
              // Clicking the selected option would clear the group; keep it selected.
              if (next !== null) setRole(next);
            }}
          >
            <ToggleButton value={NO_ROLE} sx={{ ...buttonSx, fontSize: 12, py: 0.25 }}>
              {t('scenarios-role-none')}
            </ToggleButton>
            {CREATABLE_ROLES.map((kind) => (
              <ToggleButton
                key={kind}
                value={kind}
                disabled={takenRoles.has(kind)}
                sx={{ ...buttonSx, fontSize: 12, py: 0.25 }}
              >
                {t(
                  kind === ScenarioKind.Baseline
                    ? 'scenarios-role-baseline'
                    : 'scenarios-role-progress-tracking'
                )}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {anyRoleTaken && <FormHelperText>{t('scenarios-roles-taken-hint')}</FormHelperText>}
        </Box>
        <FormControl size="small" fullWidth>
          <FieldLabel>{t('scenarios-start-from')}</FieldLabel>
          <Select
            value={copyFrom}
            displayEmpty
            onChange={(e) => setCopyFrom(e.target.value)}
            inputProps={{ 'aria-label': t('scenarios-start-from') }}
            sx={{ fontSize: 13 }}
          >
            <MenuItem value={EMPTY_SOURCE} sx={{ fontSize: 13 }}>
              {t('scenarios-start-from-empty')}
            </MenuItem>
            {scenarios.map((scenario) => (
              <MenuItem key={scenario.uuid} value={scenario.uuid} sx={{ fontSize: 13 }}>
                {t('scenarios-start-from-copy', { name: scenario.name })}
              </MenuItem>
            ))}
          </Select>
          <FormHelperText sx={{ mx: 0 }}>{t('scenarios-start-from-hint')}</FormHelperText>
        </FormControl>
      </PanelBody>
      <PanelFooter>
        <Button size="small" onClick={onClose} disabled={creating} sx={{ ...buttonSx, ml: 'auto' }}>
          {t('common-cancel')}
        </Button>
        <Button
          variant="contained"
          size="small"
          onClick={create}
          disabled={!trimmedName || creating}
          sx={buttonSx}
        >
          {creating ? t('common-creating') : t('common-create')}
        </Button>
      </PanelFooter>
    </>
  );
}

type Props = {
  /** UUID of the scenario to show, `NEW_SCENARIO` for an unsaved one, or null when closed. */
  selected: string | null;
  onClose: () => void;
  width: number;
};

/**
 * The scenario details drawer, which opens on top of the Scenarios panel: the
 * properties of one scenario, or of a new one that is not created yet.
 */
export default function ScenarioDetailsPanel({ selected, onClose, width }: Props) {
  const t = useTranslations('model-editor');
  const editorContext = useEditorApolloContext();
  const readOnly = useIsEditorReadOnly();
  const open = selected !== null;
  // Served from the cache the list panel keeps current.
  const { data, loading } = useQuery(GET_EDITOR_SCENARIOS, {
    context: editorContext,
    skip: !open,
  });
  const scenarios = (data?.instance.model.scenarios ?? []).filter(
    (scenario) => scenario.kind !== ScenarioKind.Custom
  );
  const isNew = selected === NEW_SCENARIO;
  const scenario = isNew ? null : (scenarios.find((item) => item.uuid === selected) ?? null);

  let content: ReactNode = null;
  if (isNew && !readOnly) {
    content = <NewScenario scenarios={scenarios} onClose={onClose} />;
  } else if (scenario) {
    // Keyed so that the fields' local drafts start from the scenario shown.
    content = <ExistingScenario key={scenario.uuid} scenario={scenario} onClose={onClose} />;
  } else if (open && !loading) {
    content = (
      <>
        <PanelHeader title={t('scenarios-title')} onClose={onClose} />
        <PanelBody>
          <Typography sx={{ color: 'text.secondary' }}>{t('scenarios-not-found')}</Typography>
        </PanelBody>
      </>
    );
  }

  return (
    <Drawer
      variant="persistent"
      anchor="right"
      open={open}
      slotProps={{
        paper: {
          component: 'section',
          'aria-labelledby': 'scenario-details-title',
          sx: {
            width,
            maxWidth: '100vw',
            boxShadow: 14,
            zIndex: (theme) => theme.zIndex.drawer + 1,
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      {content}
    </Drawer>
  );
}
