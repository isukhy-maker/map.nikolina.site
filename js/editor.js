/**
 * Панель редактора привязок (этап 5В.2.2).
 *
 * Модель состояния формы:
 *   baseSnapshot   — снимок точки на момент начала редактирования (включая revision);
 *   draft          — текущие значения формы;
 *   serverSnapshot — последняя известная серверная запись;
 *   conflict       — результат сравнения base/draft/server и выборы редактора.
 *
 * Панель НЕ сохраняет данные сама: она собирает payload и отдаёт его в `main.js`,
 * который передаёт сообщение родительской странице Chatium (`placement-save`).
 * Запись выполняет авторизованная часть Chatium — модуль остаётся статическим.
 */
import { escapeHtml } from './contract.js'
import { placementLabel, placementTitle } from './placements.js'
import {
  buildPlacementMergeProposal,
  comparePlacementVersions,
  createPlacementSnapshot,
  hasUnsavedPlacementChanges,
  placementPayloadFromDraft,
} from './placementState.js?v=20261228c'
import {
  closeModal,
  renderNotice,
  showConflictDialog,
  showDeleteDialog,
  showDeletedDialog,
  showLayerStaleDialog,
  showUnsavedDialog,
} from './editorDialogs.js?v=20261228c'

function option(value, text, selected) {
  return (
    '<option value="' + escapeHtml(value) + '"' + (selected ? ' selected' : '') + '>' + escapeHtml(text) + '</option>'
  )
}

