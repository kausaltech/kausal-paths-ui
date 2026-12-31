import { type ReactNode, useState } from 'react';

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Snackbar,
} from '@mui/material';

import { useTranslations } from 'next-intl';

import { type UnsavedChanges, unsavedCount, useUnsavedActions } from './useSaveSessionScenario';

const buttonSx = { textTransform: 'none' } as const;

type Step = () => Promise<void>;

/**
 * Guards the steps that take another scenario onto the graph: choosing one in
 * the selector, adding a new one, duplicating. The session holds unsaved changes
 * for one scenario at a time, so they are saved or discarded before the step
 * runs; the user is asked which.
 *
 * @param unsaved the scenario on the graph, with what is unsaved on it
 * @param canSave false in the published preview, where nothing can be stored
 * @returns `leave` to run a step behind the guard, and `element` to render
 */
export function useLeaveScenarioGuard(
  unsaved: UnsavedChanges | null,
  canSave: boolean
): { leave: (step: Step) => void; busy: boolean; element: ReactNode } {
  const t = useTranslations('model-editor');
  const { save, discard } = useUnsavedActions();
  const [pending, setPending] = useState<{ step: Step } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = unsaved ? unsavedCount(unsaved) : 0;

  const run = (step: Step, before?: Step) => {
    setBusy(true);
    setError(null);
    (before ? before() : Promise.resolve())
      .then(step)
      .then(() => setPending(null))
      .catch((err: unknown) =>
        setError(err instanceof Error && err.message ? err.message : t('scenarios-activate-failed'))
      )
      .finally(() => setBusy(false));
  };

  const saveFirst = async () => {
    if (!unsaved) return;
    const name = unsaved.draft.properties.name;
    if (name !== undefined && !name.trim()) throw new Error(t('scenarios-name-required'));
    const { notStored } = await save(unsaved);
    // What was not stored is still unsaved; leaving now would lose it unseen.
    if (notStored.length > 0) {
      throw new Error(t('scenarios-session-save-partial', { parameters: notStored.join(', ') }));
    }
  };

  const element = (
    <>
      <Dialog
        open={pending !== null}
        onClose={busy ? undefined : () => setPending(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {t('scenarios-leave-unsaved-title', { name: unsaved?.scenario.name ?? '' })}
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: 14 }}>
            {t('scenarios-leave-unsaved-body', { count, name: unsaved?.scenario.name ?? '' })}
          </DialogContentText>
          {error && (
            <Alert severity="error" sx={{ mt: 2, whiteSpace: 'pre-line' }}>
              {error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPending(null)} disabled={busy} sx={buttonSx}>
            {t('common-cancel')}
          </Button>
          <Button
            onClick={() => pending && unsaved && run(pending.step, () => discard(unsaved))}
            disabled={busy}
            sx={buttonSx}
          >
            {t('scenarios-leave-discard')}
          </Button>
          {canSave && (
            <Button
              onClick={() => pending && run(pending.step, saveFirst)}
              variant="contained"
              disabled={busy}
              sx={buttonSx}
            >
              {t('scenarios-leave-save')}
            </Button>
          )}
        </DialogActions>
      </Dialog>
      {/* A step that fails without the dialog has nowhere else to say so. */}
      <Snackbar
        open={error !== null && pending === null}
        autoHideDuration={8000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <Alert severity="error" onClose={() => setError(null)} sx={{ whiteSpace: 'pre-line' }}>
          {error}
        </Alert>
      </Snackbar>
    </>
  );

  return {
    leave: (step) => {
      if (count > 0) {
        setError(null);
        setPending({ step });
      } else {
        run(step);
      }
    },
    busy,
    element,
  };
}
