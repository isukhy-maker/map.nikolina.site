/**
 * Панель редактора привязок.
 *
 * Редактор видит заготовки точек и объекты, ещё не размеченные на современной
 * схеме, открывает карточку точки, меняет номер/название/описание, привязывает
 * объект музея, переносит точку и снимает привязку.
 *
 * Панель НЕ сохраняет данные сама: она собирает payload и отдаёт его в `main.js`,
 * который передаёт сообщение родительской странице Chatium (`placement-save`).
 * Запись выполняет авторизованная часть Chatium — модуль остаётся статическим.
 */

import { escapeHtml } from './contract.js'
import { placementLabel, placementTitle } from './placements.js'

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
  /** 5В.2.1Д: в форме есть несохранённые правки — не затираем их при обновлении контракта. */
  let dirty = false

  function setStatus(text, kind) {
    if (!elements.status) return
    if (!text) {
      elements.status.hidden = true
      elements.status.textContent = ''
      return
    }
    elements.status.hidden = false
    elements.status.className = 'ng-editor-status' + (kind ? ' is-' + kind : '')
    elements.status.textContent = text
  }

  function setBusy(nextBusy) {
    busy = !!nextBusy
    const buttons = elements.root ? elements.root.querySelectorAll('button') : []
    buttons.forEach((button) => {
      button.disabled = busy
    })
  }

  function setEnabled(nextEnabled) {
    enabled = !!nextEnabled
    if (elements.root) elements.root.hidden = !enabled
    if (!enabled) clear()
  }

  function setContext(context) {
    layer = (context && context.layer) || null
    houses = (context && context.houses) || []
    plots = (context && context.plots) || []
    canPublish = !!(context && context.canPublish)
    if (elements.published) {
      elements.published.disabled = !canPublish
      elements.published.parentElement.hidden = !canPublish
    }
    if (elements.hint && layer) {
      elements.hint.textContent =
        'Слой «' + (layer.title || layer.id) + '» · ' + (layer.attribution || 'условная схема') +
        '. Черновики и заготовки видны только редакторам.'
    }
  }

  /** Подпись дачи в списке: номер, иначе участок, иначе метка прежней карты. */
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

    elements.target.innerHTML = parts.join('')
  }

  function fillForm(placement) {
    if (!elements.form) return
    if (!placement || !current || current.id !== placement.id) dirty = false
    // 5В.2.1Д: при обновлении данных (например, после конфликта сохранения)
    // сохраняем введённые редактором тексты, привязку и галочку публикации.
    const keepValues = !!placement && !!current && current.id === placement.id && dirty
    const keepTarget = keepValues && elements.target ? elements.target.value : ''
    const keepPublished = keepValues && elements.published ? elements.published.checked : false
    current = placement || null
    pendingPoint = placement ? [placement.point[0], placement.point[1]] : pendingPoint

    elements.form.hidden = false
    if (elements.formTitle) {
      elements.formTitle.textContent = placement
        ? 'Точка ' + placementLabel(placement) + (placement.sourcePointId ? ' · исходная точка' : ' · добавлена редактором')
        : 'Новая точка'
    }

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
      ? keepTarget
      : placement && placement.targetType && placement.targetId
        ? placement.targetType + ':' + placement.targetId
        : ''
    renderTargets(targetValue)

    if (elements.published) {
      elements.published.checked = keepValues ? keepPublished : !!placement && placement.publicationStatus === 'published'
    }

    if (elements.deleteBtn) elements.deleteBtn.hidden = !placement
    if (elements.unlinkBtn) elements.unlinkBtn.hidden = !placement || !targetValue
    if (elements.moveBtn) elements.moveBtn.hidden = !placement
  }

  function clear() {
    current = null
    pendingPoint = null
    dirty = false
    if (elements.form) elements.form.hidden = true
    setStatus('')
  }

  function select(placement) {
    if (!enabled) return
    fillForm(placement)
  }

  /** Начать добавление точки: `point` уже выбран щелчком по карте. */
  function startAdd(point) {
    if (!enabled) return
    current = null
    dirty = false
    pendingPoint = [point[0], point[1]]
    fillForm(null)
    setStatus('Новая точка: заполните номер, название и привязку.', 'info')
  }

  /** Начать перенос: следующее сообщение о клике по карте задаст новое место. */
  function startMove(placement) {
    if (!enabled || !placement) return
    current = placement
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
    if (!layer || !pendingPoint) return null
    const targetValue = elements.target ? elements.target.value : ''
    const parts = targetValue ? targetValue.split(':') : []
    return {
      id: current ? current.id : '',
      layerId: layer.id,
      coordinateSpaceId: layer.spaceId || (layer.coordinateSpace && layer.coordinateSpace.id) || '',
      // 5В.2Д: контекст формы — сервер отклонит сохранение, если версия слоя изменилась
      activeVersionId: layer.activeVersionId || (layer.image && layer.image.version) || '',
      layerRevision: layer.configRevision != null ? Number(layer.configRevision) : null,
      x: pendingPoint[0],
      y: pendingPoint[1],
      sourcePointId: current ? current.sourcePointId || '' : '',
      originalLabel: current ? current.originalLabel || '' : '',
      label: elements.label ? elements.label.value.trim() : '',
      title: elements.title ? elements.title.value.trim() : '',
      description: elements.description ? elements.description.value.trim() : '',
      targetType: parts.length === 2 ? parts[0] : '',
      targetId: parts.length === 2 ? parts[1] : '',
      publicationStatus: elements.published && elements.published.checked ? 'published' : 'draft',
      revision: current ? Number(current.revision) || 0 : 0,
    }
  }

  /* ---------------- обработчики панели ---------------- */

  if (elements.importBtn) {
    elements.importBtn.addEventListener('click', () => handlers.onImport())
  }
  if (elements.refreshBtn) {
    elements.refreshBtn.addEventListener('click', () => handlers.onRefresh())
  }
  if (elements.addBtn) {
    elements.addBtn.addEventListener('click', () => {
      setStatus('Щёлкните по карте место новой точки.', 'info')
      handlers.onAddPoint()
    })
  }
  if (elements.form) {
    elements.form.addEventListener('input', () => {
      dirty = true
    })
    elements.form.addEventListener('change', () => {
      dirty = true
    })
    elements.form.addEventListener('submit', (event) => {
      event.preventDefault()
      if (busy) return
      const data = payload()
      if (!data) return
      if (!data.label && !data.title) {
        setStatus('Укажите номер в кружке или название точки.', 'error')
        return
      }
      handlers.onSave(data)
    })
  }
  if (elements.cancelBtn) {
    elements.cancelBtn.addEventListener('click', () => {
      clear()
      handlers.onCancel()
    })
  }
  if (elements.deleteBtn) {
    elements.deleteBtn.addEventListener('click', () => {
      if (!current) return
      if (!window.confirm('Удалить точку ' + placementLabel(current) + '? Музейная запись останется в каталоге.')) return
      handlers.onDelete(current.id)
    })
  }
  if (elements.unlinkBtn) {
    elements.unlinkBtn.addEventListener('click', () => {
      if (!current) return
      if (elements.target) elements.target.value = ''
      const data = payload()
      if (data) handlers.onSave(data)
    })
  }
  if (elements.moveBtn) {
    elements.moveBtn.addEventListener('click', () => {
      if (current) startMove(current)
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
    clear,
    markSaved() {
      dirty = false
    },
    get current() {
      return current
    },
  }
}
