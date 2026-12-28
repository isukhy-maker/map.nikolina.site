/**
 * Каталог картографических подложек.
 *
 * Источник правды — `shared/mapLayers.ts` в воркспейсе музея; файл
 * `data/plans.js` генерируется из него при публикации модуля. Здесь только
 * чтение каталога и проверки совместимости слоя.
 *
 * У КАЖДОГО слоя своя координатная рамка (`spaceId`, `width`, `height`, `bounds`),
 * поэтому слои с разными размерами не конфликтуют. Слой применяется, только если
 * его рамка внутренне согласована и калибровка подтверждена (`checkPlan`).
 */

import { layerBounds, layerBoundsLatLng, layerViewBounds } from './contract.js'

/** Корень модуля (`map-app/`) — относительно него задаются пути в конфиге. */
export const APP_BASE = new URL('../', import.meta.url)

/** Конфигурационный файл каталога подложек. */
export const PLANS_URL = new URL('./data/plans.js', APP_BASE).href

/** Идентификатор координатного пространства прежней карты. */
export const SPACE_CRS = 'simple'
export const SPACE_ID = 'simple-1123x793'

/**
 * Адрес изображения с версией — чтобы браузер не показал старый кэш.
 * Для файлов через `api/s3/file` параметр `v` занят версией изображения
 * (hero/large/card/thumb), поэтому для них метка кэша — `ver`.
 */
export function planImageUrl(plan) {
  const url = String((plan && plan.image) || '')
  if (!url) return ''
  const version = plan && plan.version != null ? String(plan.version) : ''
  if (!version) return url
  const param = url.indexOf('/api/s3/file') >= 0 ? 'ver' : 'v'
  return url + (url.indexOf('?') === -1 ? '?' : '&') + param + '=' + encodeURIComponent(version)
}

/** Границы подложки в формате Leaflet `[[lat, lng], [lat, lng]]`. */
export function planBoundsLatLng(plan) {
  return layerBoundsLatLng(plan)
}

/** Стартовый вид слоя в формате Leaflet. */
export function planViewBounds(plan) {
  return layerViewBounds(plan)
}

/**
 * Допуск сравнения размеров (как `sizesMatch` в `shared/mapLayersConfig.ts`):
 * доли пикселя и округление до целого (1452.00726 ↔ 1452) — совпадение,
 * реально разные размеры — нет.
 */
export function sizesMatch(a, b) {
  const x = Number(a)
  const y = Number(b)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  if (!(x > 0) || !(y > 0)) return false
  return Math.abs(x - y) <= Math.max(0.5, 0.001 * Math.max(Math.abs(x), Math.abs(y)))
}

/**
 * Проверка согласованности слоя. Возвращает список проблем: если он не пуст,
 * подложку ставить нельзя.
 */
export function checkPlan(plan) {
  const problems = []
  if (!plan) return { ok: false, problems: ['подложка не найдена в каталоге'] }

  if (!plan.image) problems.push('не задан адрес изображения (image)')
  if (plan.status === 'archive') problems.push('это архивный оригинал — он не привязан к координатной сетке')
  if (plan.status === 'preparation') problems.push('подложка ещё готовится к калибровке')

  const box = plan.bounds
  if (!box) {
    problems.push('не заданы границы подложки (bounds)')
  } else {
    if (!(Number(box.width) > 0) || !(Number(box.height) > 0)) {
      problems.push('у границ подложки нулевой размер')
    }
    if (plan.width != null && !sizesMatch(plan.width, box.width)) {
      problems.push('ширина ' + plan.width + ' не совпадает с границами ' + box.width)
    }
    if (plan.height != null && !sizesMatch(plan.height, box.height)) {
      problems.push('высота ' + plan.height + ' не совпадает с границами ' + box.height)
    }
  }

  const calibration = plan.calibration || {}
  if (calibration.required && !calibration.confirmed) {
    problems.push('не подтверждена калибровка' + (calibration.note ? ': ' + calibration.note : ''))
  }

  return { ok: problems.length === 0, problems }
}

/** Можно ли поставить подложку на карту. */
export function isPlanUsable(plan) {
  return !!plan && plan.status === 'active' && checkPlan(plan).ok
}

/** Найти подложку по идентификатору. */
export function findPlan(catalog, planId) {
  if (!catalog || !Array.isArray(catalog.plans)) return null
  return catalog.plans.find((plan) => plan.id === planId) || null
}

/** Вторая подложка той же пары (архивный оригинал ↔ реконструкция). */
export function pairOf(catalog, plan) {
  if (!catalog || !plan || !plan.pairId) return null
  return catalog.plans.find((item) => item.pairId === plan.pairId && item.id !== plan.id) || null
}

/** Координатное пространство слоя (с запасными значениями). */
export function catalogSpace(catalog, plan) {
  const spaces = (catalog && catalog.spaces) || {}
  const spaceId = (plan && (plan.spaceId || (plan.coordinateSpace && plan.coordinateSpace.id))) || SPACE_ID
  const space = spaces[spaceId] || (plan && plan.coordinateSpace) || {}
  const box = layerBounds(plan)
  return {
    id: space.id || spaceId,
    crs: space.crs || SPACE_CRS,
    unit: space.unit || 'px',
    origin: space.origin || 'top-left',
    width: Number(space.width) || box.width,
    height: Number(space.height) || box.height,
  }
}

/**
 * Безопасный локальный путь подложки из `moduleImage` (5В.2З).
 * Принимаются только относительные пути вида `plans/<файл>` (без схемы, `..`,
 * query/hash и ведущего `/`); результат — абсолютный URL внутри модуля.
 */
