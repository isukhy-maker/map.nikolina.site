/**
 * Точка входа автономного модуля карты.
 *
 * Собирает состояние (слой, период, семья, поиск, выбранная точка), связывает
 * карту, панели, карточки и редактор привязок. Данные приходят из `data.js`
 * (postMessage / fetch / snapshot).
 *
 * Запись выполняет родительская страница Chatium: модуль отправляет сообщения
 * `placement-save` / `placement-delete` / `import-points`, а получает
 * `placement-saved` и `refresh` (новый контракт).
 *
 * Этап 5В.2.2: защита несохранённых изменений, безопасное удаление с ревизией
 * и контекстом слоя, обработка конфликтов без автоматической повторной записи.
 */

import { resolveData, postToParent, isEmbedded, originAllowed, validateContract } from './data.js'
import { MESSAGE_NAMESPACE } from './config.js'
import { createMap, setBasemap, fitPlan } from './map.js'
import { createLayers } from './layers.js'
import { createPlacements, placementLabel, placementTitle } from './placements.js'
import { createEditor } from './editor.js?v=20261228c'
import { checkPlan, findPlan, loadPlansCatalog } from './plans.js?v=20261228c'
import { renderHouseCard, renderPlotCard, renderPointCard, renderUnplacedCard } from './card.js'
import {
  renderBasemaps,
  renderFamilies,
  renderLayers,
  renderLegend,
  renderPeriods,
  renderSearchResults,
  updateLayersHint,
} from './panels.js?v=20261228c'
import { clampToLayer, toPointIn } from './contract.js'
import { findMatchingPlacement } from './placementState.js?v=20261228c'

/** Координатное пространство прежней карты (участки и маркеры живут в нём). */
const BASE_SPACE_ID = 'simple-1123x793'

/** Идентификатор слоя современной схемы. */
const MODERN_LAYER_ID = 'modern-scheme'

/** Сколько ждать ответа родительской страницы на запись. */
const SAVE_TIMEOUT_MS = 20000

const state = {
  layers: { houses: true, land: true, events: true, families: false, historical: false, lost: false },
  planId: '',
  geoJson: {},
  periodId: 'all',
  familyId: '',
  query: '',
  selectedHouseId: null,
  selectedPlotId: null,
  selectedPlacementId: null,
  relatedHouseIds: new Set(),
  relatedPlacementIds: new Set(),
  editor: false,
  canPublish: false,
  pending: null,
  /** Откуда загружен контракт: postMessage / fetch / snapshot (5В.2З). */
  source: '',
}

let contract = null
let layersApi = null
let mapApi = null
let placementsApi = null
let editorApi = null
let catalog = null

/** requestId → { type, at, payload, options } */
const pendingRequests = new Map()
let activeRequestId = null
let pendingAfterSave = null
let lastSentDraft = null

const elements = {
  status: document.getElementById('status'),
  card: document.getElementById('card'),
  search: document.getElementById('search'),
  results: document.getElementById('search-results'),
  layers: document.getElementById('layers'),
  layersHint: document.getElementById('layers-hint'),
  basemaps: document.getElementById('basemaps'),
  periods: document.getElementById('periods'),
  family: document.getElementById('family'),
  familyHint: document.getElementById('family-hint'),
  legend: document.getElementById('legend'),
  sidebar: document.getElementById('sidebar'),
  toggleSidebar: document.getElementById('toggle-sidebar'),
  panelLayers: document.getElementById('panel-layers'),
  panelPeriods: document.getElementById('panel-periods'),
  panelFamily: document.getElementById('panel-family'),
  panelLegend: document.getElementById('panel-legend'),
}

const editorElements = {
  root: document.getElementById('editor'),
  hint: document.getElementById('editor-hint'),
  importBtn: document.getElementById('editor-import'),
  addBtn: document.getElementById('editor-add'),
  refreshBtn: document.getElementById('editor-refresh'),
  status: document.getElementById('editor-status'),
  notice: document.getElementById('editor-notice'),
  modal: document.getElementById('editor-modal'),
  freeCount: document.getElementById('editor-free-count'),
  freeList: document.getElementById('editor-free'),
  unplacedCount: document.getElementById('editor-unplaced-count'),
  unplacedList: document.getElementById('editor-unplaced'),
  form: document.getElementById('editor-form'),
  formTitle: document.getElementById('editor-form-title'),
  original: document.getElementById('editor-original'),
  label: document.getElementById('editor-label'),
  title: document.getElementById('editor-title'),
  description: document.getElementById('editor-description'),
  target: document.getElementById('editor-target'),
  published: document.getElementById('editor-published'),
  saveBtn: document.getElementById('editor-save'),
  moveBtn: document.getElementById('editor-move'),
  unlinkBtn: document.getElementById('editor-unlink'),
  deleteBtn: document.getElementById('editor-delete'),
  cancelBtn: document.getElementById('editor-cancel'),
}

/* ------------------------------------------------------------------ */
/* Производные наборы                                                  */
/* ------------------------------------------------------------------ */

function currentPlan() {
  return findPlan(catalog, state.planId) || (catalog && catalog.plans ? catalog.plans[0] : null)
}

function isBasePlan() {
  const plan = currentPlan()
  return !!plan && (plan.spaceId || (plan.coordinateSpace && plan.coordinateSpace.id)) === BASE_SPACE_ID
}

function placementsOfPlan() {
  if (!contract) return []
  return (contract.placements || []).filter((placement) => placement.layerId === state.planId)
}

function placementsById() {
  const map = new Map()
  for (const placement of contract.placements || []) map.set(placement.id, placement)
  return map
}

function findPlacementForTarget(type, id) {
  if (!contract) return null
  return (
    (contract.placements || []).find(
      (placement) => placement.layerId === state.planId && placement.targetType === type && placement.targetId === id,
    ) || null
  )
}

