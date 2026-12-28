/**
 * Переносимое состояние размещения точки карты (этап 5В.2.2).
 *
 * Чистые функции без DOM, без Chatium/Heap/S3 и без импортов — один и тот же
 * модуль используется автономным редактором карты (`map-app/js/editor.js`) и
 * автотестами (`shared/mapStage5v22.selftest.ts`). При переносе на независимый
 * сервер файл копируется как есть.
 *
 * Термины:
 *   baseSnapshot   — снимок точки на момент начала редактирования (включая revision);
 *   draft          — текущие значения формы;
 *   serverSnapshot — последняя известная серверная запись точки;
 *   conflict       — результат сравнения base/draft/server и выборы редактора.
 */

export const PLACEMENT_FIELD_ORDER = [
  'label',
  'title',
  'description',
  'target',
  'publicationStatus',
  'coords',
]

export const PLACEMENT_FIELD_LABELS = {
  label: 'Номер в кружке',
  title: 'Название',
  description: 'Описание',
  target: 'Привязка к объекту музея',
  publicationStatus: 'Статус публикации',
  coords: 'Координаты',
}

/** Допуск сравнения координат (единицы слоя). */
export const PLACEMENT_COORD_TOLERANCE = 0.01

function text(value) {
  return String(value === undefined || value === null ? '' : value).trim()
}

