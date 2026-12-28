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
 */

import { resolveData, postToParent, isEmbedded, originAllowed, validateContract } from './data.js'
import { MESSAGE_NAMESPACE } from './config.js'
import { createMap, setBasemap, fitPlan } from './map.js'
import { createLayers } from './layers.js'
import { createPlacements, placementLabel, placementTitle } from './placements.js'
import { createEditor } from './editor.js?v=20261228b'
import { checkPlan, findPlan, loadPlansCatalog } from './plans.js?v=20261228b'
import { renderHouseCard, renderPlotCard, renderPointCard, renderUnplacedCard } from './card.js'
import {
  renderBasemaps,
  renderFamilies,
  renderLayers,
  renderLegend,
  renderPeriods,
  renderSearchResults,
  updateLayersHint,
} from './panels.js?v=20261228b'
import { clampToLayer, toPointIn } from './contract.js'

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

const pendingRequests = new Map()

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
          state.selectedPlacementId = null
          if (editorApi) editorApi.clear()
          render()
        },
        onEdit(nextPlacement) {
          if (editorApi) editorApi.select(nextPlacement)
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

function selectPlacement(placement, focus) {
  if (!placement) return
  state.selectedPlacementId = placement.id
  state.selectedHouseId = null
  state.selectedPlotId = null

  if (focus !== false && placementsApi) placementsApi.focus(placement)
  if (state.editor && editorApi) editorApi.select(placement)

  render()
  postToParent({ type: 'point-selected', pointId: placement.id, layerId: placement.layerId })
}

function selectHouse(houseId, focus) {
  const house = contract.houses.find((item) => item.id === houseId)
  if (!house) return

  if (state.planId === MODERN_LAYER_ID) {
    const placement = findPlacementForTarget('house', houseId)
    if (placement) {
      selectPlacement(placement, focus)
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

function selectPlot(plot) {
  if (!plot) return

  if (state.planId === MODERN_LAYER_ID) {
    const placement = findPlacementForTarget('plot', plot.id)
    if (placement) {
      selectPlacement(placement)
      return
    }
  }

  state.selectedPlotId = plot.id
  state.selectedHouseId = null
  state.selectedPlacementId = null
  render()
}

/** Переключиться на прежнюю карту и показать объект. */
async function showOnBase(house) {
  await applyPlan('base')
  if (house) selectHouse(house.id)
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
      applyPlan(planId).then(() => renderPanels())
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

function request(type, payload) {
  const requestId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
  pendingRequests.set(requestId, { type, at: Date.now() })
  postToParent(Object.assign({ type, requestId }, payload))
  window.setTimeout(() => {
    if (!pendingRequests.has(requestId)) return
    pendingRequests.delete(requestId)
    if (editorApi) {
      editorApi.setBusy(false)
      editorApi.setStatus('Родительская страница не ответила. Проверьте, что вы вошли как редактор.', 'error')
    }
  }, SAVE_TIMEOUT_MS)
  return requestId
}

function savePlacement(payload) {
  if (!state.editor) return
  if (editorApi) {
    editorApi.setBusy(true)
    editorApi.setStatus('Сохраняем точку…', 'info')
  }
  request('placement-save', { payload })
}

function deletePlacement(id) {
  if (!state.editor) return
  if (editorApi) {
    editorApi.setBusy(true)
    editorApi.setStatus('Удаляем точку…', 'info')
  }
  // 5В.2.1Б: передаём ревизию — сервер отклонит удаление устаревшей версии точки.
  const placement = (contract.placements || []).find((item) => item.id === id)
  const payload = { id }
  if (placement) payload.revision = Number(placement.revision) || 0
  request('placement-delete', payload)
}

function importPoints() {
  if (!state.editor) return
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

function setEditor(enabled, canPublish) {
  state.editor = !!enabled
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
    onCancel() {
      state.pending = null
    },
    onSave(payload) {
      savePlacement(payload)
    },
    onDelete(id) {
      deletePlacement(id)
    },
    onPickPlacement(id) {
      const placement = (contract.placements || []).find((item) => item.id === id)
      if (!placement) return
      if (placement.layerId !== state.planId) {
        applyPlan(placement.layerId).then(() => selectPlacement(placement))
        return
      }
      selectPlacement(placement)
    },
    onPickUnplaced(key) {
      const parts = String(key || '').split(':')
      if (parts.length !== 2) return
      if (parts[0] === 'house') selectHouse(parts[1])
      if (parts[0] === 'plot') selectPlot(contract.plots.find((plot) => plot.id === parts[1]))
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
      const payload = payloadFromPlacement(placement)
      payload.x = point[0]
      payload.y = point[1]
      savePlacement(payload)
      return
    }

    if (state.pending && state.pending.mode === 'add') {
      state.pending = null
      if (editorApi) editorApi.startAdd(point)
    }
  })
}

function setupParentMessages() {
  window.addEventListener('message', (event) => {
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
      if (data.requestId) pendingRequests.delete(data.requestId)
      if (editorApi) {
        editorApi.setBusy(false)
        if (data.ok) {
          editorApi.setStatus(data.message || 'Сохранено.', 'ok')
        } else if (data.conflict) {
          // 5В.2Д: форма устарела (версия слоя/точки изменилась) — показываем сообщение сервера
          editorApi.setStatus(data.message || data.error || 'Данные устарели — обновите карту и повторите.', 'error')
        } else {
          editorApi.setStatus('Не сохранено: ' + (data.error || 'неизвестная ошибка'), 'error')
        }
      }
      if (data.ok && data.placementId) {
        // 5В.2.1Д: после успешного сохранения форма больше не «грязная» —
        // перечитываем значения из свежего контракта.
        if (editorApi && editorApi.markSaved) editorApi.markSaved()
        const placement = (contract.placements || []).find((item) => item.id === data.placementId)
        if (placement) selectPlacement(placement, false)
      }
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

  // точку удалили другим действием — форма не должна остаться с несуществующей записью
  if (editorApi && editorApi.current && !(contract.placements || []).some((item) => item.id === editorApi.current.id)) {
    editorApi.clear()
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
      selectPlacement(placement, false)
      return
    }
  }
  if (previousHouseId) {
    selectHouse(previousHouseId, false)
    return
  }
  if (previousPlotId) {
    const plot = (contract.plots || []).find((item) => item.id === previousPlotId)
    if (plot) selectPlot(plot)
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
        const payload = payloadFromPlacement(placement)
        payload.x = point[0]
        payload.y = point[1]
        savePlacement(payload)
      },
    })

    setupEditor()
    setupParentMessages()

    // подложка берётся из каталога `data/plans.js`, а не из кода модуля
    catalog = await loadPlansCatalog(contract, { mode: resolved.source || 'fetch' })

    setEditor(editorEnabled, canPublish)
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
        selectPlacement(placement)
      }
    } else if (houseId) {
      selectHouse(houseId)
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