function derive() {
  const period = (contract.periods || []).find((item) => item.id === state.periodId) || { kind: 'all', year: null }
  const periodYear = period.kind === 'today' ? new Date().getFullYear() : period.year
  const query = state.query.trim().toLowerCase()

  const visibleHouseIds = new Set()
  const familyHouseIds = new Set()
  const familyLinkedHouseIds = new Set()
  const eventHouseIds = new Set()
  const familyPlotIds = new Set()

  for (const house of contract.houses) {
    const links = house.familyLinks || []

    if (links.length) familyLinkedHouseIds.add(house.id)
    if (links.some((link) => link.familyId === state.familyId)) familyHouseIds.add(house.id)
    if ((house.events || []).length) eventHouseIds.add(house.id)

    if (!state.layers.houses) continue

    if (query) {
      const number = String(house.number || '').toLowerCase()
      const title = String(house.title || '').toLowerCase()
      if (number.indexOf(query) === -1 && title.indexOf(query) === -1) continue
    }

    if (periodYear != null && house.builtYearNum != null && house.builtYearNum > periodYear) continue

    visibleHouseIds.add(house.id)
  }

  if (state.familyId) {
    for (const house of contract.houses) {
      if (familyHouseIds.has(house.id) && house.plotId) familyPlotIds.add(house.plotId)
    }
  }

  // какие точки можно показывать этому зрителю
  const visiblePlacementIds = new Set()
  for (const placement of placementsOfPlan()) {
    if (state.editor) {
      visiblePlacementIds.add(placement.id)
      continue
    }
    if (placement.publicationStatus === 'published' && placement.target) visiblePlacementIds.add(placement.id)
  }

  return {
    visibleHouseIds,
    familyHouseIds,
    familyLinkedHouseIds,
    highlightHouseIds: state.familyId ? familyHouseIds : familyLinkedHouseIds,
    eventHouseIds,
    familyPlotIds,
    dimNonFamily: state.layers.families || !!state.familyId,
    visiblePlacementIds,
    relatedPlacementIds: state.relatedPlacementIds,
    selectedPlacementId: state.selectedPlacementId,
    placementsById: placementsById(),
    dimNonLinked: false,
  }
}

/* ------------------------------------------------------------------ */
/* Отрисовка                                                           */
/* ------------------------------------------------------------------ */

function render() {
  if (!contract) return
  const derived = derive()
  if (layersApi) layersApi.apply(Object.assign({}, state, derived))
  if (placementsApi) placementsApi.apply(derived)
  renderCard()
}

function closePointCard() {
  withUnsavedGuard(() => {
    state.selectedPlacementId = null
    if (editorApi) editorApi.clear()
    render()
  })
}

function renderCard() {
  if (!contract) return

  if (state.selectedPlacementId) {
    const placement = (contract.placements || []).find((item) => item.id === state.selectedPlacementId)
    if (placement) {
      const plan = currentPlan()
      renderPointCard(elements.card, placement, {
        layerTitle: (plan && plan.title) || 'Точка на схеме',
        editor: state.editor,
        onClose() {
          closePointCard()
        },
        onEdit(nextPlacement) {
          if (!editorApi) return
          if (editorApi.isEditingPlacement(nextPlacement.id)) {
            editorApi.select(nextPlacement)
            return
          }
          withUnsavedGuard(() => editorApi.select(nextPlacement))
        },
      })
      elements.card.hidden = false
      return
    }
  }

  if (state.selectedHouseId) {
    const house = contract.houses.find((item) => item.id === state.selectedHouseId)
    if (house) {
      const unplaced = state.planId === MODERN_LAYER_ID && !findPlacementForTarget('house', house.id)
      if (unplaced) {
        renderUnplacedCard(elements.card, house, {
          onClose() {
            state.selectedHouseId = null
            render()
          },
          onShowOnBase(nextHouse) {
            showOnBase(nextHouse)
          },
        })
      } else {
        renderHouseCard(elements.card, house, cardContext)
      }
      elements.card.hidden = false
      return
    }
  }

  if (state.selectedPlotId) {
    const plot = contract.plots.find((item) => item.id === state.selectedPlotId)
    if (plot) {
      renderPlotCard(elements.card, plot, cardContext)
      elements.card.hidden = false
      return
    }
  }

  elements.card.hidden = true
  elements.card.innerHTML = ''
}

const cardContext = {
  get contract() {
    return contract
  },
  onClose() {
    state.selectedHouseId = null
    state.selectedPlotId = null
    render()
  },
  onFocusPlot(plotId) {
    const plot = contract.plots.find((item) => item.id === plotId)
    if (plot) layersApi.focusPlot(plot)
  },
  onSelectHouse(houseId) {
    selectHouse(houseId)
  },
  onSelectPlot(plotId) {
    selectPlot(contract.plots.find((item) => item.id === plotId))
  },
}

/* ------------------------------------------------------------------ */
/* Выбор объектов                                                      */
/* ------------------------------------------------------------------ */

function withUnsavedGuard(proceed) {
  if (editorApi && state.editor && editorApi.hasUnsavedChanges()) {
    editorApi.confirmUnsaved(proceed)
    return
  }
  proceed()
}

function doSelectPlacement(placement, focus) {
  if (!placement) return
  state.selectedPlacementId = placement.id
  state.selectedHouseId = null
  state.selectedPlotId = null

  if (focus !== false && placementsApi) placementsApi.focus(placement)
  if (state.editor && editorApi) editorApi.select(placement)

  render()
  postToParent({ type: 'point-selected', pointId: placement.id, layerId: placement.layerId })
}

function selectPlacement(placement, focus) {
  if (!placement) return
  if (editorApi && state.editor && editorApi.isEditingPlacement(placement.id)) {
    doSelectPlacement(placement, focus)
    return
  }
  withUnsavedGuard(() => doSelectPlacement(placement, focus))
}

function selectPlacementInternal(placement, focus) {
  doSelectPlacement(placement, focus)
}

function doSelectHouse(houseId, focus) {
  const house = contract.houses.find((item) => item.id === houseId)
  if (!house) return

  if (state.planId === MODERN_LAYER_ID) {
    const placement = findPlacementForTarget('house', houseId)
    if (placement) {
      doSelectPlacement(placement, focus)
      return
    }
  }

  state.selectedHouseId = houseId
  state.selectedPlacementId = null
  state.selectedPlotId = null

  if (focus !== false && layersApi && isBasePlan()) layersApi.focusHouse(house)

  render()
  postToParent({ type: 'house-selected', houseId })
}

