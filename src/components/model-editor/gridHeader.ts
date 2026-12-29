import type { DataEditorProps } from '@glideapps/glide-data-grid';

type DrawHeader = NonNullable<DataEditorProps['drawHeader']>;

/**
 * Draw a Glide column header with its title aligned right, to match numeric
 * cells. Glide has no alignment option for headers, so shift its default
 * drawing by the free space. Titles wider than the column stay left-aligned so
 * that their beginning remains visible.
 *
 * The whole content is shifted, so this isn't suitable for columns with a
 * header icon or menu.
 */
export const drawRightAlignedHeader: DrawHeader = ({ ctx, column, rect, theme }, drawContent) => {
  const freeSpace =
    rect.width - 2 * theme.cellHorizontalPadding - ctx.measureText(column.title).width;
  ctx.save();
  ctx.translate(Math.max(0, freeSpace), 0);
  drawContent();
  ctx.restore();
};
