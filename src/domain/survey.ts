// 巡天拼星：按目镜真视场把各幅星图拼到统一网格上
// 坐标单位为度，西片中心固定在全局原点，东片按同名星锚定。

export type Point = { x: number; y: number }
export type Sheet = 'west' | 'east'
export type Arrangement = 'A' | 'B'

export type Star = {
  id: string
  name: string
  point: Point
  faint?: boolean
  // 同名星在另一拼法中的镜像位置（仅东片定位星需要）
  mirror?: Point
}

export type Tile = {
  id: string
  label: string
  sheet: Sheet
  eyepieceId: string
  fieldOfView: number
  // 西片只有一个固定位置；东片按拼法 A/B 各给一个中心
  center: Point
  centerB?: Point
  registeredAt?: string
}

export type Scan = {
  id: string
  cellKey: string
  tileId: string
  at: string
  note: string
}

export type SurveyState = {
  tiles: Tile[]
  stars: Star[]
  scans: Scan[]
  cellSize: number
}

export type CellClass = 'both' | 'onlyA' | 'onlyB' | 'gap'
export type CellInfo = {
  key: string
  i: number
  j: number
  center: Point
  classes: Record<Arrangement, boolean>
  cls: CellClass
  scanned: boolean
  scannedBy: string[]
}

const round4 = (value: number) => Math.round(value * 10000) / 10000

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

// 点关于过两点的直线的镜像（沿两星连线翻面）
export function reflectAcrossLine(point: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)
  return {
    x: round4(2 * (a.x + t * dx) - point.x),
    y: round4(2 * (a.y + t * dy) - point.y),
  }
}

export function tileRadius(tile: Tile) {
  return tile.fieldOfView / 2
}

export function tileCenter(tile: Tile, arrangement: Arrangement): Point {
  if (tile.sheet === 'west' || arrangement === 'A' || !tile.centerB) return tile.center
  return tile.centerB
}

// 一幅圆形视场盖住的网格格键（格心落入圆内才算覆盖）
export function coveredCellKeys(center: Point, radius: number, cellSize: number): Set<string> {
  const keys = new Set<string>()
  const iMin = Math.ceil((center.x - radius) / cellSize)
  const iMax = Math.floor((center.x + radius) / cellSize)
  const jMin = Math.ceil((center.y - radius) / cellSize)
  const jMax = Math.floor((center.y + radius) / cellSize)
  for (let i = iMin; i <= iMax; i += 1) {
    for (let j = jMin; j <= jMax; j += 1) {
      const cellCenter = { x: (i + 0.5) * cellSize, y: (j + 0.5) * cellSize }
      if (distance(cellCenter, center) <= radius + 1e-9) keys.add(cellKey(i, j))
    }
  }
  return keys
}

export function cellKey(i: number, j: number) {
  return i + ',' + j
}

export function parseCellKey(key: string): [number, number] {
  const [i, j] = key.split(',').map(Number)
  return [i, j]
}

// 某一种拼法下，全部已登记星图合并后的覆盖格
export function arrangementCoverage(tiles: Tile[], arrangement: Arrangement, cellSize: number): Set<string> {
  const covered = new Set<string>()
  for (const tile of tiles) {
    const center = tileCenter(tile, arrangement)
    for (const key of coveredCellKeys(center, tileRadius(tile), cellSize)) covered.add(key)
  }
  return covered
}

export type CoverageModel = {
  keysA: Set<string>
  keysB: Set<string>
  union: Set<string>
  bounds: { iMin: number; iMax: number; jMin: number; jMax: number }
  cells: CellInfo[]
  counts: { both: number; onlyA: number; onlyB: number; scanned: number; blanks: number }
}