function selectHouse(houseId, focus) {
  if (state.planId === MODERN_LAYER_ID) {
    const placement = findPlacementForTarget('house', houseId)
    if (placement && editorApi && state.editor && editorApi.isEditingPlacement(placement.id)) {
      doSelectHouse(houseId, focus)
      return
    }
  }
  withUnsavedGuard(() => doSelectHouse(houseId, focus))
}

function selectHouseInternal(houseId, focus) {
  doSelectHouse(houseId, focus)
}

function doSelectPlot(plot) {
  if (!plot) return

  if (state.planId === MODERN_LAYER_ID) {
    const placement = findPlacementForTarget('plot', plot.id)
    if (placement) {
      doSelectPlacement(placement)
      return
    }
  }

  state.selectedPlotId = plot.id
  state.selectedHouseId = null
  state.selectedPlacementId = null
  render()
}

function selectPlot(plot) {
  if (plot && state.planId === MODERN_LAYER_ID) {
    const placement = findPlacementForTarget('plot', plot.id)
    if (placement && editorApi && state.editor && editorApi.isEditingPlacement(placement.id)) {
      doSelectPlot(plot)
      return
    }
  }
  withUnsavedGuard(() => doSelectPlot(plot))
}

function selectPlotInternal(plot) {
  doSelectPlot(plot)
}

/** Переключиться на прежнюю карту и показать объект. */
async function showOnBase(house) {
  withUnsavedGuard(() => {
    applyPlan('base').then(() => {
      if (house) selectHouseInternal(house.id)
      renderPanels()
    })
  })
}

/* ------------------------------------------------------------------ */
/* Слои и подложки                                                     */
/* ------------------------------------------------------------------ */

function geoChecks() {
  const plan = currentPlan()
  const layers = (plan && plan.layers) || []
  return layers.map((layer) => ({
    label: layer.title || layer.id,
    checked: !!state.geoJson[layer.id],
    onChange: (checked) => {
      state.geoJson[layer.id] = checked
      render()
    },
  }))
}

function requestPlan(planId) {
  withUnsavedGuard(() => {
    applyPlan(planId).then(() => renderPanels())
  })
}

async function applyPlan(planId, options) {
  const settings = options || {}
  let plan = findPlan(catalog, planId) || findPlan(catalog, catalog && catalog.defaultPlanId)
  if (!plan) return

  // посетителю показываем только готовые слои; редактору — и проверочные
  if (!state.editor && plan.status !== 'active') {
    plan = findPlan(catalog, catalog.defaultPlanId) || plan
  }

  const check = checkPlan(plan)
  if (!check.ok && plan.status !== 'test') {
    const fallback = findPlan(catalog, catalog.defaultPlanId)
    if (fallback && fallback.id !== plan.id && checkPlan(fallback).ok) {
      plan = fallback
    } else {
      elements.status.hidden = false
      elements.status.className = 'ng-status is-error'
      elements.status.textContent = 'Подложка «' + plan.title + '» недоступна: ' + check.problems.join('; ')
      return
    }
  }

  state.planId = plan.id

  // точка относилась к прежнему слою — форму закрываем (после guard)
  if (
    editorApi &&
    editorApi.current &&
    editorApi.current.layerId &&
    editorApi.current.layerId !== plan.id &&
    !editorApi.hasUnsavedChanges()
  ) {
    editorApi.clear()
  }

  setBasemap(mapApi, plan)
  if (!settings.keepView) fitPlan(mapApi, plan)

  state.geoJson = {}
  for (const layer of plan.layers || []) state.geoJson[layer.id] = layer.default === true
  if (layersApi) await layersApi.loadGeoJsonLayers(plan.layers || [])

  const baseVisible = (plan.spaceId || (plan.coordinateSpace && plan.coordinateSpace.id)) === BASE_SPACE_ID
  if (layersApi) layersApi.setBaseVisible(baseVisible)
  setBasePanels(baseVisible)

  if (placementsApi) {
    placementsApi.render(placementsOfPlan(), plan, { editor: state.editor })
    placementsApi.setVisible(true)
  }

  if (editorApi) {
    editorApi.setContext({
      layer: plan,
      houses: contract.houses,
      plots: contract.plots,
      canPublish: state.canPublish,
    })
  }

  renderPanels()
  render()
  renderEditorLists()
  postToParent({ type: 'layer-changed', layerId: plan.id })
}

/**
 * Панели фильтров описывают геометрию прежней карты (участки, дома, периоды,
 * семьи). На современной схеме их нет — там работают точки размещений, поэтому
 * лишние блоки скрываются, чтобы не предлагать неработающие фильтры.
 */
function setBasePanels(baseVisible) {
  for (const panel of [elements.panelLayers, elements.panelPeriods, elements.panelFamily]) {
    if (panel) panel.hidden = !baseVisible
  }
}

function renderPanels() {
  renderLayers(
    elements.layers,
    state.layers,
    () => {
      updateLayersHint(elements.layersHint, state.layers)
      render()
    },
    geoChecks(),
  )
  updateLayersHint(elements.layersHint, state.layers)

  renderBasemaps(
    elements.basemaps,
    (catalog && catalog.plans) || [],
    state.planId,
    (planId) => {
      requestPlan(planId)
    },
    { editor: state.editor },
  )

  renderPeriods(elements.periods, contract.periods || [], state.periodId, (periodId) => {
    state.periodId = periodId
    renderPanels()
    render()
  })

  renderFamilies(elements.family, contract.families || [], state.familyId, (familyId) => {
    state.familyId = familyId
    elements.familyHint.hidden = !familyId
    if (familyId) {
      elements.familyHint.textContent = 'Подсвечены дачи, связанные с выбранной семьёй.'
    }
    render()
  })

  renderLegend(elements.legend, { base: isBasePlan() })
}

