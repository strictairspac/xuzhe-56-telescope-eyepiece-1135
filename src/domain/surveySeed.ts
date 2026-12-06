import type { Star, SurveyState, Tile } from './survey'

// 真视场（度）。与目镜箱记录同源：
//   星野 24：2·atan(27 / (2×900)) ≈ 1.72°
//   衡星 14：2·atan(17.3 / (2×900)) ≈ 1.10°
export const WEST_FOV = 1.72
export const EAST_FOV = 1.1
export const SURVEY_CELL = 0.45

// 两颗同名锚星与连线外的第三颗共星，全部落在西片视场内。
const S1 = { x: -0.75, y: 0.35 }
const S2 = { x: 0.75, y: 0.35 }
const S3_A = { x: -0.67, y: -0.45 }

// 东片拼法 A 的三幅中心：E1 盖 S1，E2 盖 S2，E3 盖第三共星；
// 拼法 B 是整套东片沿 S1S2 连线翻面后的位置。
const EAST_CENTERS_A = [
  { x: -0.75, y: 0.35 },
  { x: 0.75, y: 0.35 },
  { x: -0.67, y: -0.45 },
]

function reflectY(point: { x: number; y: number }, lineY: number) {
  return { x: point.x, y: Math.round((2 * lineY - point.y) * 10000) / 10000 }
}

const eastTiles: Tile[] = EAST_CENTERS_A.map((center, index) => ({
  id: 'E' + (index + 1),
  label: '东片 ' + (index + 1),
  sheet: 'east',
  eyepieceId: 'O141',
  fieldOfView: EAST_FOV,
  center,
  centerB: reflectY(center, S1.y),
}))

const S3_B = reflectY(S3_A, S1.y)

export const seedSurvey: SurveyState = {
  cellSize: SURVEY_CELL,
  tiles: [
    {
      id: 'W1',
      label: '西片（基准）',
      sheet: 'west',
      eyepieceId: 'O241',
      fieldOfView: WEST_FOV,
      center: { x: 0, y: 0 },
      registeredAt: '2026-12-06T18:02:00.000Z',
    },
    ...eastTiles.map(tile => ({ ...tile, registeredAt: '2026-12-06T18:26:00.000Z' })),
  ],
  stars: [
    { id: 'star-1', name: '檐角一', point: S1 },
    { id: 'star-2', name: '檐角二', point: S2 },
    { id: 'star-3', name: '杉下', point: S3_A, mirror: S3_B },
    // 东片里的暗星，只在一种拼法的格内，留给明晚按图找回
    { id: 'dim-1', name: '暗星·落针', point: { x: -0.67, y: -0.67 }, faint: true },
  ],
  scans: [],
}

export const surveyAnchorNames = ['檐角一', '檐角二']
