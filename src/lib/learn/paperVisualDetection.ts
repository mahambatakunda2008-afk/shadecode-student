/**
 * PDF.js operator-list visual signal helpers.
 * Counts path construction and painting operators so vector-only diagrams are
 * not mistaken for text-only pages.
 */
export function countPdfVectorGraphicOperations(
  operators: number[],
  ops: Record<string, number>,
): number {
  const vectorOperations = new Set([
    ops.constructPath,
    ops.stroke,
    ops.closeStroke,
    ops.fill,
    ops.eoFill,
    ops.fillStroke,
    ops.eoFillStroke,
    ops.closeFillStroke,
    ops.closeEOFillStroke,
    ops.shadingFill,
  ].filter((value): value is number => Number.isFinite(value)));
  return operators.reduce((count, operator) => count + (vectorOperations.has(operator) ? 1 : 0), 0);
}