/* ------------------------------------------------------------------ */
/* Редактор привязок                                                   */
/* ------------------------------------------------------------------ */

function payloadFromPlacement(placement) {
  const plan = currentPlan()
  return {
    id: placement.id,
    layerId: placement.layerId,
    coordinateSpaceId: placement.coordinateSpaceId,
    // 5В.2Д: контекст версии слоя — сервер отклонит сохранение, если версия изменилась
    activeVersionId: (plan && plan.activeVersionId) || '',
    layerRevision: plan && plan.configRevision != null ? Number(plan.configRevision) : null,
    x: placement.point[0],
    y: placement.point[1],
    sourcePointId: placement.sourcePointId || '',
    originalLabel: placement.originalLabel || '',
    label: placement.label || '',
    title: placement.title || '',
    description: placement.description || '',
    targetType: placement.targetType || '',
    targetId: placement.targetId || '',
    publicationStatus: placement.publicationStatus || 'draft',
    revision: Number(placement.revision) || 0,
  }
}

function handleRequestTimeout(requestId, pending) {
  pendingAfterSave = null
  const type = pending && pending.type
  if (type === 'placement-save') {
    const savePayload = pending.payload && pending.payload.payload ? pending.payload.payload : {}
    const isNew = !savePayload.id
    if (editorApi) {
      editorApi.setBusy(false)
      editorApi.handleResultUnknown(isNew)
    }
    // не повторяем автоматически: просим родителя перечитать контракт
    postToParent({ type: 'refresh-request' })
    return
  }
  if (type === 'placement-delete') {
    if (editorApi) {
      editorApi.setBusy(false)
      editorApi.setStatus(
        'Не удалось получить подтверждение удаления. Обновите данные карты и проверьте, удалена ли точка.',
        'error',
      )
    }
    postToParent({ type: 'refresh-request' })
    return
  }
  if (type === 'import-points') {
    if (editorApi) {
      editorApi.setBusy(false)
      editorApi.setStatus('Не удалось получить подтверждение импорта. Обновите данные карты.', 'error')
    }
    postToParent({ type: 'refresh-request' })
    return
  }
  if (editorApi) {
    editorApi.setBusy(false)
    editorApi.setStatus('Родительская страница не ответила. Проверьте, что вы вошли как редактор.', 'error')
  }
}

function request(type, payload, options) {
  if (activeRequestId) {
    if (editorApi) editorApi.setStatus('Дождитесь завершения предыдущей операции.', 'info')
    return null
  }
  const requestId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
  pendingRequests.set(requestId, { type, at: Date.now(), payload: payload || {}, options: options || {} })
  activeRequestId = requestId
  postToParent(Object.assign({ type, requestId }, payload))
  if (typeof window !== 'undefined' && window.setTimeout) {
    window.setTimeout(() => {
      const pending = pendingRequests.get(requestId)
      if (!pending) return
      pendingRequests.delete(requestId)
      if (activeRequestId === requestId) activeRequestId = null
      handleRequestTimeout(requestId, pending)
    }, SAVE_TIMEOUT_MS)
  }
  return requestId
}

function savePlacement(payload, options) {
  if (!state.editor) return false
  if (activeRequestId) {
    if (editorApi) editorApi.setStatus('Дождитесь завершения предыдущей операции.', 'info')
    return false
  }
  const opts = options || {}
  pendingAfterSave = typeof opts.afterSave === 'function' ? opts.afterSave : null
  lastSentDraft = editorApi && editorApi.getDraftSnapshot ? editorApi.getDraftSnapshot() : null
  if (editorApi) {
    editorApi.setBusy(true)
    editorApi.setStatus('Сохраняем точку…', 'info')
  }
  const requestId = request('placement-save', { payload }, { sentDraft: lastSentDraft })
  if (!requestId) {
    pendingAfterSave = null
    if (editorApi) editorApi.setBusy(false)
    return false
  }
  return true
}

function deletePlacement(target) {
  if (!state.editor) return false
  if (activeRequestId) {
    if (editorApi) editorApi.setStatus('Дождитесь завершения предыдущей операции.', 'info')
    return false
  }
  const id = typeof target === 'string' ? target : target && target.id
  if (!id) return false
  const placement = (contract.placements || []).find((item) => item.id === id)
  const plan = currentPlan()
  const layerPlan =
    (catalog && catalog.plans ? catalog.plans.find((item) => item.id === (placement ? placement.layerId : state.planId)) : null) ||
    plan
  const payload = {
    id,
    revision:
      target && target.revision != null
        ? Number(target.revision)
        : placement
          ? Number(placement.revision) || 0
          : 0,
    layerId: placement ? placement.layerId : (layerPlan && layerPlan.id) || state.planId || '',
    activeVersionId: (layerPlan && layerPlan.activeVersionId) || '',
    coordinateSpaceId:
      (placement && placement.coordinateSpaceId) ||
      (layerPlan && (layerPlan.spaceId || (layerPlan.coordinateSpace && layerPlan.coordinateSpace.id))) ||
      '',
    layerRevision: layerPlan && layerPlan.configRevision != null ? Number(layerPlan.configRevision) : null,
  }
  if (editorApi) {
    editorApi.setBusy(true)
    editorApi.setStatus('Удаляем точку…', 'info')
  }
  const requestId = request('placement-delete', payload)
  if (!requestId) {
    if (editorApi) editorApi.setBusy(false)
    return false
  }
  return true
}

function importPoints() {
  if (!state.editor) return
  if (activeRequestId) {
    if (editorApi) editorApi.setStatus('Дождитесь завершения предыдущей операции.', 'info')
    return
  }
  if (editorApi) {
    editorApi.setBusy(true)
    editorApi.setStatus('Импортируем исходные точки схемы…', 'info')
  }
  request('import-points', { layerId: MODERN_LAYER_ID })
}