function numberOrNull(value) {
  if (value === undefined || value === null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** Нормализованный снимок размещения (поддерживает и контракт `point:[x,y]`, и строку Heap `x`/`y`). */
export function createPlacementSnapshot(placement) {
  if (!placement) {
    return {
      id: '',
      layerId: '',
      coordinateSpaceId: '',
      revision: 0,
      label: '',
      title: '',
      description: '',
      targetType: '',
      targetId: '',
      publicationStatus: 'draft',
      x: null,
      y: null,
      sourcePointId: '',
      originalLabel: '',
    }
  }
  const point = Array.isArray(placement.point) ? placement.point : null
  const x = point ? numberOrNull(point[0]) : numberOrNull(placement.x)
  const y = point ? numberOrNull(point[1]) : numberOrNull(placement.y)
  return {
    id: text(placement.id),
    layerId: text(placement.layerId),
    coordinateSpaceId: text(placement.coordinateSpaceId),
    revision: Number(placement.revision) || 0,
    label: text(placement.label),
    title: text(placement.title),
    description: text(placement.description),
    targetType: text(placement.targetType),
    targetId: text(placement.targetId),
    publicationStatus: placement.publicationStatus === 'published' ? 'published' : 'draft',
    x,
    y,
    sourcePointId: text(placement.sourcePointId),
    originalLabel: text(placement.originalLabel),
  }
}

/** Значение поля снимка в сравнимом виде. */
export function placementFieldValue(snapshot, field) {
  const s = snapshot || {}
  if (field === 'label') return text(s.label)
  if (field === 'title') return text(s.title)
  if (field === 'description') return text(s.description)
  if (field === 'target') return { type: text(s.targetType), id: text(s.targetId) }
  if (field === 'publicationStatus') return s.publicationStatus === 'published' ? 'published' : 'draft'
  if (field === 'coords') return { x: numberOrNull(s.x), y: numberOrNull(s.y) }
  return null
}

/** Равенство значений поля (координаты — с допуском, привязка — парой type+id). */
export function placementValuesEqual(field, a, b) {
  if (field === 'coords') {
    const ax = a ? numberOrNull(a.x) : null
    const ay = a ? numberOrNull(a.y) : null
    const bx = b ? numberOrNull(b.x) : null
    const by = b ? numberOrNull(b.y) : null
    if (ax === null || ay === null || bx === null || by === null) {
      return ax === bx && ay === by
    }
    return (
      Math.abs(ax - bx) <= PLACEMENT_COORD_TOLERANCE &&
      Math.abs(ay - by) <= PLACEMENT_COORD_TOLERANCE
    )
  }
  if (field === 'target') {
    const at = a || {}
    const bt = b || {}
    return text(at.type) === text(bt.type) && text(at.id) === text(bt.id)
  }
  return text(a) === text(b)
}

/** Список изменённых полей между базовым снимком и черновиком. */
export function getChangedPlacementFields(base, draft) {
  const baseS = createPlacementSnapshot(base)
  const draftS = createPlacementSnapshot(draft)
  const changed = []
  for (const field of PLACEMENT_FIELD_ORDER) {
    if (
      !placementValuesEqual(
        field,
        placementFieldValue(baseS, field),
        placementFieldValue(draftS, field),
      )
    ) {
      changed.push(field)
    }
  }
  return changed
}

/** Есть ли реальные несохранённые изменения (возврат к исходному значению снимает «изменённость»). */
export function hasUnsavedPlacementChanges(base, draft) {
  return getChangedPlacementFields(base, draft).length > 0
}

/**
 * Сравнение трёх версий: база (что редактировали), локальный черновик и сервер.
 *
 * Возвращает:
 *   localChanged / serverChanged / changedFields — кто что менял;
 *   conflictFields — оба изменили по-разному (нужен выбор редактора);
 *   agreedFields — оба изменили одинаково (конфликт поля снят);
 *   proposal — значения для неконфликтных полей (локальные, если меняли локально;
 *              серверные, если меняли на сервере; иначе базовые);
 *   hasConflicts / canAutoMerge.
 */
export function comparePlacementVersions(base, local, server) {
  const baseS = createPlacementSnapshot(base)
  const localS = createPlacementSnapshot(local)
  const serverS = createPlacementSnapshot(server)

  const localChanged = []
  const serverChanged = []
  const changedFields = []
  const conflictFields = []
  const agreedFields = []
  const proposal = {}

  for (const field of PLACEMENT_FIELD_ORDER) {
    const b = placementFieldValue(baseS, field)
    const l = placementFieldValue(localS, field)
    const s = placementFieldValue(serverS, field)
    const lc = !placementValuesEqual(field, b, l)
    const sc = !placementValuesEqual(field, b, s)

    if (lc) localChanged.push(field)
    if (sc) serverChanged.push(field)
    if (lc || sc) changedFields.push(field)

    if (lc && sc && !placementValuesEqual(field, l, s)) {
      conflictFields.push(field)
      proposal[field] = null
    } else if (lc && sc) {
      agreedFields.push(field)
      proposal[field] = l
    } else if (lc) {
      proposal[field] = l
    } else if (sc) {
      proposal[field] = s
    } else {
      proposal[field] = b
    }
  }

  return {
    base: baseS,
    local: localS,
    server: serverS,
    localChanged,
    serverChanged,
    changedFields,
    conflictFields,
    agreedFields,
    proposal,
    hasConflicts: conflictFields.length > 0,
    canAutoMerge: conflictFields.length === 0,
  }
}

function applyFieldValue(snapshot, field, value) {
  const out = { ...snapshot }
  if (field === 'label') out.label = text(value)
  else if (field === 'title') out.title = text(value)
  else if (field === 'description') out.description = text(value)
  else if (field === 'target') {
    const v = value || {}
    out.targetType = text(v.type)
    out.targetId = text(v.id)
  } else if (field === 'publicationStatus') {
    out.publicationStatus = value === 'published' ? 'published' : 'draft'
  } else if (field === 'coords') {
    const v = value || {}
    out.x = numberOrNull(v.x)
    out.y = numberOrNull(v.y)
  }
  return out
}

function choiceValue(field, choice, analysis) {
  if (choice === 'mine') return placementFieldValue(analysis.local, field)
  if (choice === 'theirs') return placementFieldValue(analysis.server, field)
  if (choice && typeof choice === 'object' && Object.prototype.hasOwnProperty.call(choice, 'value')) {
    return choice.value
  }
  return undefined
}

/**
 * Построить объединённый черновик с учётом выборов редактора.
 *
 * `choices[field]`:
 *   'mine'   — взять локальное значение;
 *   'theirs' — взять актуальное серверное значение;
 *   { value } — ручное значение (для текстовых полей).
 * Пока для конфликтного поля выбор не сделан, поле попадает в `unresolved`.
 */
export function buildPlacementMergeProposal(base, local, server, choices) {
  const analysis = comparePlacementVersions(base, local, server)
  const picks = choices || {}
  const unresolved = []
  let merged = createPlacementSnapshot(analysis.local)

  for (const field of PLACEMENT_FIELD_ORDER) {
    if (analysis.conflictFields.indexOf(field) !== -1) {
      const value = choiceValue(field, picks[field], analysis)
      if (value === undefined) {
        unresolved.push(field)
        continue
      }
      merged = applyFieldValue(merged, field, value)
      continue
    }
    merged = applyFieldValue(merged, field, analysis.proposal[field])
  }

  return {
    ok: unresolved.length === 0,
    draft: merged,
    unresolved,
    analysis,
  }
}

/** Разрешение конфликта: объединённый черновик или список неразрешённых полей. */
export function resolvePlacementConflict(base, local, server, choices) {
  return buildPlacementMergeProposal(base, local, server, choices)
}

/**
 * Payload для `api/map/placements/save`.
 *
 * Ревизия берётся из baseSnapshot (а не из последней серверной записи), контекст
 * слоя — из baseContext (исходный слой формы), чтобы обновление контракта не
 * подменяло ревизию и версию слоя у несохранённой формы.
 */
export function placementPayloadFromDraft(draft, baseSnapshot, serverSnapshot, context) {
  const base = createPlacementSnapshot(baseSnapshot)
  const server = createPlacementSnapshot(serverSnapshot)
  const d = createPlacementSnapshot(draft)
  const ctx = context || {}
  return {
    id: base.id || '',
    layerId: text(ctx.layerId) || base.layerId || server.layerId || '',
    coordinateSpaceId:
      text(ctx.coordinateSpaceId) || base.coordinateSpaceId || server.coordinateSpaceId || '',
    activeVersionId: text(ctx.activeVersionId),
    layerRevision:
      ctx.layerRevision === undefined || ctx.layerRevision === null
        ? null
        : Number(ctx.layerRevision),
    x: d.x,
    y: d.y,
    sourcePointId: server.sourcePointId || base.sourcePointId || '',
    originalLabel: server.originalLabel || base.originalLabel || '',
    label: d.label,
    title: d.title,
    description: d.description,
    targetType: d.targetType,
    targetId: d.targetId,
    publicationStatus: d.publicationStatus,
    revision: base.id ? base.revision : 0,
  }
}

/**
 * Поиск фактически сохранённой точки после потери ответа на создание.
 * Сначала по `sourcePointId`, затем по совокупности полей и координатам.
 */
export function findMatchingPlacement(placements, draft, options) {
  const d = createPlacementSnapshot(draft)
  const list = Array.isArray(placements) ? placements : []
  const tolerance =
    options && Number.isFinite(Number(options.coordTolerance))
      ? Number(options.coordTolerance)
      : 1

  if (d.sourcePointId) {
    const bySource = list.find((item) => {
      const s = createPlacementSnapshot(item)
      return s.sourcePointId === d.sourcePointId && (!d.layerId || s.layerId === d.layerId)
    })
    if (bySource) return bySource
  }

  return (
    list.find((item) => {
      const s = createPlacementSnapshot(item)
      if (d.layerId && s.layerId !== d.layerId) return false
      if (s.label !== d.label) return false
      if (s.title !== d.title) return false
      if (s.targetType !== d.targetType || s.targetId !== d.targetId) return false
      if (d.x === null || d.y === null || s.x === null || s.y === null) return false
      return Math.abs(s.x - d.x) <= tolerance && Math.abs(s.y - d.y) <= tolerance
    }) || null
  )
}
