import { seedSurvey } from '../domain/surveySeed'
import type { SurveyState } from '../domain/survey'
import { meta } from './workspace'

const key = meta.slug + ':survey:v1'

export function readSurvey(): SurveyState | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Array.isArray(data.tiles) || !Array.isArray(data.stars) || !Array.isArray(data.scans)) return
    if (typeof data.cellSize !== 'number' || data.cellSize <= 0) return
    return data as SurveyState
  } catch {
    return undefined
  }
}

export function writeSurvey(state: SurveyState) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存巡天进度，请释放存储空间后再登记。'
  }
}

export function resetSurvey(): SurveyState {
  const fresh = structuredClone(seedSurvey)
  writeSurvey(fresh)
  return fresh
}