function computeUnplaced() {
  const linkedHouses = new Set()
  const linkedPlots = new Set()
  for (const placement of contract.placements || []) {
    if (placement.layerId !== MODERN_LAYER_ID) continue
    if (placement.targetType === 'house' && placement.targetId) linkedHouses.add(placement.targetId)
    if (placement.targetType === 'plot' && placement.targetId) linkedPlots.add(placement.targetId)
  }

  const plotById = new Map(contract.plots.map((plot) => [plot.id, plot]))
  const items = []
  for (const house of contract.houses) {
    if (linkedHouses.has(house.id)) continue
    const number = String(house.number || '').trim()
    const title = String(house.title || '').trim()
    const plot = house.plotId ? plotById.get(house.plotId) : null
    const plotNumber = plot ? String(plot.number || '').trim() : ''
    const markerLabel = String(house.markerLabel || '').trim()
    let head = 'Дача без номера'
    if (number) head = 'Дача №' + number
    else if (plotNumber) head = 'Дача на участке №' + plotNumber
    else if (markerLabel) head = 'Дача (метка «' + markerLabel + '»)'
    items.push({
      type: 'house',
      id: house.id,
      title: head + (title ? ' — ' + title : ''),
      hint: house.point ? 'есть метка на прежней карте' : 'метки нет и на прежней карте',
    })
  }
  for (const plot of contract.plots) {
    if (linkedPlots.has(plot.id)) continue
    const number = String(plot.number || '').trim()
    const title = String(plot.title || '').trim()
    items.push({
      type: 'plot',
      id: plot.id,
      title: (number ? 'Участок №' + number : 'Участок') + (title ? ' — ' + title : ''),
      hint: 'участок каталога',
    })
  }
  return items
}

function renderEditorLists() {
  if (!state.editor || !editorApi) return
  const free = placementsOfPlan().filter((placement) => !placement.target)
  editorApi.renderLists(computeUnplaced(), free)
}

function setEditor(enabled, canPublish, options) {
  const opts = options || {}
  const next = !!enabled
  if (!next && state.editor && editorApi && editorApi.hasUnsavedChanges() && !opts.skipGuard) {
    editorApi.confirmUnsaved(() => setEditor(false, canPublish, { skipGuard: true }))
    return
  }

  state.editor = next
  state.canPublish = !!canPublish
  document.documentElement.classList.toggle('is-editor', state.editor)

  if (editorApi) {
    editorApi.setEnabled(state.editor)
    editorApi.setContext({
      layer: currentPlan(),
      houses: contract ? contract.houses : [],
      plots: contract ? contract.plots : [],
      canPublish: state.canPublish,
    })
  }

  if (placementsApi && contract) {
    placementsApi.render(placementsOfPlan(), currentPlan(), { editor: state.editor })
  }

  renderPanels()
  renderEditorLists()
  render()
}

function doPickPlacement(id) {
  const placement = (contract.placements || []).find((item) => item.id === id)
  if (!placement) return
  if (placement.layerId !== state.planId) {
    applyPlan(placement.layerId).then(() => selectPlacementInternal(placement))
    return
  }
  selectPlacementInternal(placement)
}

function doPickUnplaced(key) {
  const parts = String(key || '').split(':')
  if (parts.length !== 2) return
  if (parts[0] === 'house') selectHouseInternal(parts[1])
  if (parts[0] === 'plot') selectPlotInternal(contract.plots.find((plot) => plot.id === parts[1]))
}

function setupEditor() {
  editorApi = createEditor(editorElements, {
    onImport() {
      importPoints()
    },
    onRefresh() {
      postToParent({ type: 'refresh-request' })
    },
    onAddPoint() {
      state.pending = { mode: 'add' }
    },
    onMoveStart(placement) {
      state.pending = { mode: 'move', placement }
    },
    onRepositionNew() {
      state.pending = { mode: 'reposition-new' }
    },
    onCancel() {
      state.pending = null
    },
    onSave(payload, options) {
      savePlacement(payload, options)
    },
    onDelete(target) {
      deletePlacement(target)
    },
    onDirtyChange(dirty) {
      postToParent({ type: 'editor-dirty', dirty: !!dirty })
    },
    onPickPlacement(id) {
      if (editorApi && editorApi.isEditingPlacement(id)) {
        doPickPlacement(id)
        return
      }
      withUnsavedGuard(() => doPickPlacement(id))
    },
    onPickUnplaced(key) {
      withUnsavedGuard(() => doPickUnplaced(key))
    },
  })
}

/* ------------------------------------------------------------------ */
/* Поиск                                                               */
/* ------------------------------------------------------------------ */

function searchMatches(query) {
  const matches = []

  for (const placement of placementsOfPlan()) {
    const label = String(placement.label || '').toLowerCase()
    const original = String(placement.originalLabel || '').toLowerCase()
    const title = String(placement.title || '').toLowerCase()
    const target = placement.target || {}
    const targetTitle = String(target.title || '').toLowerCase()
    const targetNumber = String(target.number || '').toLowerCase()
    if (
      label.indexOf(query) !== -1 ||
      original.indexOf(query) !== -1 ||
      title.indexOf(query) !== -1 ||
      targetTitle.indexOf(query) !== -1 ||
      targetNumber.indexOf(query) !== -1
    ) {
      matches.push({ kind: 'placement', placement })
    }
  }

  for (const house of contract.houses) {
    const number = String(house.number || '').toLowerCase()
    const title = String(house.title || '').toLowerCase()
    if (number.indexOf(query) !== -1 || title.indexOf(query) !== -1) {
      if (!matches.some((item) => item.kind === 'placement' && item.placement.targetId === house.id)) {
        matches.push({ kind: 'house', house })
      }
    }
  }

  return matches.slice(0, 10)
}