export function buildCoverage(state: SurveyState): CoverageModel {
  const keysA = arrangementCoverage(state.tiles, 'A', state.cellSize)
  const keysB = arrangementCoverage(state.tiles, 'B', state.cellSize)
  const union = new Set<string>([...keysA, ...keysB])
  const scannedByCell = new Map<string, Set<string>>()
  for (const scan of state.scans) {
    const bucket = scannedByCell.get(scan.cellKey) ?? new Set<string>()
    bucket.add(scan.tileId)
    scannedByCell.set(scan.cellKey, bucket)
  }
  let iMin = Infinity
  let iMax = -Infinity
  let jMin = Infinity
  let jMax = -Infinity
  for (const key of union) {
    const [i, j] = parseCellKey(key)
    iMin = Math.min(iMin, i)
    iMax = Math.max(iMax, i)
    jMin = Math.min(jMin, j)
    jMax = Math.max(jMax, j)
  }
  if (!Number.isFinite(iMin)) {
    iMin = iMax = jMin = jMax = 0
  }
  const cells: CellInfo[] = []
  const counts = { both: 0, onlyA: 0, onlyB: 0, scanned: 0, blanks: 0 }
  for (let i = iMin; i <= iMax; i += 1) {
    for (let j = jMin; j <= jMax; j += 1) {
      const key = cellKey(i, j)
      const inA = keysA.has(key)
      const inB = keysB.has(key)
      const cls: CellClass = inA && inB ? 'both' : inA ? 'onlyA' : inB ? 'onlyB' : 'gap'
      if (cls === 'both') counts.both += 1
      if (cls === 'onlyA') counts.onlyA += 1
      if (cls === 'onlyB') counts.onlyB += 1
      const scannedBy = [...(scannedByCell.get(key) ?? [])]
      const scanned = scannedBy.length > 0
      if (scanned) counts.scanned += 1
      cells.push({
        key,
        i,
        j,
        center: { x: (i + 0.5) * state.cellSize, y: (j + 0.5) * state.cellSize },
        classes: { A: inA, B: inB },
        cls,
        scanned,
        scannedBy,
      })
    }
  }
  counts.blanks = union.size - counts.scanned
  return { keysA, keysB, union, bounds: { iMin, iMax, jMin, jMax }, cells, counts }
}

// 下一眼推荐：
// 1) 优先第三共星的双胞格——补认连线外共星即可定下整片朝向；
//    双胞格各自只在一种拼法里被覆盖，扫一格还能多锁定一格覆盖。
// 2) 若两个双胞格都已扫过，退回任一种拼法都没盖到的最近空格。
export type NextLook = {
  cellKey: string
  center: Point
  reason: string
  starName?: string
  kind: 'anchor' | 'gap'
}

export function recommendNextLook(state: SurveyState, coverage: CoverageModel): NextLook | undefined {
  const anchor = state.stars.find(star => star.mirror)
  if (anchor?.mirror) {
    const mirror = anchor.mirror
    const pair = [anchor.point, mirror].map(point => {
      const i = Math.floor(point.x / state.cellSize)
      const j = Math.floor(point.y / state.cellSize)
      return { key: cellKey(i, j), center: { x: (i + 0.5) * state.cellSize, y: (j + 0.5) * state.cellSize } }
    })
    const open = pair.find(item => coverage.union.has(item.key) && !isScanned(state, item.key))
    if (open) {
      return {
        cellKey: open.key,
        center: open.center,
        starName: anchor.name,
        kind: 'anchor',
        reason: `对准「${anchor.name}」的双胞格之一：见到它就是对应拼法，见不到则是翻面拼法，一次定下整片朝向；该格只在一种拼法里被覆盖，扫到即少一格空白。`,
      }
    }
  }
  const west = state.tiles.find(tile => tile.sheet === 'west')
  const origin = west ? tileCenter(west, 'A') : { x: 0, y: 0 }
  const gaps = coverage.cells
    .filter(cell => cell.cls !== 'both' && !cell.scanned)
    .sort((a, b) => distance(a.center, origin) - distance(b.center, origin))
  const target = gaps[0]
  if (!target) return undefined
  return {
    cellKey: target.key,
    center: target.center,
    kind: 'gap',
    reason: '两个共星双胞格都已扫过，朝向已可判定；改扫离西片最近、且并非两种拼法都盖到的格，继续压缩空白。',
  }
}

export function isScanned(state: SurveyState, cellKey: string) {
  return state.scans.some(scan => scan.cellKey === cellKey)
}

// 同一幅星图重试登记不重复计算覆盖：按 tileId 去重，只保留最新一次登记
export function mergeTile(tiles: Tile[], incoming: Tile): Tile[] {
  const others = tiles.filter(tile => tile.id !== incoming.id)
  return [...others, incoming]
}

// 同一幅在同一格重复扫，不重复记账
export function mergeScan(scans: Scan[], incoming: Scan): { scans: Scan[]; duplicated: boolean } {
  const duplicated = scans.some(scan => scan.cellKey === incoming.cellKey && scan.tileId === incoming.tileId)
  if (duplicated) return { scans, duplicated: true }
  return { scans: [incoming, ...scans], duplicated: false }
}

export function pointCellKey(point: Point, cellSize: number) {
  return cellKey(Math.floor(point.x / cellSize), Math.floor(point.y / cellSize))
}
