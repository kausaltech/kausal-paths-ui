import { useState } from 'react';

import { Alert, FormControl, InputLabel, MenuItem, Paper, Select, Typography } from '@mui/material';

import { useMutation } from '@apollo/client/react';
import { useTranslations } from 'next-intl';

import type { DatasetDetailFieldsFragment } from '@/common/__generated__/graphql';
import { useInstance } from '@/common/instance';
import { gradedDataPoint, qualityLevels } from './data-quality';
import { UPDATE_DATA_POINTS } from './queries';

const NO_GRADE = '';

// The data-quality grade of the selected value. Shown for a value whose metric
// is graded, and for a cell of the quality metric, which only shows the grade
// of the value beside it. Changing the grade recomputes the model like any
// other edit, so its effect on the total data quality is visible at once.
export default function DataPointQualitySection({
  dataset,
  dataPointId,
  onGradeChanged,
  readOnly,
}: {
  dataset: DatasetDetailFieldsFragment;
  dataPointId: string;
  onGradeChanged: () => Promise<unknown>;
  readOnly: boolean;
}) {
  const t = useTranslations('model-editor');
  const instance = useInstance();
  const [updateDataPoints] = useMutation(UPDATE_DATA_POINTS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const levels = qualityLevels(dataset);
  const graded = gradedDataPoint(dataset, dataPointId);
  if (levels.length === 0 || graded === null) return null;

  const current = graded.evidence?.qualityLevel?.id ?? NO_GRADE;
  const selectedIsProjection = graded.id !== dataPointId;

  const handleChange = async (levelId: string) => {
    if (levelId === current || saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await updateDataPoints({
        variables: {
          instanceId: instance.id,
          datasetId: dataset.id,
          input: [
            {
              dataPointId: graded.id,
              input: { qualityLevelId: levelId === NO_GRADE ? null : levelId },
            },
          ],
        },
      });
      const payload = result.data?.instanceEditor.datasetEditor.updateDataPoints;
      if (payload?.__typename === 'OperationInfo') {
        throw new Error(payload.messages.map((m) => m.message).join('; '));
      }
      await onGradeChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const labelId = `quality-grade-${graded.id}`;
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
      <Typography variant="subtitle1" sx={{ mb: 2 }}>
        {t('datasets-quality-grade')}
      </Typography>
      {selectedIsProjection && (
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
          {t('datasets-quality-grade-of-value')}
        </Typography>
      )}
      <FormControl fullWidth size="small" disabled={readOnly || saving}>
        <InputLabel id={labelId}>{t('datasets-quality-grade')}</InputLabel>
        <Select
          labelId={labelId}
          label={t('datasets-quality-grade')}
          value={current}
          onChange={(e) => void handleChange(e.target.value)}
        >
          <MenuItem value={NO_GRADE}>
            <em>{t('datasets-quality-no-grade')}</em>
          </MenuItem>
          {levels.map((level) => (
            <MenuItem key={level.id} value={level.id} title={level.description || undefined}>
              {level.name && level.name !== level.identifier
                ? `${level.identifier} – ${level.name}`
                : level.identifier}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      {error && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {error}
        </Alert>
      )}
    </Paper>
  );
}