function setupSearch() {
  elements.search.addEventListener('input', () => {
    state.query = elements.search.value
    const query = state.query.trim().toLowerCase()

    if (!query) {
      elements.results.hidden = true
      elements.results.innerHTML = ''
      render()
      return
    }

    const matches = searchMatches(query)
    const items = matches.map((match) => {
      if (match.kind === 'placement') {
        const placement = match.placement
        return {
          id: placement.id,
          number: placementLabel(placement),
          title: placementTitle(placement),
          onMap: true,
          onPick: () => {
            elements.search.value = ''
            state.query = ''
            elements.results.hidden = true
            elements.results.innerHTML = ''
            selectPlacement(placement)
          },
        }
      }
      const house = match.house
      return {
        id: house.id,
        number: house.number ? '№' + house.number : 'Дача',
        title: house.title || '',
        onMap: !!house.point,
        onPick: () => {
          elements.search.value = ''
          state.query = ''
          elements.results.hidden = true
          elements.results.innerHTML = ''
          selectHouse(house.id)
        },
      }
    })

    renderSearchResults(elements.results, items)
    render()
  })

  elements.search.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    const first = elements.results.querySelector('.ng-result')
    if (first) {
      event.preventDefault()
      first.click()
    }
  })
}

/* ------------------------------------------------------------------ */
/* Запуск                                                              */
/* ------------------------------------------------------------------ */

function readUrlOptions() {
  const params = new URLSearchParams(window.location.search)
  return {
    houseId: params.get('house') || '',
    related: params.get('related') === '1',
    planId: params.get('plan') || params.get('layer') || '',
    pointId: params.get('point') || '',
    editor: params.get('editor') === '1',
    apiUrl: params.get('api') || '',
    // `?source=snapshot` — принудительно читать локальный data.json (автономный режим)
    source: params.get('source') || '',
  }
}

function setupSidebarToggle() {
  if (!elements.toggleSidebar) return
  elements.toggleSidebar.addEventListener('click', () => {
    const hidden = elements.sidebar.classList.toggle('is-hidden')
    elements.toggleSidebar.setAttribute('aria-expanded', hidden ? 'false' : 'true')
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 60)
  })
}

function setupMapClick() {
  mapApi.map.on('click', (event) => {
    if (!state.editor) return
    const plan = currentPlan()
    if (!plan) return
    const point = clampToLayer(toPointIn(event.latlng, plan), plan)

    if (state.pending && state.pending.mode === 'move' && state.pending.placement) {
      const placement = state.pending.placement
      state.pending = null
      const payload =
        editorApi && editorApi.payloadForMove
          ? editorApi.payloadForMove(placement, point)
          : Object.assign(payloadFromPlacement(placement), { x: point[0], y: point[1] })
      if (payload) {
        const sent = savePlacement(payload)
        if (!sent) postToParent({ type: 'refresh-request' })
      }
      return
    }

    if (state.pending && state.pending.mode === 'add') {
      state.pending = null
      if (editorApi) editorApi.startAdd(point)
      return
    }

    if (state.pending && state.pending.mode === 'reposition-new') {
      state.pending = null
      if (editorApi) editorApi.setPendingPoint(point)
    }
  })
}

function handlePlacementSaved(data, pending) {
  const type = pending.type
  const requestPayload = pending.payload || {}
  const sentDraft = pending.options && pending.options.sentDraft ? pending.options.sentDraft : null

  if (data.ok) {
    if (type === 'placement-save') {
      const sent = requestPayload.payload || {}
      const savedId = data.placementId ? String(data.placementId) : String(sent.id || '')
      const fresh =
        data.placement || (contract.placements || []).find((item) => item.id === savedId) || null
      const responseRevision = data.revision != null ? Number(data.revision) : null
      const useFresh = fresh && (responseRevision === null || Number(fresh.revision) >= responseRevision)
      const saved = useFresh
        ? fresh
        : {
            id: savedId,
            layerId: sent.layerId,
            coordinateSpaceId: sent.coordinateSpaceId,
            revision: responseRevision !== null ? responseRevision : Number(sent.revision) + 1,
            point:
              data.displayPoint && Array.isArray(data.displayPoint)
                ? data.displayPoint
                : [data.x != null ? Number(data.x) : sent.x, data.y != null ? Number(data.y) : sent.y],
            sourcePointId: sent.sourcePointId || '',
            originalLabel: sent.originalLabel || '',
            label: sent.label || '',
            title: sent.title || '',
            description: sent.description || '',
            targetType: sent.targetType || '',
            targetId: sent.targetId || '',
            publicationStatus: sent.publicationStatus || 'draft',
          }
      if (editorApi) {
        editorApi.setBusy(false)
        editorApi.markSaved(saved, sentDraft)
        editorApi.setStatus(data.message || 'Точка сохранена.', 'ok')
      }
      if (saved && saved.layerId === state.planId) {
        selectPlacementInternal(saved, false)
      }
      const proceed = pendingAfterSave
      pendingAfterSave = null
      if (typeof proceed === 'function') proceed()
      return
    }

    if (type === 'placement-delete') {
      if (editorApi) {
        editorApi.setBusy(false)
        editorApi.clear()
        editorApi.setStatus(data.message || 'Точка удалена.', 'ok')
      }
      state.selectedPlacementId = null
      render()
      pendingAfterSave = null
      return
    }

    if (type === 'import-points') {
      if (editorApi) {
        editorApi.setBusy(false)
        editorApi.setStatus(data.message || 'Импорт завершён.', 'ok')
      }
      pendingAfterSave = null
      return
    }
  }

  // ok === false
  pendingAfterSave = null
  if (editorApi) editorApi.setBusy(false)
  const code = data.code || ''
  const message = data.message || data.error || 'Не удалось выполнить операцию.'
  const details = data.details || ''

  if (type === 'placement-save') {
    const sent = requestPayload.payload || {}
    if (code === 'placement_conflict' || data.conflict) {
      const fresh =
        data.placement ||
        (sent.id ? (contract.placements || []).find((item) => item.id === sent.id) || null : null)
      if (editorApi) {
        if (fresh) editorApi.beginConflictResolution(fresh)
        else editorApi.handleDeleted()
      }
      return
    }
    if (code === 'placement_not_found') {
      if (editorApi) editorApi.handleDeleted()
      return
    }
    if (code === 'version_changed' || code === 'space_changed' || code === 'config_changed' || code === 'context_required') {
      if (editorApi) editorApi.handleContextStale(code)
      return
    }
    if (code === 'result_unknown') {
      if (editorApi) editorApi.handleResultUnknown(!sent.id)
      return
    }
    if (code === 'revision_required') {
      if (editorApi) {
        editorApi.setStatus(message || 'Не удалось сохранить точку. Обновите данные карты.', 'error', details)
      }
      postToParent({ type: 'refresh-request' })
      return
    }
    if (editorApi) editorApi.setStatus(message, 'error', details)
    return
  }

  if (type === 'placement-delete') {
    if (code === 'placement_not_found') {
      if (editorApi) {
        editorApi.clear()
        editorApi.setStatus(data.message || 'Точка уже удалена.', 'ok')
      }
      state.selectedPlacementId = null
      render()
      return
    }
    if (code === 'placement_conflict' || data.conflict) {
      if (editorApi) editorApi.setStatus(message, 'error', details)
      return
    }
    if (code === 'version_changed' || code === 'space_changed' || code === 'config_changed' || code === 'context_required') {
      if (editorApi) editorApi.setStatus(message, 'error', details)
      return
    }
    if (editorApi) editorApi.setStatus(message, 'error', details)
    return
  }

  if (editorApi) editorApi.setStatus(message, 'error', details)
}

