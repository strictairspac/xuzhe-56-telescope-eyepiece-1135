<script setup lang="ts">
import { computed, ref } from 'vue'
import { useSurveyStore } from '../surveyStore'
import {
  cellKey,
  parseCellKey,
  tileCenter,
  tileRadius,
  type Arrangement,
  type CellInfo,
  type Star,
  type Tile,
} from '../domain/survey'
import { rowTime } from '../core/workspace'
import SectionHead from '../components/SectionHead.vue'

const survey = useSurveyStore()
const arrangement = ref<Arrangement>('A')
const message = ref('')
const selectedTile = ref(survey.state.tiles[0]?.id ?? '')

// SVG 视图参数：统一以度为坐标，留出边距
const SIZE = 640
const PAD = 34
const inner = SIZE - PAD * 2
const cellSize = survey.state.cellSize
const spanI = computed(() => Math.max(1, survey.coverage.value.bounds.iMax - survey.coverage.value.bounds.iMin + 1))
const spanJ = computed(() => Math.max(1, survey.coverage.value.bounds.jMax - survey.coverage.value.bounds.jMin + 1))
const span = computed(() => Math.max(spanI.value, spanJ.value) * cellSize)
const scale = computed(() => inner / span.value)
function projectX(degree: number) {
  const mid = ((survey.coverage.value.bounds.iMin + survey.coverage.value.bounds.iMax + 1) / 2) * cellSize
  return SIZE / 2 + (degree - mid) * scale.value
}
function projectY(degree: number) {
  const mid = ((survey.coverage.value.bounds.jMin + survey.coverage.value.bounds.jMax + 1) / 2) * cellSize
  return SIZE / 2 - (degree - mid) * scale.value
}
function cellRect(cell: CellInfo) {
  const [i, j] = parseCellKey(cell.key)
  const x0 = i * cellSize
  const y0 = (j + 1) * cellSize
  return {
    x: projectX(x0),
    y: projectY(y0),
    width: cellSize * scale.value,
    height: cellSize * scale.value,
  }
}

const rects = computed(() =>
  survey.coverage.value.cells.map((cell: CellInfo) => ({ cell, rect: cellRect(cell) })),
)

const visibleTiles = computed(() =>
  survey.state.tiles
    .filter((tile: Tile) => tile.sheet === 'west' || arrangement.value === 'A' || tile.centerB)
    .map((tile: Tile) => {
      const center = tileCenter(tile, arrangement.value)
      const radius = tileRadius(tile)
      return {
        tile,
        cx: projectX(center.x),
        cy: projectY(center.y),
        r: radius * scale.value,
      }
    }),
)

const starMarks = computed(() =>
  survey.state.stars.map((star: Star) => {
    const point = arrangement.value === 'B' && star.mirror ? star.mirror : star.point
    return {
      star,
      cx: projectX(point.x),
      cy: projectY(point.y),
      cellKey: cellKey(Math.floor(point.x / cellSize), Math.floor(point.y / cellSize)),
    }
  }),
)

const next = computed(() => survey.nextLook.value)
const nextRect = computed(() => {
  if (!next.value) return undefined
  const [i, j] = parseCellKey(next.value.cellKey)
  const x0 = i * cellSize
  const y0 = (j + 1) * cellSize
  return {
    x: projectX(x0),
    y: projectY(y0),
    width: cellSize * scale.value,
    height: cellSize * scale.value,
  }
})

function tileLabel(id: string) {
  return survey.state.tiles.find((tile: Tile) => tile.id === id)?.label ?? id
}

function scanCell(cell: CellInfo) {
  if (!selectedTile.value) {
    message.value = '请先选择负责该格的星图。'
    return
  }
  const result = survey.recordScan(cell.key, selectedTile.value)
  message.value = result.duplicated
    ? `「${tileLabel(selectedTile.value)}」在格 ${cell.key} 的登记已存在，未重复计算覆盖。`
    : `已登记：${tileLabel(selectedTile.value)} 扫过格 ${cell.key}。`
}

function scanRecommended() {
  if (!next.value) {
    message.value = '拼合范围内已无待扫格。'
    return
  }
  if (!selectedTile.value) {
    message.value = '请先选择负责该格的星图。'
    return
  }
  const result = survey.recordScan(next.value.cellKey, selectedTile.value, '下一眼')
  message.value = result.duplicated
    ? `该格已有「${tileLabel(selectedTile.value)}」的登记，未重复计算。`
    : `下一眼完成：已把格 ${next.value.cellKey} 记到「${tileLabel(selectedTile.value)}」名下。`
}