export function createEditor(elements, handlers) {
  let enabled = false
  let canPublish = false
  let layer = null
  let houses = []
  let plots = []

  let current = null
  let pendingPoint = null
  let busy = false

  let baseSnapshot = null
  let serverSnapshot = null
  let baseContext = null
  let conflict = null
  let contextStale = false
  let contextStaleCode = ''
  let deletedState = false
  let resultUnknown = false
  let resultUnknownNew = false
  let pendingContextRefresh = false
  let modalKind = null
  let deleteTarget = null
  let lastNotifiedDirty = false

  function setStatus(text, kind, details) {
    if (!elements.status) return
    if (!text) {
      elements.status.hidden = true
      elements.status.textContent = ''
      return
    }
    elements.status.hidden = false
    elements.status.className = 'ng-editor-status' + (kind ? ' is-' + kind : '')
    if (details) {
      elements.status.innerHTML =
        '<div>' +
        escapeHtml(text) +
        '</div>' +
        '<details class="ng-editor-details"><summary>Подробности</summary><pre>' +
        escapeHtml(String(details)) +
        '</pre></details>'
    } else {
      elements.status.textContent = text
    }
  }

  function currentContext() {
    if (!layer) return null
    return {
      layerId: layer.id || '',
      coordinateSpaceId: layer.spaceId || (layer.coordinateSpace && layer.coordinateSpace.id) || '',
      activeVersionId: layer.activeVersionId || (layer.image && layer.image.version) || '',
      layerRevision: layer.configRevision != null ? Number(layer.configRevision) : null,
    }
  }

  function contextChanged(a, b) {
    if (!a || !b) return false
    return (
      String(a.layerId || '') !== String(b.layerId || '') ||
      String(a.coordinateSpaceId || '') !== String(b.coordinateSpaceId || '') ||
      String(a.activeVersionId || '') !== String(b.activeVersionId || '') ||
      Number(a.layerRevision || 0) !== Number(b.layerRevision || 0)
    )
  }

  function houseOptionText(house) {
    const number = String(house.number || '').trim()
    const title = String(house.title || '').trim()
    if (number) return '№' + number + (title ? ' — ' + title : '')

    const plot = plots.find((item) => item.id === house.plotId)
    const plotNumber = plot ? String(plot.number || '').trim() : ''
    const markerLabel = String(house.markerLabel || '').trim()
    let head = 'Дача без номера'
    if (plotNumber) head = 'Дача на участке №' + plotNumber
    else if (markerLabel) head = 'Дача (метка «' + markerLabel + '»)'
    return head + (title ? ' — ' + title : '')
  }

  function targetLabel(type, id) {
    if (type === 'house') {
      const house = houses.find((item) => String(item.id) === String(id))
      return house ? houseOptionText(house) : 'Дача ' + id
    }
    if (type === 'plot') {
      const plot = plots.find((item) => String(item.id) === String(id))
      if (plot) {
        const number = String(plot.number || '').trim()
        const title = String(plot.title || '').trim()
        return (number ? 'Участок №' + number : 'Участок') + (title ? ' — ' + title : '')
      }
      return 'Участок ' + id
    }
    return id
  }

  function renderTargets(selectedValue) {
    if (!elements.target) return
    const parts = [option('', '— не привязано (заготовка) —', !selectedValue)]

    if (houses.length) {
      parts.push('<optgroup label="Дачи">')
      for (const house of houses) {
        const value = 'house:' + house.id
        parts.push(option(value, houseOptionText(house), value === selectedValue))
      }
      parts.push('</optgroup>')
    }

    if (plots.length) {
      parts.push('<optgroup label="Участки">')
      for (const plot of plots) {
        const value = 'plot:' + plot.id
        const number = String(plot.number || '').trim()
        const title = String(plot.title || '').trim()
        const text = (number ? 'Участок №' + number : 'Участок') + (title ? ' — ' + title : '')
        parts.push(option(value, text, value === selectedValue))
      }
      parts.push('</optgroup>')
    }

    if (selectedValue) {
      const partsOfValue = selectedValue.split(':')
      const type = partsOfValue[0] || ''
      const id = partsOfValue.slice(1).join(':')
      const known =
        (type === 'house' && houses.some((item) => 'house:' + item.id === selectedValue)) ||
        (type === 'plot' && plots.some((item) => 'plot:' + item.id === selectedValue))
      if (!known) {
        parts.push(option(selectedValue, 'Текущая привязка: ' + targetLabel(type, id), true))
      }
    }

    elements.target.innerHTML = parts.join('')
    if (selectedValue && elements.target.value !== selectedValue) {
      elements.target.value = selectedValue
    }
  }

  function readDraft() {
    const targetValue = elements.target ? elements.target.value : ''
    const parts = targetValue ? targetValue.split(':') : []
    const x = pendingPoint ? pendingPoint[0] : null
    const y = pendingPoint ? pendingPoint[1] : null
    return {
      id: baseSnapshot ? baseSnapshot.id : '',
      layerId: baseContext ? baseContext.layerId : '',
      coordinateSpaceId: baseContext ? baseContext.coordinateSpaceId : '',
      revision: baseSnapshot ? baseSnapshot.revision : 0,
      label: elements.label ? elements.label.value.trim() : '',
      title: elements.title ? elements.title.value.trim() : '',
      description: elements.description ? elements.description.value.trim() : '',
      targetType: parts.length === 2 ? parts[0] : '',
      targetId: parts.length === 2 ? parts[1] : '',
      publicationStatus: elements.published && elements.published.checked ? 'published' : 'draft',
      x,
      y,
      sourcePointId: baseSnapshot ? baseSnapshot.sourcePointId : '',
      originalLabel: baseSnapshot ? baseSnapshot.originalLabel : '',
    }
  }

  function draftSnapshot() {
    return createPlacementSnapshot(readDraft())
  }

  function hasUnsavedChanges() {
    if (!baseSnapshot) return false
    if (deletedState) return true
    if (conflict) return true
    return hasUnsavedPlacementChanges(baseSnapshot, draftSnapshot())
  }

  function isEditingPlacement(id) {
    return !!(baseSnapshot && baseSnapshot.id && baseSnapshot.id === String(id || ''))
  }

  function updateSaveAvailability() {
    const saveBtn =
      elements.saveBtn ||
      (elements.form && typeof elements.form.querySelector === 'function'
        ? elements.form.querySelector('#editor-save')
        : null)
    if (!saveBtn) return
    const blocked = busy || !!conflict || contextStale || deletedState || resultUnknown
    saveBtn.disabled = blocked
    saveBtn.title = conflict
      ? 'Сначала разрешите конфликт изменений'
      : contextStale
        ? 'Проверьте положение точки'
        : deletedState
          ? 'Точка удалена'
          : resultUnknown
            ? 'Сначала обновите данные карты'
            : ''
  }

  function notifyDirty() {
    updateSaveAvailability()
    const dirty = hasUnsavedChanges()
    if (dirty !== lastNotifiedDirty) {
      lastNotifiedDirty = dirty
      if (typeof handlers.onDirtyChange === 'function') handlers.onDirtyChange(dirty)
    }
  }

  function setBusy(nextBusy) {
    busy = !!nextBusy
    const buttons = []
    if (elements.root && typeof elements.root.querySelectorAll === 'function') {
      const rootButtons = elements.root.querySelectorAll('button')
      for (let i = 0; i < rootButtons.length; i++) buttons.push(rootButtons[i])
    }
    if (elements.modal && typeof elements.modal.querySelectorAll === 'function') {
      const modalButtons = elements.modal.querySelectorAll('button')
      for (let i = 0; i < modalButtons.length; i++) buttons.push(modalButtons[i])
    }
    for (const button of buttons) button.disabled = busy
    if (!busy) updateSaveAvailability()
  }

  function setEnabled(nextEnabled) {
    enabled = !!nextEnabled
    if (elements.root) elements.root.hidden = !enabled
    if (!enabled) clear()
  }

  function updateFormHeader(placement, keepValues) {
    if (!elements.formTitle) return
    const label =
      keepValues && elements.label
        ? elements.label.value.trim()
        : placement
          ? String(placement.label || '').trim()
          : ''
    elements.formTitle.textContent = placement
      ? 'Точка ' +
        (label || placementLabel(placement)) +
        (placement.sourcePointId ? ' · исходная точка' : ' · добавлена редактором')
      : 'Новая точка'
  }

  function fillFormValues(placement, keepValues) {
    if (!elements.form) return
    elements.form.hidden = false
    updateFormHeader(placement, keepValues)

    if (!keepValues) {
      if (elements.label) elements.label.value = placement ? placement.label || '' : ''
      if (elements.title) elements.title.value = placement ? placement.title || '' : ''
      if (elements.description) elements.description.value = placement ? placement.description || '' : ''
    }
    if (elements.original) {
      const original = placement ? String(placement.originalLabel || '').trim() : ''
      elements.original.hidden = !original
      elements.original.textContent = original ? 'Исходный номер на схеме: ' + original : ''
    }

    const targetValue = keepValues
      ? elements.target
        ? elements.target.value
        : ''
      : placement && placement.targetType && placement.targetId
        ? placement.targetType + ':' + placement.targetId
        : ''
    renderTargets(targetValue)

    if (elements.published) {
      elements.published.checked = keepValues
        ? elements.published.checked
        : !!placement && placement.publicationStatus === 'published'
    }

    if (elements.deleteBtn) elements.deleteBtn.hidden = !placement
    if (elements.unlinkBtn) elements.unlinkBtn.hidden = !placement || !targetValue
    if (elements.moveBtn) elements.moveBtn.hidden = !placement
    updateSaveAvailability()
  }

  function fillForm(placement, options) {
    if (!elements.form) return false
    const opts = options || {}
    const sameId =
      !!placement &&
      !!baseSnapshot &&
      !!baseSnapshot.id &&
      baseSnapshot.id === String(placement.id || '')
    const dirtyNow = hasUnsavedChanges()

    if (placement && !sameId && dirtyNow && !opts.force) {
      return false
    }

    if (!placement) {
      current = null
      serverSnapshot = null
      const ctx = currentContext()
      baseSnapshot = createPlacementSnapshot({
        id: '',
        layerId: ctx ? ctx.layerId : '',
        coordinateSpaceId: ctx ? ctx.coordinateSpaceId : '',
        revision: 0,
        x: pendingPoint ? pendingPoint[0] : null,
        y: pendingPoint ? pendingPoint[1] : null,
        publicationStatus: 'draft',
      })
      baseContext = ctx
      conflict = null
      contextStale = false
      contextStaleCode = ''
      deletedState = false
      resultUnknown = false
      fillFormValues(null, false)
      notifyDirty()
      return true
    }

    if (sameId && dirtyNow && !opts.force) {
      current = placement
      serverSnapshot = placement
      checkDeleteDialogStale()
      updateFormHeader(placement, true)
      if (elements.deleteBtn) elements.deleteBtn.hidden = false
      if (elements.moveBtn) elements.moveBtn.hidden = false
      if (elements.unlinkBtn) elements.unlinkBtn.hidden = !(elements.target && elements.target.value)
      notifyDirty()
      return true
    }

    current = placement
    serverSnapshot = placement
    checkDeleteDialogStale()
    baseSnapshot = createPlacementSnapshot(placement)
    baseContext = currentContext()
    conflict = null
    contextStale = false
    contextStaleCode = ''
    deletedState = false
    resultUnknown = false
    pendingPoint = placement.point ? [placement.point[0], placement.point[1]] : [placement.x, placement.y]
    fillFormValues(placement, false)
    notifyDirty()
    return true
  }

  function clear() {
    current = null
    serverSnapshot = null
    baseSnapshot = null
    baseContext = null
    pendingPoint = null
    conflict = null
    contextStale = false
    contextStaleCode = ''
    deletedState = false
    resultUnknown = false
    resultUnknownNew = false
    pendingContextRefresh = false
    modalKind = null
    deleteTarget = null
    if (elements.form) elements.form.hidden = true
    setStatus('')
    renderNotice(elements, null)
    closeModal(elements)
    notifyDirty()
  }

  function select(placement) {
    if (!enabled) return false
    return fillForm(placement)
  }

  function startAdd(point) {
    if (!enabled) return
    closeModal(elements)
    modalKind = null
    current = null
    serverSnapshot = null
    pendingPoint = [point[0], point[1]]
    const ctx = currentContext()
    baseSnapshot = createPlacementSnapshot({
      id: '',
      layerId: ctx ? ctx.layerId : '',
      coordinateSpaceId: ctx ? ctx.coordinateSpaceId : '',
      revision: 0,
      x: point[0],
      y: point[1],
      publicationStatus: 'draft',
    })
    baseContext = ctx
    conflict = null
    contextStale = false
    contextStaleCode = ''
    deletedState = false
    resultUnknown = false
    fillFormValues(null, false)
    renderNotice(elements, null)
    setStatus('Новая точка: заполните номер, название и привязку.', 'info')
    notifyDirty()
  }

  function setPendingPoint(point) {
    if (!enabled || !point) return
    pendingPoint = [point[0], point[1]]
    if (baseSnapshot && !baseSnapshot.id) {
      baseSnapshot = { ...baseSnapshot, x: point[0], y: point[1] }
      baseContext = currentContext()
      contextStale = false
      contextStaleCode = ''
      renderNotice(elements, null)
    }
    setStatus('Положение новой точки обновлено.', 'info')
    notifyDirty()
  }

  function startMove(placement) {
    if (!enabled || !placement) return
    if (!isEditingPlacement(placement.id)) {
      current = placement
      serverSnapshot = placement
      baseSnapshot = createPlacementSnapshot(placement)
      baseContext = currentContext()
      pendingPoint = placement.point ? [placement.point[0], placement.point[1]] : [placement.x, placement.y]
      fillFormValues(placement, false)
    }
    setStatus('Щёлкните по карте новое место для точки ' + placementLabel(placement) + '.', 'info')
    handlers.onMoveStart(placement)
  }

  function renderLists(unplaced, free) {
    if (!enabled) return

    if (elements.freeCount) elements.freeCount.textContent = String(free.length)
    if (elements.freeList) {
      elements.freeList.innerHTML = free.length
        ? free
            .map(
              (placement) =>
                '<button type="button" class="ng-editor-item" data-placement="' +
                escapeHtml(placement.id) +
                '"><strong>' +
                escapeHtml(placementLabel(placement)) +
                '</strong><span>' +
                escapeHtml(placementTitle(placement)) +
                '</span></button>',
            )
            .join('')
        : '<p class="ng-empty">Свободных точек нет.</p>'

      elements.freeList.querySelectorAll('[data-placement]').forEach((button) => {
        button.addEventListener('click', () => handlers.onPickPlacement(button.getAttribute('data-placement')))
      })
    }

    if (elements.unplacedCount) elements.unplacedCount.textContent = String(unplaced.length)
    if (elements.unplacedList) {
      elements.unplacedList.innerHTML = unplaced.length
        ? unplaced
            .map(
              (item) =>
                '<button type="button" class="ng-editor-item" data-unplaced="' +
                escapeHtml(item.type + ':' + item.id) +
                '"><strong>' +
                escapeHtml(item.title) +
                '</strong><span>' +
                escapeHtml(item.hint || '') +
                '</span></button>',
            )
            .join('')
        : '<p class="ng-empty">Все объекты размечены.</p>'

      elements.unplacedList.querySelectorAll('[data-unplaced]').forEach((button) => {
        button.addEventListener('click', () => handlers.onPickUnplaced(button.getAttribute('data-unplaced')))
      })
    }
  }

  function payload() {
    if (!baseSnapshot || !baseContext || !pendingPoint) return null
    return placementPayloadFromDraft(readDraft(), baseSnapshot, serverSnapshot, baseContext)
  }

  function payloadForMove(placement, point) {
    if (!placement || !point) return null
    const targetPoint = [point[0], point[1]]
    if (isEditingPlacement(placement.id) && baseSnapshot) {
      const draft = readDraft()
      draft.x = targetPoint[0]
      draft.y = targetPoint[1]
      const ctx = contextStale ? currentContext() : baseContext
      if (contextStale) {
        baseContext = ctx
        contextStale = false
        contextStaleCode = ''
        renderNotice(elements, null)
      }
      return placementPayloadFromDraft(draft, baseSnapshot, serverSnapshot, ctx)
    }
    const ctx = currentContext()
    const base = createPlacementSnapshot(placement)
    const draft = { ...base, x: targetPoint[0], y: targetPoint[1] }
    return placementPayloadFromDraft(draft, base, placement, ctx)
  }

  function draftText() {
    const draft = readDraft()
    const lines = []
    lines.push('Номер в кружке: ' + (draft.label || '—'))
    lines.push('Название: ' + (draft.title || '—'))
    if (draft.description) lines.push('Описание: ' + draft.description)
    lines.push(
      'Объект музея: ' +
        (draft.targetType && draft.targetId
          ? targetLabel(draft.targetType, draft.targetId)
          : 'не привязано'),
    )
    if (draft.x !== null && draft.y !== null) {
      lines.push('Координаты: X ' + Number(draft.x).toFixed(2) + ' · Y ' + Number(draft.y).toFixed(2))
    }
    return lines.join('\n')
  }

  function applyDraftToForm(draft) {
    const d = createPlacementSnapshot(draft)
    if (elements.label) elements.label.value = d.label
    if (elements.title) elements.title.value = d.title
    if (elements.description) elements.description.value = d.description
    if (d.x !== null && d.y !== null) pendingPoint = [d.x, d.y]
    const targetValue = d.targetType && d.targetId ? d.targetType + ':' + d.targetId : ''
    renderTargets(targetValue)
    if (elements.published) elements.published.checked = d.publicationStatus === 'published'
    if (elements.unlinkBtn) elements.unlinkBtn.hidden = !(baseSnapshot && baseSnapshot.id) || !targetValue
    updateFormHeader(current, true)
    updateSaveAvailability()
  }

  function openConflictDialog() {
    if (!conflict) return
    modalKind = 'conflict'
    showConflictDialog(elements, {
      analysis: conflict.analysis,
      choices: conflict.choices,
      context: { targetLabel },
      onMerge: (choices) => {
        const result = buildPlacementMergeProposal(conflict.base, conflict.local, conflict.server, choices)
        if (!result.ok) {
          setStatus('Выберите вариант для каждого конфликтного поля.', 'error')
          return
        }
        const merged = result.draft
        baseSnapshot = createPlacementSnapshot(conflict.server)
        serverSnapshot = conflict.server
        current = conflict.server
        if (!contextStale) baseContext = currentContext()
        conflict = null
        closeModal(elements)
        modalKind = null
        applyDraftToForm(merged)
        setStatus('Изменения объединены. Проверьте результат и сохраните точку.', 'info')
        renderNotice(elements, null)
        notifyDirty()
      },
      onLoadServer: () => {
        const server = conflict.server
        baseSnapshot = createPlacementSnapshot(server)
        serverSnapshot = server
        current = server
        baseContext = currentContext()
        contextStale = false
        contextStaleCode = ''
        conflict = null
        closeModal(elements)
        modalKind = null
        pendingPoint = server.point ? [server.point[0], server.point[1]] : [server.x, server.y]
        fillFormValues(server, false)
        setStatus('Загружены актуальные данные.', 'info')
        renderNotice(elements, null)
        notifyDirty()
      },
      onCancel: () => {
        closeModal(elements)
        modalKind = null
        renderNotice(elements, {
          kind: 'conflict',
          text: 'Есть неразрешённый конфликт изменений. Сохранение заблокировано до разрешения конфликта.',
          actions: [{ label: 'Разрешить конфликт', onClick: () => openConflictDialog() }],
        })
        setStatus('Сохранение заблокировано до разрешения конфликта.', 'error')
        notifyDirty()
      },
    })
  }

  function openLayerStaleDialog(canConfirm) {
    modalKind = 'layer'
    showLayerStaleDialog(elements, {
      canConfirm: !!canConfirm,
      onRefresh: () => {
        pendingContextRefresh = true
        closeModal(elements)
        modalKind = null
        if (handlers.onRefresh) handlers.onRefresh()
      },
      onReposition: () => {
        closeModal(elements)
        modalKind = null
        baseContext = currentContext()
        contextStale = false
        contextStaleCode = ''
        renderNotice(elements, null)
        const target = current || serverSnapshot
        if (target) {
          startMove(target)
        } else {
          setStatus('Щёлкните по карте новое место для новой точки.', 'info')
          if (handlers.onRepositionNew) handlers.onRepositionNew()
        }
        notifyDirty()
      },
      onConfirm: () => {
        baseContext = currentContext()
        contextStale = false
        contextStaleCode = ''
        pendingContextRefresh = false
        closeModal(elements)
        modalKind = null
        setStatus('Положение проверено. Можно сохранить точку.', 'info')
        renderNotice(elements, null)
        notifyDirty()
      },
      onCancel: () => {
        closeModal(elements)
        modalKind = null
        renderNotice(elements, {
          kind: 'warning',
          text: 'Подложка карты изменилась. Проверьте положение точки перед сохранением.',
          actions: [{ label: 'Проверить положение', onClick: () => openLayerStaleDialog(true) }],
        })
        notifyDirty()
      },
    })
  }

  function openDeletedDialog() {
    modalKind = 'deleted'
    showDeletedDialog(elements, {
      text: draftText(),
      onClose: () => {
        closeModal(elements)
        modalKind = null
        clear()
        if (handlers.onCancel) handlers.onCancel()
      },
    })
  }

  function checkDeleteDialogStale() {
    if (modalKind !== 'delete' || !deleteTarget || !serverSnapshot) return
    if (Number(serverSnapshot.revision) !== Number(deleteTarget.revision)) {
      deleteTarget.stale = true
      openDeleteDialog(true)
    }
  }

  function openDeleteDialog(staleOverride) {
    const id = current ? current.id : baseSnapshot ? baseSnapshot.id : ''
    if (!id) return
    const draft = readDraft()
    const serverRev = serverSnapshot
      ? Number(serverSnapshot.revision) || 0
      : current
        ? Number(current.revision) || 0
        : 0
    const stale = staleOverride === true || !!(deleteTarget && deleteTarget.stale)
    if (!stale) deleteTarget = { id, revision: serverRev, stale: false }
    else if (!deleteTarget) deleteTarget = { id, revision: serverRev, stale: true }
    modalKind = 'delete'
    showDeleteDialog(elements, {
      info: {
        label: draft.label || (current ? placementLabel(current) : ''),
        title: draft.title || (current ? placementTitle(current) : ''),
        layerTitle: layer ? layer.title || layer.id : '',
        targetText:
          draft.targetType && draft.targetId ? targetLabel(draft.targetType, draft.targetId) : '',
      },
      stale,
      onDelete: () => {
        if (!deleteTarget || deleteTarget.stale) return
        const target = deleteTarget
        closeModal(elements)
        modalKind = null
        deleteTarget = null
        handlers.onDelete({ id: target.id, revision: target.revision })
      },
      onRefresh: () => {
        closeModal(elements)
        modalKind = null
        deleteTarget = null
        if (handlers.onRefresh) handlers.onRefresh()
      },
      onCancel: () => {
        closeModal(elements)
        modalKind = null
        deleteTarget = null
      },
    })
  }

  function confirmUnsaved(proceed) {
    if (!hasUnsavedChanges()) {
      proceed()
      return
    }
    modalKind = 'unsaved'
    showUnsavedDialog(elements, {
      onSave: () => {
        closeModal(elements)
        modalKind = null
        submitForm({ afterSave: proceed })
      },
      onDiscard: () => {
        closeModal(elements)
        modalKind = null
        discardDraft()
        proceed()
      },
      onCancel: () => {
        closeModal(elements)
        modalKind = null
      },
    })
  }

  function ensureCanLeave(proceed) {
    if (deletedState) {
      openDeletedDialog()
      return
    }
    if (conflict) {
      openConflictDialog()
      return
    }
    if (contextStale) {
      openLayerStaleDialog(true)
      return
    }
    if (!hasUnsavedChanges()) {
      proceed()
      return
    }
    confirmUnsaved(proceed)
  }

  function submitForm(options) {
    if (busy) return
    if (deletedState) {
      openDeletedDialog()
      return
    }
    if (conflict) {
      openConflictDialog()
      return
    }
    if (contextStale) {
      openLayerStaleDialog(true)
      return
    }
    if (resultUnknown) {
      setStatus('Сначала обновите данные карты и проверьте результат сохранения.', 'error')
      return
    }
    const data = payload()
    if (!data) return
    if (!data.label && !data.title) {
      setStatus('Укажите номер в кружке или название точки.', 'error')
      return
    }
    handlers.onSave(data, options || {})
  }

  function discardDraft() {
    conflict = null
    contextStale = false
    contextStaleCode = ''
    deletedState = false
    resultUnknown = false
    resultUnknownNew = false
    pendingContextRefresh = false
    renderNotice(elements, null)
    if (serverSnapshot) {
      baseSnapshot = createPlacementSnapshot(serverSnapshot)
      baseContext = currentContext()
      current = serverSnapshot
      pendingPoint = serverSnapshot.point
        ? [serverSnapshot.point[0], serverSnapshot.point[1]]
        : [serverSnapshot.x, serverSnapshot.y]
      fillFormValues(serverSnapshot, false)
    } else {
      clear()
    }
    notifyDirty()
  }

  function markSaved(placement, sentDraft) {
    if (!placement) return
    const before = sentDraft ? createPlacementSnapshot(sentDraft) : null
    const after = draftSnapshot()
    const changedAfterSend = before ? hasUnsavedPlacementChanges(before, after) : false

    baseSnapshot = createPlacementSnapshot(placement)
    serverSnapshot = placement
    current = placement
    baseContext = currentContext()
    conflict = null
    contextStale = false
    contextStaleCode = ''
    deletedState = false
    resultUnknown = false
    resultUnknownNew = false
    pendingContextRefresh = false

    if (!changedAfterSend) {
      pendingPoint = placement.point ? [placement.point[0], placement.point[1]] : [placement.x, placement.y]
      fillFormValues(placement, false)
    } else {
      updateFormHeader(placement, true)
      if (elements.deleteBtn) elements.deleteBtn.hidden = false
      if (elements.moveBtn) elements.moveBtn.hidden = false
      if (elements.unlinkBtn) elements.unlinkBtn.hidden = !(elements.target && elements.target.value)
      updateSaveAvailability()
    }
    renderNotice(elements, null)
    notifyDirty()
  }

  function beginConflictResolution(serverPlacement) {
    if (!baseSnapshot) return
    if (!serverPlacement) {
      handleDeleted()
      return
    }
    const local = draftSnapshot()
    const server = createPlacementSnapshot(serverPlacement)
    const analysis = comparePlacementVersions(baseSnapshot, local, server)
    serverSnapshot = serverPlacement
    current = serverPlacement

    if (!analysis.changedFields.length) {
      baseSnapshot = createPlacementSnapshot(serverPlacement)
      baseContext = currentContext()
      conflict = null
      setStatus('Данные точки обновлены. Изменений для сохранения нет.', 'info')
      notifyDirty()
      return
    }

    conflict = {
      base: createPlacementSnapshot(baseSnapshot),
      local,
      server,
      analysis,
      choices: {},
    }
    renderNotice(elements, null)
    openConflictDialog()
    notifyDirty()
  }

  function handleDeleted() {
    if (!baseSnapshot && !current) return
    deletedState = true
    conflict = null
    contextStale = false
    contextStaleCode = ''
    resultUnknown = false
    renderNotice(elements, null)
    if (elements.deleteBtn) elements.deleteBtn.hidden = true
    if (elements.moveBtn) elements.moveBtn.hidden = true
    if (elements.unlinkBtn) elements.unlinkBtn.hidden = true
    updateSaveAvailability()
    openDeletedDialog()
    notifyDirty()
  }

  function handleContextStale(code) {
    contextStale = true
    contextStaleCode = code || ''
    pendingContextRefresh = true
    renderNotice(elements, null)
    openLayerStaleDialog(false)
    notifyDirty()
  }

  function handleResultUnknown(isNew) {
    resultUnknown = true
    resultUnknownNew = !!isNew
    const text = isNew
      ? 'Не удалось получить подтверждение сохранения новой точки. Обновите данные карты и проверьте, появилась ли точка.'
      : 'Не удалось установить результат сохранения. Обновите данные карты и проверьте точку.'
    setStatus(text, 'error')
    renderNotice(elements, {
      kind: 'warning',
      text,
      actions: [{ label: 'Обновить данные', onClick: () => handlers.onRefresh && handlers.onRefresh() }],
    })
    updateSaveAvailability()
    notifyDirty()
  }

  function clearResultUnknown() {
    resultUnknown = false
    resultUnknownNew = false
    renderNotice(elements, null)
    updateSaveAvailability()
    notifyDirty()
  }

  function resolveResultUnknown(freshPlacement, sentDraft) {
    if (!resultUnknown) return false
    if (resultUnknownNew) {
      if (freshPlacement) {
        markSaved(freshPlacement, sentDraft)
        return true
      }
      clearResultUnknown()
      return false
    }
    if (freshPlacement && baseSnapshot && Number(freshPlacement.revision) > Number(baseSnapshot.revision)) {
      markSaved(freshPlacement, sentDraft)
      return true
    }
    if (freshPlacement) {
      serverSnapshot = freshPlacement
      current = freshPlacement
    }
    clearResultUnknown()
    return false
  }

  function setContext(context) {
    const prevCtx = baseContext
    layer = (context && context.layer) || null
    houses = (context && context.houses) || []
    plots = (context && context.plots) || []
    canPublish = !!(context && context.canPublish)
    if (elements.published) {
      elements.published.disabled = !canPublish
      if (elements.published.parentElement) elements.published.parentElement.hidden = !canPublish
    }
    if (elements.hint && layer) {
      elements.hint.textContent =
        'Слой «' + (layer.title || layer.id) + '» · ' + (layer.attribution || 'условная схема') +
        '. Черновики и заготовки видны только редакторам.'
    }

    const nextCtx = currentContext()
    const changed = contextChanged(prevCtx, nextCtx)
    if (baseSnapshot && hasUnsavedChanges() && changed) {
      contextStale = true
      if (!conflict) {
        const canConfirm = !!pendingContextRefresh || modalKind === 'layer'
        pendingContextRefresh = false
        openLayerStaleDialog(canConfirm)
      }
    } else if (baseSnapshot && !hasUnsavedChanges() && changed) {
      baseContext = nextCtx
      contextStale = false
      contextStaleCode = ''
      pendingContextRefresh = false
      renderNotice(elements, null)
    } else if (pendingContextRefresh && baseSnapshot && hasUnsavedChanges()) {
      pendingContextRefresh = false
      openLayerStaleDialog(true)
    }

    if (elements.target && elements.form && !elements.form.hidden) {
      const currentValue = elements.target.value
      renderTargets(currentValue)
    }
    notifyDirty()
  }

  /* ---------------- обработчики панели ---------------- */

  if (elements.importBtn) {
    elements.importBtn.addEventListener('click', () => {
      if (busy) return
      handlers.onImport()
    })
  }
  if (elements.refreshBtn) {
    elements.refreshBtn.addEventListener('click', () => {
      if (busy) return
      ensureCanLeave(() => handlers.onRefresh())
    })
  }
  if (elements.addBtn) {
    elements.addBtn.addEventListener('click', () => {
      if (busy) return
      ensureCanLeave(() => {
        setStatus('Щёлкните по карте место новой точки.', 'info')
        handlers.onAddPoint()
      })
    })
  }
  if (elements.form) {
    const onChanged = () => {
      if (conflict) {
        conflict.local = draftSnapshot()
        conflict.analysis = comparePlacementVersions(conflict.base, conflict.local, conflict.server)
        conflict.choices = {}
      }
      notifyDirty()
    }
    elements.form.addEventListener('input', onChanged)
    elements.form.addEventListener('change', onChanged)
    elements.form.addEventListener('submit', (event) => {
      event.preventDefault()
      submitForm()
    })
  }
  if (elements.cancelBtn) {
    elements.cancelBtn.addEventListener('click', () => {
      if (busy) return
      ensureCanLeave(() => {
        clear()
        handlers.onCancel()
      })
    })
  }
  if (elements.deleteBtn) {
    elements.deleteBtn.addEventListener('click', () => {
      if (busy) return
      if (!current && !(baseSnapshot && baseSnapshot.id)) return
      if (deletedState) {
        openDeletedDialog()
        return
      }
      openDeleteDialog()
    })
  }
  if (elements.unlinkBtn) {
    elements.unlinkBtn.addEventListener('click', () => {
      if (busy) return
      if (!current && !(baseSnapshot && baseSnapshot.id)) return
      if (deletedState) {
        openDeletedDialog()
        return
      }
      if (conflict) {
        openConflictDialog()
        return
      }
      if (contextStale) {
        openLayerStaleDialog(true)
        return
      }
      if (elements.target) elements.target.value = ''
      notifyDirty()
      submitForm()
    })
  }
  if (elements.moveBtn) {
    elements.moveBtn.addEventListener('click', () => {
      if (busy) return
      const target = current || serverSnapshot
      if (!target) return
      if (deletedState) {
        openDeletedDialog()
        return
      }
      if (conflict) {
        openConflictDialog()
        return
      }
      if (contextStale) {
        openLayerStaleDialog(true)
        return
      }
      startMove(target)
    })
  }

  return {
    setEnabled,
    setContext,
    setStatus,
    setBusy,
    renderLists,
    select,
    startAdd,
    startMove,
    setPendingPoint,
    clear,
    markSaved,
    hasUnsavedChanges,
    discardDraft,
    beginConflictResolution,
    handleDeleted,
    handleContextStale,
    handleResultUnknown,
    resolveResultUnknown,
    clearResultUnknown,
    payloadForMove,
    isEditingPlacement,
    openConflictDialog,
    openLayerStaleDialog,
    openDeletedDialog,
    openDeleteDialog,
    confirmUnsaved,
    isResultUnknown() {
      return resultUnknown
    },
    isResultUnknownNew() {
      return resultUnknownNew
    },
    getBaseSnapshot() {
      return baseSnapshot
    },
    getBaseContext() {
      return baseContext
    },
    hasOpenForm() {
      return !!(elements.form && !elements.form.hidden)
    },
    getEditingId() {
      return baseSnapshot ? baseSnapshot.id : ''
    },
    getBaseRevision() {
      return baseSnapshot ? baseSnapshot.revision : 0
    },
    getServerSnapshot() {
      return serverSnapshot
    },
    getDraftSnapshot() {
      return draftSnapshot()
    },
    get current() {
      return current || serverSnapshot || null
    },
    getDirty() {
      return hasUnsavedChanges()
    },
  }
}