function setupParentMessages() {
  window.addEventListener('message', (event) => {
    if (window.parent && window.parent !== window && event.source && event.source !== window.parent) return
    if (!originAllowed(event.origin)) return
    const data = event.data
    if (!data || data.namespace !== MESSAGE_NAMESPACE) return

    if (data.type === 'refresh' && data.contract) {
      applyContract(data.contract)
      return
    }

    if (data.type === 'editor-state') {
      setEditor(!!data.editor, !!data.canPublish)
      return
    }

    if (data.type === 'placement-saved') {
      if (!data.requestId) return
      const pending = pendingRequests.get(data.requestId)
      if (!pending) return
      pendingRequests.delete(data.requestId)
      if (activeRequestId === data.requestId) activeRequestId = null
      handlePlacementSaved(data, pending)
    }
  })
}

function applyContract(nextContract) {
  return applyContractAsync(nextContract)
}

/**
 * Применить новый контракт (postMessage `refresh`/`data`):
 *   - перечитать каталог слоёв (новый слой, снятие с публикации, новая версия);
 *   - пересоздать слой геометрии (участки/дома могли измениться);
 *   - сохранить выбранный слой, камеру, выбранную дачу/точку и открытые панели;
 *   - если слой снят с публикации — переключиться на разрешённый с понятным сообщением;
 *   - явно пустой каталог (`layers: []`) — пустое состояние без подмены статическим каталогом.
 */
async function applyContractAsync(nextContract) {
  const previousEditingId = editorApi ? editorApi.getEditingId() : ''
  const previousWasNew = !!(editorApi && editorApi.hasOpenForm() && !previousEditingId)
  const previousDirty = !!(editorApi && editorApi.hasUnsavedChanges())
  const previousResultUnknown = !!(editorApi && editorApi.isResultUnknown && editorApi.isResultUnknown())
  const previousResultUnknownNew = !!(editorApi && editorApi.isResultUnknownNew && editorApi.isResultUnknownNew())

  try {
    contract = validateContract(nextContract)
  } catch (error) {
    if (window.console) console.warn('Новый контракт не принят:', error)
    return
  }

  const previousPlanId = state.planId
  const previousHouseId = state.selectedHouseId
  const previousPlacementId = state.selectedPlacementId
  const previousPlotId = state.selectedPlotId
  const previousView = mapApi && mapApi.map ? { center: mapApi.map.getCenter(), zoom: mapApi.map.getZoom() } : null

  if (state.selectedPlacementId && !(contract.placements || []).some((item) => item.id === state.selectedPlacementId)) {
    state.selectedPlacementId = null
  }

  // результат сохранения/удаления после потери ответа
  if (editorApi && previousResultUnknown) {
    if (previousResultUnknownNew) {
      const fresh = findMatchingPlacement(contract.placements || [], lastSentDraft, { coordTolerance: 1 })
      if (fresh) {
        editorApi.resolveResultUnknown(fresh, lastSentDraft)
        if (fresh.layerId === state.planId) selectPlacementInternal(fresh, false)
      } else {
        editorApi.clearResultUnknown()
        editorApi.setStatus('Сохранённая точка не найдена. Проверьте данные и повторите сохранение.', 'error')
      }
    } else {
      const fresh = previousEditingId
        ? (contract.placements || []).find((item) => item.id === previousEditingId) || null
        : null
      if (fresh) {
        editorApi.resolveResultUnknown(fresh, lastSentDraft)
      } else if (previousDirty) {
        editorApi.handleDeleted()
      } else {
        editorApi.clear()
      }
    }
  } else if (editorApi && previousEditingId) {
    const fresh = (contract.placements || []).find((item) => item.id === previousEditingId) || null
    if (fresh) {
      // обновляем серверный снимок; введённые значения формы не затираем
      editorApi.select(fresh)
    } else if (previousDirty) {
      editorApi.handleDeleted()
    } else {
      editorApi.clear()
    }
  }

  // геометрия участков/домов могла измениться — пересоздаём слой
  if (layersApi && typeof layersApi.destroy === 'function') layersApi.destroy()
  layersApi = createLayers(mapApi.map, contract, {
    onPlotClick: selectPlot,
    onHouseClick: (house) => selectHouse(house.id),
  })

  catalog = await loadPlansCatalog(contract, { mode: state.source || 'fetch' })
  const plans = (catalog && catalog.plans) || []

  if (!plans.length) {
    // Явно пустой каталог: очищаем подложку и точки, показываем понятное состояние.
    state.planId = ''
    state.selectedPlacementId = null
    state.selectedHouseId = null
    state.selectedPlotId = null
    if (mapApi) setBasemap(mapApi, null)
    if (placementsApi) {
      placementsApi.render([], null, { editor: state.editor })
      placementsApi.setVisible(false)
    }
    if (layersApi) layersApi.setBaseVisible(false)
    elements.status.hidden = false
    elements.status.className = 'ng-status'
    elements.status.textContent = 'Нет опубликованных слоёв карты.'
    renderPanels()
    render()
    renderEditorLists()
    return
  }

  let nextPlanId = previousPlanId
  let notice = ''
  const previousPlan = plans.find((plan) => plan.id === previousPlanId) || null
  if (!previousPlan) {
    nextPlanId = (catalog && catalog.defaultPlanId) || plans[0].id
    const fallback = plans.find((plan) => plan.id === nextPlanId) || plans[0]
    if (previousPlanId) {
      notice = 'Слой «' + previousPlanId + '» больше не опубликован — открыт слой «' + (fallback.title || fallback.id) + '».'
    }
  } else if (!state.editor && previousPlan.status !== 'active') {
    nextPlanId = (catalog && catalog.defaultPlanId) || plans[0].id
    const fallback = plans.find((plan) => plan.id === nextPlanId) || plans[0]
    notice = 'Слой «' + (previousPlan.title || previousPlan.id) + '» недоступен посетителям — открыт слой «' + (fallback.title || fallback.id) + '».'
  }

  const keepView = !!previousView && nextPlanId === previousPlanId
  await applyPlan(nextPlanId, { keepView })
  if (keepView && mapApi && mapApi.map) {
    mapApi.map.setView(previousView.center, previousView.zoom, { animate: false })
  }

  if (notice) {
    elements.status.hidden = false
    elements.status.className = 'ng-status'
    elements.status.textContent = notice
  } else if (elements.status && elements.status.className === 'ng-status' && elements.status.textContent.indexOf('больше не опубликован') >= 0) {
    elements.status.hidden = true
  }

  // восстановить выбор конкретной точки/дачи/участка
  if (previousPlacementId) {
    const placement = (contract.placements || []).find((item) => item.id === previousPlacementId)
    if (placement && placement.layerId === state.planId) {
      selectPlacementInternal(placement, false)
      return
    }
  }
  if (previousHouseId) {
    selectHouseInternal(previousHouseId, false)
    return
  }
  if (previousPlotId) {
    const plot = (contract.plots || []).find((item) => item.id === previousPlotId)
    if (plot) selectPlotInternal(plot)
  }
}