// 重试登记同一幅星图（位置不变，模拟中断后恢复再提交）
function retryRegister(tile: Tile) {
  const result = survey.registerTile({
    id: tile.id,
    label: tile.label,
    sheet: tile.sheet,
    eyepieceId: tile.eyepieceId,
    fieldOfView: tile.fieldOfView,
    center: tile.center,
    centerB: tile.centerB,
  })
  message.value = result.duplicated
    ? `「${tile.label}」为重复登记，已按同一幅合并，覆盖格不重复计算。`
    : `「${tile.label}」已重新登记。`
}

const legend = [
  { cls: 'both', text: '两种拼法都扫得到' },
  { cls: 'onlyA', text: '只在拼法 A（当前朝向）里' },
  { cls: 'onlyB', text: '只在拼法 B（翻面朝向）里' },
  { cls: 'gap', text: '两种拼法都没盖到' },
]

const classTone: Record<string, string> = {
  both: 'good',
  onlyA: 'warn',
  onlyB: 'neutral',
  gap: 'gap',
}
</script>

<template>
  <main>
    <SectionHead title="巡天拼星" hint="按各目镜的真视场把星图拼到统一网格：西片为准，东片三幅沿两颗同名星的连线存在两种翻面拼法。" />

    <div class="survey-grid">
      <section class="panel survey-map-panel">
        <div class="map-toolbar">
          <div class="seg" role="group" aria-label="拼法切换">
            <button type="button" :aria-pressed="arrangement === 'A'" @click="arrangement = 'A'">拼法 A · 当前朝向</button>
            <button type="button" :aria-pressed="arrangement === 'B'" @click="arrangement = 'B'">拼法 B · 沿连线翻面</button>
          </div>
          <ul class="legend">
            <li v-for="item in legend" :key="item.cls">
              <span class="swatch" :data-tone="classTone[item.cls]" aria-hidden="true" />{{ item.text }}
            </li>
          </ul>
        </div>

        <svg class="survey-map" :viewBox="`0 0 ${SIZE} ${SIZE}`" role="img" aria-label="真视场拼合网格与下一眼位置">
          <rect :x="0" :y="0" :width="SIZE" :height="SIZE" class="map-bg" />
          <g v-for="entry in rects" :key="entry.cell.key">
            <rect
              :x="entry.rect.x" :y="entry.rect.y"
              :width="entry.rect.width" :height="entry.rect.height"
              :data-tone="classTone[entry.cell.cls]"
              :data-scanned="entry.cell.scanned"
              class="cell"
              role="button"
              :aria-label="`格 ${entry.cell.key}，${entry.cell.cls}，${entry.cell.scanned ? '已扫' : '未扫'}`"
              @click="scanCell(entry.cell)"
            >
              <title>格 {{ entry.cell.key }} · {{ entry.cell.cls }}{{ entry.cell.scanned ? ' · 已扫：' + entry.cell.scannedBy.map(tileLabel).join('、') : '' }}</title>
            </rect>
            <text :x="entry.rect.x + 4" :y="entry.rect.y + 13" class="cell-tag">{{ entry.cell.key }}</text>
            <text v-if="entry.cell.scanned" :x="entry.rect.x + entry.rect.width - 5" :y="entry.rect.y + entry.rect.height - 5"
              class="cell-done" text-anchor="end">✓</text>
          </g>

          <g v-for="entry in visibleTiles" :key="'tile-' + entry.tile.id">
            <circle :cx="entry.cx" :cy="entry.cy" :r="entry.r" class="fov" :data-sheet="entry.tile.sheet" />
            <text :x="entry.cx" :y="entry.cy - entry.r - 4" class="fov-label" text-anchor="middle">{{ entry.tile.label }}</text>
          </g>

          <g v-for="mark in starMarks" :key="mark.star.id">
            <circle :cx="mark.cx" :cy="mark.cy" :r="mark.star.faint ? 3.2 : 5" class="star" :data-faint="mark.star.faint" />
            <text :x="mark.cx + 7" :y="mark.cy + 4" class="star-label" :data-faint="mark.star.faint">
              {{ mark.star.name }}{{ mark.star.mirror ? '（共星）' : '' }}
            </text>
          </g>

          <g v-if="next && nextRect">
            <rect
              :x="nextRect.x" :y="nextRect.y" :width="nextRect.width" :height="nextRect.height"
              class="next-look"
            >
              <title>下一眼：格 {{ next.cellKey }}</title>
            </rect>
            <text :x="nextRect.x + nextRect.width / 2" :y="nextRect.y - 6" class="next-label" text-anchor="middle">下一眼 → {{ next.cellKey }}</text>
          </g>
        </svg>
        <p class="map-tip">点击任意格可用所选星图登记扫描；刷新页面后每幅星位和扫描记录都会从浏览器存储恢复。</p>
        <p v-if="message" class="feedback" role="alert">{{ message }}</p>
      </section>

      <aside class="survey-side">
        <section class="panel">
          <h2>下一眼</h2>
          <template v-if="next">
            <p class="next-key">格 <strong>{{ next.cellKey }}</strong><span class="next-kind" :data-kind="next.kind">{{ next.kind === 'anchor' ? '补认共星' : '补空白格' }}</span></p>
            <p>{{ next.reason }}</p>
            <label class="field">
              <span>用哪幅星图看</span>
              <select v-model="selectedTile">
                <option v-for="tile in survey.state.tiles" :key="tile.id" :value="tile.id">{{ tile.label }} · 真视场 {{ tile.fieldOfView.toFixed(2) }}°</option>
              </select>
            </label>
            <div class="actions action-row">
              <AppButton primary @click="scanRecommended">登记这一眼</AppButton>
            </div>
          </template>
          <p v-else class="muted">拼合范围内的格都已扫过，明晚可按选定朝向找回东片暗星。</p>
        </section>

        <section class="panel">
          <h2>覆盖账</h2>
          <ul class="cover-stats">
            <li><span class="swatch" data-tone="good" />两种拼法都盖到 <strong>{{ survey.coverage.value.counts.both }}</strong> 格</li>
            <li><span class="swatch" data-tone="warn" />仅拼法 A <strong>{{ survey.coverage.value.counts.onlyA }}</strong> 格</li>
            <li><span class="swatch" data-tone="neutral" />仅拼法 B <strong>{{ survey.coverage.value.counts.onlyB }}</strong> 格</li>
            <li><span class="swatch" data-tone="gap" />两拼法合计范围 <strong>{{ survey.coverage.value.union.size }}</strong> 格</li>
            <li>已登记扫描 <strong>{{ survey.coverage.value.counts.scanned }}</strong> 格 · 剩余空白 <strong>{{ survey.coverage.value.counts.blanks }}</strong> 格</li>
          </ul>
        </section>

        <section class="panel">
          <h2>已登记星图（{{ survey.state.tiles.length }} 幅）</h2>
          <ul class="tile-list">
            <li v-for="tile in survey.state.tiles" :key="tile.id">
              <div>
                <strong>{{ tile.label }}</strong>
                <small>{{ tile.sheet === 'west' ? '西片基准' : '东片拼图' }} · 真视场 {{ tile.fieldOfView.toFixed(2) }}° · 目镜 {{ tile.eyepieceId }}</small>
                <small v-if="tile.registeredAt">登记于 {{ rowTime(tile.registeredAt) }}</small>
              </div>
              <AppButton class="small-button" @click="retryRegister(tile)">重试登记</AppButton>
            </li>
          </ul>
        </section>

        <section class="panel">
          <h2>扫描流水</h2>
          <p v-if="!survey.state.scans.length" class="muted">还没有扫描登记。</p>
          <ul v-else class="scan-list">
            <li v-for="scan in survey.state.scans" :key="scan.id">
              <span>格 {{ scan.cellKey }} · {{ tileLabel(scan.tileId) }}<small>{{ rowTime(scan.at) }}{{ scan.note ? ' · ' + scan.note : '' }}</small></span>
              <button type="button" class="text-button" @click="survey.removeScan(scan.id)">撤销</button>
            </li>
          </ul>
          <div class="actions action-row">
            <AppButton @click="survey.reset()">恢复初始巡天</AppButton>
          </div>
        </section>
      </aside>
    </div>
  </main>
</template>
