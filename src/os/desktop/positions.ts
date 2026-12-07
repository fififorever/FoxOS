export type Point = { x: number; y: number }
export type PositionSpace = { width: number; height: number }
export type SavedPoint = Point & { space?: PositionSpace }

/** Scale the available travel, so positions at either edge stay at that edge. */
export function resolvePoint(point: SavedPoint, space: PositionSpace): Point {
  const axis = (value: number, from: number | undefined, to: number) =>
    Math.max(0, Math.min(to, from && from > 0 ? (value / from) * to : value))
  return {
    x: axis(point.x, point.space?.width, space.width),
    y: axis(point.y, point.space?.height, space.height),
  }
}