async function boot() {
  // внутри iframe на странице /map заголовок модуля не нужен — h1 уже есть на странице
  if (isEmbedded()) document.documentElement.classList.add('is-embedded')

  const urlOptions = readUrlOptions()

  try {
    const resolved = await resolveData({ apiUrl: urlOptions.apiUrl, source: urlOptions.source })
    contract = resolved.contract
    state.source = resolved.source || ''

    const options = resolved.options || {}
    const houseId = options.houseId || urlOptions.houseId
    const related = options.related != null ? !!options.related : urlOptions.related
    const pointId = options.pointId || urlOptions.pointId
    const editorEnabled = options.editor != null ? !!options.editor : urlOptions.editor
    const canPublish = !!options.canPublish

    mapApi = createMap(document.getElementById('map'))
    layersApi = createLayers(mapApi.map, contract, {
      onPlotClick: selectPlot,
      onHouseClick: (house) => selectHouse(house.id),
    })
    placementsApi = createPlacements(mapApi.map, {
      onPointClick: (placement) => selectPlacement(placement),
      onPointMoved: (placement, point) => {
        if (!state.editor) return
        const payload =
          editorApi && editorApi.payloadForMove
            ? editorApi.payloadForMove(placement, point)
            : Object.assign(payloadFromPlacement(placement), { x: point[0], y: point[1] })
        if (payload) {
          const sent = savePlacement(payload)
          if (!sent) postToParent({ type: 'refresh-request' })
        }
      },
    })

    setupEditor()
    setupParentMessages()

    window.addEventListener('beforeunload', (event) => {
      if (editorApi && state.editor && editorApi.hasUnsavedChanges()) {
        event.preventDefault()
        event.returnValue = ''
        return ''
      }
    })

    // подложка берётся из каталога `data/plans.js`, а не из кода модуля
    catalog = await loadPlansCatalog(contract, { mode: resolved.source || 'fetch' })

    setEditor(editorEnabled, canPublish, { skipGuard: true })
    await applyPlan(options.layerId || urlOptions.planId || catalog.defaultPlanId)

    setupSearch()
    setupSidebarToggle()
    setupMapClick()

    // на телефоне внутри страницы панель по умолчанию свёрнута — иначе она
    // съедает половину высоты iframe и карта почти не видна
    if (isEmbedded() && window.matchMedia('(max-width: 860px)').matches) {
      elements.sidebar.classList.add('is-hidden')
      elements.toggleSidebar.setAttribute('aria-expanded', 'false')
      window.setTimeout(() => window.dispatchEvent(new Event('resize')), 60)
    }

    if (related && houseId) {
      const house = contract.houses.find((item) => item.id === houseId)
      for (const relatedId of (house && house.relatedHouseIds) || []) {
        state.relatedHouseIds.add(relatedId)
        const placement = findPlacementForTarget('house', relatedId)
        if (placement) state.relatedPlacementIds.add(placement.id)
      }
    }

    elements.status.hidden = !(catalog && catalog.empty)
    if (catalog && catalog.empty) {
      elements.status.className = 'ng-status'
      elements.status.textContent = 'Нет опубликованных слоёв карты.'
    }
    render()

    if (pointId) {
      const placement = (contract.placements || []).find((item) => item.id === pointId)
      if (placement) {
        if (placement.layerId !== state.planId) await applyPlan(placement.layerId)
        selectPlacementInternal(placement)
      }
    } else if (houseId) {
      selectHouseInternal(houseId)
    }

    postToParent({
      type: 'ready-state',
      counts: contract.counts || null,
      source: resolved.source,
      layerId: state.planId,
    })
  } catch (error) {
    elements.status.hidden = false
    elements.status.className = 'ng-status is-error'
    elements.status.textContent =
      'Не удалось загрузить данные карты: ' + (error && error.message ? error.message : String(error))
  }
}

boot()
