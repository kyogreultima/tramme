// Where a tour's step goes (plan S12): beside its place, never over it when the screen leaves room. No DOM: the
// rectangles come from the engine, so the choice is tested alone.

export type Side = 'top' | 'right' | 'bottom' | 'left';
/** the room a step's box needs, in px (its widest, as the stylesheet draws it, and a usual height) */
export const STEP_BOX = { width: 348, height: 220 };

/** the side asked for when the box fits there, else the side with the most room around the place */
export function bestSide(place: { left: number; top: number; right: number; bottom: number }, screen: { width: number; height: number }, wanted?: Side): Side {
  const room: Record<Side, number> = {
    left: place.left, right: screen.width - place.right, top: place.top, bottom: screen.height - place.bottom,
  };
  const need = (side: Side) => (side === 'left' || side === 'right' ? STEP_BOX.width : STEP_BOX.height);
  // what is left once the box is there: the side that leaves the most wins, the one asked for when it fits at all
  const spare = (side: Side) => room[side] - need(side);
  if (wanted && spare(wanted) >= 0) return wanted;
  const sides: Side[] = ['right', 'left', 'bottom', 'top'];
  return sides.reduce((best, side) => (spare(side) > spare(best) ? side : best));
}
