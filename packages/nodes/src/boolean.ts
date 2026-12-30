// The boolean group (plan J4): its children's shapes combined, by union, subtraction, intersection, exclusion or
// division, drawn with the group's own fill and stroke. The children stay to edit and animate; they are not drawn.

import { SHAPE_OPS, type PathValue, type ShapeOp } from '@tramme/core';
import { outlineNode, type Painted } from './outlines.ts';

const EMPTY: PathValue = { v: [], closed: true };

export const booleanShape = {
  ...outlineNode<Painted & { op: ShapeOp; $path?: PathValue | null }>({
    type: 'shape.boolean', title: 'Shape operation', description: 'shapes combined: their union, the first less the others, what they share, what only one covers, or the pieces they cut each other into; the shapes inside stay editable',
    props: { op: { type: 'enum', default: 'union', options: SHAPE_OPS, label: 'Operation', animatable: false } },
    ai: { when: 'a shape cut out of another or shapes merged (a ring, a badge with a notch, a speech bubble) that stays editable', avoid: 'hiding part of a picture or a text: a mask does that', example: { op: 'subtract' } },
    outline: (p) => p.$path ?? EMPTY,
  }),
  container: true,
  shapeChildren: true,
};
