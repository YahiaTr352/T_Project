import type { CreativeUploadField } from '@/lib/api/invitations';

export type ArtworkRegion = Pick<CreativeUploadField, 'x' | 'y' | 'width' | 'height'>;
type FontBox = ArtworkRegion & Pick<CreativeUploadField, 'fontSize' | 'alignment'>;

export function growArtworkField(box: FontBox, fontSize: number, neighbours: readonly ArtworkRegion[]): ArtworkRegion {
  'worklet';
  const { x, y, width, height } = box;
  if (fontSize <= box.fontSize) return { x, y, width, height };
  const scale = fontSize / box.fontSize;
  const right = x + width;
  const bottom = y + height;
  // Leave room for server rounding where the field approaches a neighbour.
  const clearance = 0.0002;
  let minX = 0;
  let maxX = 100;
  for (const neighbour of neighbours) {
    if (neighbour.y >= bottom || neighbour.y + neighbour.height <= y) continue;
    const neighbourRight = neighbour.x + neighbour.width;
    if (neighbourRight <= x + 1e-8) minX = Math.max(minX, Math.min(x, neighbourRight + clearance));
    if (neighbour.x >= right - 1e-8) maxX = Math.min(maxX, Math.max(right, neighbour.x - clearance));
  }
  const grownWidth = Math.min(width * scale, maxX - minX);
  const anchor = box.alignment === 'right' ? 1 : box.alignment === 'left' ? 0 : 0.5;
  const grownX = Math.max(minX, Math.min(maxX - grownWidth, x - (grownWidth - width) * anchor));

  let minY = 0;
  let maxY = 100;
  for (const neighbour of neighbours) {
    if (neighbour.x >= grownX + grownWidth || neighbour.x + neighbour.width <= grownX) continue;
    const neighbourBottom = neighbour.y + neighbour.height;
    if (neighbourBottom <= y + 1e-8) minY = Math.max(minY, Math.min(y, neighbourBottom + clearance));
    if (neighbour.y >= bottom - 1e-8) maxY = Math.min(maxY, Math.max(bottom, neighbour.y - clearance));
  }
  const grownHeight = Math.min(height * scale, maxY - minY);
  const grownY = Math.max(minY, Math.min(maxY - grownHeight, y - (grownHeight - height) / 2));
  const precision = 10000;
  const leftUnits = Math.round(grownX * precision);
  const topUnits = Math.round(grownY * precision);
  return {
    x: leftUnits / precision,
    y: topUnits / precision,
    width: Math.min(Math.round(grownWidth * precision), 100 * precision - leftUnits) / precision,
    height: Math.min(Math.round(grownHeight * precision), 100 * precision - topUnits) / precision,
  };
}
