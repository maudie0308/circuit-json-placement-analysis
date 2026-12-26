import { expect, test } from "bun:test"
import { analyzeAllPlacements } from "../lib/index"

const CIRCLE_VERTEX_COUNT = 256
const CIRCLE_RADIUS_MM = 25

const circularOutline = Array.from({ length: CIRCLE_VERTEX_COUNT }, (_, i) => {
  const angle = (2 * Math.PI * i) / CIRCLE_VERTEX_COUNT
  return {
    x: CIRCLE_RADIUS_MM * Math.cos(angle),
    y: CIRCLE_RADIUS_MM * Math.sin(angle),
  }
})

test("dense curved outlines stay fast and keep empty spaces inside, and diagonal overhangs omit cardinal moves", () => {
  const startedAt = performance.now()
  const circleReport = analyzeAllPlacements([
    {
      type: "pcb_board",
      center: { x: 0, y: 0 },
      width: 50,
      height: 50,
      outline: circularOutline,
    },
  ]).getReport()
  const elapsedMs = performance.now() - startedAt

  // Generous bound; the unbounded sampler took ~25s for this board.
  expect(elapsedMs).toBeLessThan(3000)
  expect(circleReport.boardTopLayer?.boardArea).toBeGreaterThan(1960)
  expect(circleReport.boardTopLayer?.boardArea).toBeLessThan(1964)
  expect(circleReport.boardTopLayer?.largeEmptySpaces.length).toBeGreaterThan(0)
  for (const space of circleReport.boardTopLayer?.largeEmptySpaces ?? []) {
    for (const corner of [
      { x: space.bounds.min_x, y: space.bounds.min_y },
      { x: space.bounds.max_x, y: space.bounds.min_y },
      { x: space.bounds.max_x, y: space.bounds.max_y },
      { x: space.bounds.min_x, y: space.bounds.max_y },
    ]) {
      expect(Math.hypot(corner.x, corner.y)).toBeLessThanOrEqual(
        CIRCLE_RADIUS_MM + 1e-6,
      )
    }
  }

  // Triangle (0,0),(10,0),(0,10) with a 4x4 part centered at (7,7): no single
  // cardinal move fits it inside, so no cardinal move may be suggested.
  const triangleAnalysis = analyzeAllPlacements([
    {
      type: "pcb_board",
      center: { x: 5, y: 5 },
      width: 10,
      height: 10,
      outline: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ],
    },
    {
      type: "source_component",
      source_component_id: "source_u1",
      name: "U1",
      ftype: "simple_chip",
    },
    {
      type: "pcb_component",
      source_component_id: "source_u1",
      pcb_component_id: "pcb_u1",
      center: { x: 7, y: 7 },
      width: 4,
      height: 4,
      layer: "top",
    },
  ])
  const offBoard = triangleAnalysis
    .getIssues()
    .filter((issue) => issue.type === "off_board")
  expect(offBoard).toHaveLength(1)
  expect(offBoard[0]?.componentA).toBe("U1")
  expect(offBoard[0]?.suggested_move).toBeUndefined()
  expect(triangleAnalysis.getString()).not.toContain("Suggested move: move U1")
})
