import type { DatasetDetailFieldsFragment } from '@/common/__generated__/graphql';

type Dataset = DatasetDetailFieldsFragment;
type DataPoint = Dataset['dataPoints'][number];
export type QualityLevel = Dataset['qualitySchemes'][number]['levels'][number];

// A metric with `qualityOf` set is a projection: its values are the scores of
// the grades given to the values of another metric, derived on the backend.
// It cannot be written; the grade is set on the graded value instead.
export function projectedMetricIds(dataset: Dataset): Set<string> {
  return new Set(dataset.metrics.filter((m) => m.qualityOf != null).map((m) => m.id));
}

// The grades a dataset offers, in their scheme's order. A dataset belongs to at
// most one framework, and BISKO has one scheme; should there be several, their
// levels are listed one scheme after the other.
export function qualityLevels(dataset: Dataset): QualityLevel[] {
  return dataset.qualitySchemes.flatMap((scheme) =>
    [...scheme.levels].sort((a, b) => a.order - b.order)
  );
}

function sameCell(a: DataPoint, b: DataPoint): boolean {
  if (a.date !== b.date) return false;
  const left = new Set(a.dimensionCategories.map((c) => c.uuid));
  return (
    left.size === b.dimensionCategories.length &&
    b.dimensionCategories.every((c) => left.has(c.uuid))
  );
}

// The data point whose grade the selected cell shows or carries: the point
// itself when its metric is graded, the graded value at the same coordinates
// when the selected cell is in a projected quality column, and null otherwise.
export function gradedDataPoint(dataset: Dataset, dataPointId: string): DataPoint | null {
  const point = dataset.dataPoints.find((dp) => dp.id === dataPointId);
  if (!point) return null;
  const metric = dataset.metrics.find((m) => m.id === point.metric.id);
  if (metric?.qualityOf != null) {
    const gradedMetric = metric.qualityOf;
    return (
      dataset.dataPoints.find((dp) => dp.metric.id === gradedMetric && sameCell(dp, point)) ?? null
    );
  }
  const isGraded = dataset.metrics.some((m) => m.qualityOf === point.metric.id);
  return isGraded ? point : null;
}

// The level whose score a projected cell shows. Scores are distinct within a
// scheme, so the score names its grade.
export function levelForScore(levels: readonly QualityLevel[], score: number | null) {
  if (score == null) return null;
  return levels.find((level) => Math.abs(level.score - score) < 1e-9) ?? null;
}
