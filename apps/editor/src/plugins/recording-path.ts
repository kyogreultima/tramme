// A Path2D that records instead of drawing: the sandbox's nodes build their
// outline with `new Path2D()` as anywhere else, and this class captures the
// commands, written as SVG path data that crosses the boundary as a string and
// is rebuilt as a real Path2D on the page (`new Path2D(data)`). It is the
// vector exports' recording path (interop's record2d.ts): arcs go out as cubic
// Béziers, rectangles as lines, so the data parses everywhere.

export { RecordedPath as RecordingPath2D } from '@tramme/interop';
