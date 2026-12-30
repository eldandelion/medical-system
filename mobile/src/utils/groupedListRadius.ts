/**
 * Calculates adaptive segmented corner curvature matching Material 3:
 * - Single item: fully rounded pill capsule (20px)
 * - First item: large top radius (20px), subtle bottom radius (4px)
 * - Middle items: subtle continuous radius (4px)
 * - Last item: subtle top radius (4px), large bottom radius (20px)
 */
export const getGroupedItemCornerRadius = (index: number, total: number): string => {
  if (total <= 1) return 'rounded-[20px]';
  if (index === 0) return 'rounded-t-[20px] rounded-b-[4px]';
  if (index === total - 1) return 'rounded-t-[4px] rounded-b-[20px]';
  return 'rounded-[4px]';
};
