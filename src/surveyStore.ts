import { reactive, computed } from 'vue'
import { readSurvey, resetSurvey, writeSurvey } from './core/surveyStorage'
import { seedSurvey } from './domain/surveySeed'
import {
  buildCoverage,
  mergeScan,
  mergeTile,
  recommendNextLook,
  pointCellKey,
  type NextLook,
  type Scan,
  type SurveyState,
  type Tile,
} from './domain/survey'

// 独立于目镜演算工作区：刷新或中断后从浏览器存储恢复每幅星位和扫描登记
const state: SurveyState = reactive(readSurvey() ?? structuredClone(seedSurvey))

function persist() {
  return writeSurvey(state)
}

export function useSurveyStore() {
  const coverage = computed(() => buildCoverage(state))
  const nextLook = computed<NextLook | undefined>(() => recommendNextLook(state, coverage.value))

  // 登记（或重试登记）一幅星图。同一 id 重试只更新位置，不会多算一幅覆盖
  function registerTile(input: Omit<Tile, 'registeredAt'> & { registeredAt?: string }) {
    const tile: Tile = { ...input, registeredAt: new Date().toISOString() }
    const existed = state.tiles.some((item: Tile) => item.id === tile.id)
    state.tiles = mergeTile(state.tiles, tile)
    const error = persist()
    return { error, duplicated: existed }
  }

  // 记录某幅星图扫过某格；同一幅在同一格重试登记不重复计算
  function recordScan(cellKey: string, tileId: string, note = '') {
    const scan: Scan = { id: crypto.randomUUID(), cellKey, tileId, at: new Date().toISOString(), note }
    const result = mergeScan(state.scans, scan)
    state.scans = result.scans
    const error = persist()
    return { error, duplicated: result.duplicated }
  }

  function removeScan(id: string) {
    state.scans = state.scans.filter((scan: Scan) => scan.id !== id)
    persist()
  }

  function reset() {
    const fresh = resetSurvey()
    state.tiles = fresh.tiles
    state.stars = fresh.stars
    state.scans = fresh.scans
    state.cellSize = fresh.cellSize
  }

  function cellOf(point: { x: number; y: number }) {
    return pointCellKey(point, state.cellSize)
  }

  return { state, coverage, nextLook, registerTile, recordScan, removeScan, reset, cellOf }
}