const MODULE_IMAGE_RE = /^\.?\/?plans\/[A-Za-z0-9._-]+$/

export function resolveModuleImage(moduleImage) {
  const raw = String(moduleImage || '').trim()
  if (!raw) return ''
  if (raw.indexOf('://') !== -1) return ''
  if (raw.indexOf('..') !== -1 || raw.indexOf('?') !== -1 || raw.indexOf('#') !== -1) return ''
  if (raw.charAt(0) === '/') return ''
  if (!MODULE_IMAGE_RE.test(raw)) return ''
  try {
    return new URL(raw.replace(/^\.\//, ''), APP_BASE).href
  } catch (error) {
    return ''
  }
}

/** Домен Chatium CDN: в автономном режиме предпочитаем локальную копию подложки. */
const CHATIUM_CDN_MARK = 'slt.cdn-chatium.io'

/**
 * Адрес подложки слоя: локальная копия (`moduleImage`) или URL из контракта.
 * В режиме снимка (`preferLocal`) локальный файл важнее; в онлайн-режиме URL
 * важнее, кроме случая Chatium CDN, когда есть локальная копия.
 */
export function pickLayerImage(layer, preferLocal) {
  const url = String((layer && layer.image && layer.image.url) || '')
  const local = resolveModuleImage(layer && layer.moduleImage)
  if (preferLocal) return local || url
  if (url && url.indexOf(CHATIUM_CDN_MARK) !== -1 && local) return local
  return url || local
}

/**
 * Каталог из контракта — ОСНОВНОЙ источник (этап 5В): слои приходят из
 * редакционной конфигурации музея (`site_content` → `mapApp.layers`), поэтому
 * новый слой или замена подложки видны без пересборки модуля.
 * `data/plans.js` остаётся запасным вариантом, если контракт без слоёв.
 */
function catalogFromContract(contract, opts) {
  const preferLocal = !!(opts && opts.mode === 'snapshot')
  const layers = (contract && Array.isArray(contract.layers) ? contract.layers : []).map((layer) => ({
    id: layer.id,
    title: layer.title || layer.id,
    kind: layer.kind || 'reconstructed',
    year: layer.year || '',
    pairId: layer.pairId || '',
    image: pickLayerImage(layer, preferLocal),
    activeVersionId: layer.activeVersionId || (layer.image && layer.image.version) || '',
    configRevision: layer.configRevision != null ? Number(layer.configRevision) : null,
    format: (layer.image && layer.image.format) || '',
    width: layer.coordinateSpace ? layer.coordinateSpace.width : 0,
    height: layer.coordinateSpace ? layer.coordinateSpace.height : 0,
    bounds: layer.bounds || null,
    view: layer.view || null,
    crs: (layer.coordinateSpace && layer.coordinateSpace.crs) || SPACE_CRS,
    spaceId: (layer.coordinateSpace && layer.coordinateSpace.id) || SPACE_ID,
    version: (layer.image && layer.image.version) || '',
    status: layer.status || 'active',
    default: !!layer.default,
    attribution: layer.attribution || '',
    sourceDocument: layer.sourceDocument || null,
    calibration: layer.calibration || { required: false, confirmed: true, note: '' },
    layers: layer.geoJsonLayers || [],
  }))

  const spaces = {}
  for (const plan of layers) {
    if (!spaces[plan.spaceId]) {
      spaces[plan.spaceId] = {
        id: plan.spaceId,
        crs: plan.crs,
        unit: 'px',
        origin: 'top-left',
        width: plan.width,
        height: plan.height,
      }
    }
  }

  return {
    format: 'nikolina-map-plans',
    version: 2,
    spaces,
    defaultPlanId:
      (contract && contract.defaultLayerId) ||
      (layers.find((plan) => plan.default) || {}).id ||
      (layers[0] && layers[0].id) ||
      '',
    plans: layers,
    fallback: false,
    source: 'contract',
  }
}

/** Загрузить каталог подложек: слои контракта → `data/plans.js` → пустой каталог. */
export async function loadPlansCatalog(contract, opts) {
  // Динамическая конфигурация слоёв из контракта важнее статического файла:
  // добавленный в админке слой и заменённая подложка видны сразу, без публикации модуля.
  if (contract && Array.isArray(contract.layers)) {
    if (contract.layers.length > 0) return catalogFromContract(contract, opts)
    // Явно пустой каталог (`layers: []`): статический `data/plans.js` НЕ подставляем,
    // иначе вернулись бы снятые с публикации слои. Показываем пустое состояние.
    return {
      format: 'nikolina-map-plans',
      version: 2,
      spaces: {},
      defaultPlanId: '',
      plans: [],
      fallback: false,
      source: 'contract',
      empty: true,
    }
  }
  try {
    // Каталог — обычный конфигурационный файл с данными (ES-модуль, чтобы он
    // отдавался и статикой Chatium, и GitHub Pages). Метка времени в адресе
    // гарантирует, что редактор увидит свежий каталог сразу после публикации.
    const module = await import(PLANS_URL + '?t=' + Date.now())
    const raw = (module && (module.plansCatalog || module.default)) || null
    if (!raw || !Array.isArray(raw.plans) || raw.plans.length === 0) {
      throw new Error('в каталоге нет подложек')
    }
    return Object.assign({ fallback: false }, raw)
  } catch (error) {
    if (window.console) console.warn('Каталог подложек не загрузился, беру слои из контракта:', error)
    return catalogFromContract(contract, opts)
  }
}
