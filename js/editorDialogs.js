/**
 * Диалоги редактора карты (этап 5В.2.2).
 *
 * Отдельный модуль без бизнес-логики: только разметка, фокус, клавиатура и
 * вызовы переданных обработчиков. Используется `editor.js`.
 */
import { escapeHtml } from './contract.js'
import { PLACEMENT_FIELD_LABELS } from './placementState.js?v=20261228c'

function formatValue(field, value, context) {
  if (field === 'target') {
    const v = value || {}
    if (!v.type || !v.id) return 'Не привязано'
    if (context && typeof context.targetLabel === 'function') {
      const label = context.targetLabel(v.type, v.id)
      if (label) return label
    }
    if (v.type === 'house') return 'Дача ' + v.id
    if (v.type === 'plot') return 'Участок ' + v.id
    return v.id
  }
  if (field === 'publicationStatus') {
    return value === 'published' ? 'Опубликована' : 'Черновик'
  }
  if (field === 'coords') {
    const v = value || {}
    if (v.x === null || v.x === undefined || v.y === null || v.y === undefined) return '—'
    return 'X ' + Number(v.x).toFixed(2) + ' · Y ' + Number(v.y).toFixed(2)
  }
  const text = String(value === undefined || value === null ? '' : value)
  return text ? text : '—'
}

function isTextConflictField(field) {
  return field === 'label' || field === 'title' || field === 'description'
}

function focusableIn(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return []
  const nodes = root.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  )
  const out = []
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (!node || node.disabled || node.hidden) continue
    out.push(node)
  }
  return out
}

let lastFocused = null
let keyHandler = null
let escapeHandler = null

export function closeModal(elements) {
  if (!elements || !elements.modal) return
  if (keyHandler) {
    elements.modal.removeEventListener('keydown', keyHandler)
    keyHandler = null
  }
  if (escapeHandler && typeof document !== 'undefined') {
    document.removeEventListener('keydown', escapeHandler)
    escapeHandler = null
  }
  elements.modal.hidden = true
  elements.modal.innerHTML = ''
  elements.modal.removeAttribute('role')
  elements.modal.removeAttribute('aria-modal')
  elements.modal.removeAttribute('aria-labelledby')
  if (lastFocused && typeof lastFocused.focus === 'function') {
    try {
      lastFocused.focus()
    } catch (e) {
      /* фокус мог исчезнуть вместе с элементом */
    }
  }
  lastFocused = null
}

export function isModalOpen(elements) {
  return !!(elements && elements.modal && !elements.modal.hidden)
}

function openModal(elements, html, options) {
  if (!elements || !elements.modal) return null
  const opts = options || {}
  if (typeof document !== 'undefined' && document.activeElement) {
    lastFocused = document.activeElement
  }
  elements.modal.innerHTML = html
  elements.modal.hidden = false
  elements.modal.setAttribute('role', 'dialog')
  elements.modal.setAttribute('aria-modal', 'true')
  if (opts.labelledBy) elements.modal.setAttribute('aria-labelledby', opts.labelledBy)

  const closeOnEscape = opts.closeOnEscape !== false
  escapeHandler = (event) => {
    if (event.key === 'Escape' && closeOnEscape) {
      event.preventDefault()
      if (typeof opts.onEscape === 'function') opts.onEscape()
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', escapeHandler)
  }

  keyHandler = (event) => {
    if (event.key !== 'Tab') return
    const items = focusableIn(elements.modal)
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
  elements.modal.addEventListener('keydown', keyHandler)

  if (typeof opts.onMount === 'function') opts.onMount(elements.modal)

  const items = focusableIn(elements.modal)
  const preferred = opts.initialFocus ? elements.modal.querySelector(opts.initialFocus) : null
  const target = preferred || items[0] || elements.modal.querySelector('.ng-modal-card')
  if (target && typeof target.focus === 'function') {
    try {
      target.focus()
    } catch (e) {
      /* фокус не критичен */
    }
  }
  return elements.modal
}

function bind(root, selector, eventName, handler) {
  const nodes = root.querySelectorAll(selector)
  for (let i = 0; i < nodes.length; i++) {
    nodes[i].addEventListener(eventName, handler)
  }
}

/** Диалог конфликта: объединение разных полей и выбор для конфликтующих. */
export function showConflictDialog(elements, model) {
  const analysis = model.analysis
  const choices = model.choices || {}
  const context = model.context || {}
  const rows = []

  for (const field of analysis.changedFields) {
    const label = PLACEMENT_FIELD_LABELS[field] || field
    const localValue = analysis.local ? analysis.local[field] : undefined
    const serverValue = analysis.server ? analysis.server[field] : undefined
    const isConflict = analysis.conflictFields.indexOf(field) !== -1
    const localText = formatValue(field, localValue, context)
    const serverText = formatValue(field, serverValue, context)
    const proposalText = formatValue(field, analysis.proposal[field], context)

    let choiceHtml = ''
    if (isConflict) {
      const current = choices[field]
      const mineChecked = current === 'mine'
      const theirsChecked = current === 'theirs'
      const inputValue =
        current && typeof current === 'object' && Object.prototype.hasOwnProperty.call(current, 'value')
          ? String(current.value)
          : localText === '—'
            ? ''
            : String(localValue === undefined || localValue === null ? '' : localValue)
      choiceHtml =
        '<div class="ng-conflict-choice">' +
        '<label><input type="radio" name="ng-conflict-' +
        escapeHtml(field) +
        '" value="mine"' +
        (mineChecked ? ' checked' : '') +
        ' /> Мой вариант</label>' +
        '<label><input type="radio" name="ng-conflict-' +
        escapeHtml(field) +
        '" value="theirs"' +
        (theirsChecked ? ' checked' : '') +
        ' /> Актуальный вариант</label>' +
        '</div>'
      if (isTextConflictField(field)) {
        choiceHtml +=
          '<label class="ng-conflict-input">Итоговое значение' +
          '<input type="text" data-conflict-input="' +
          escapeHtml(field) +
          '" value="' +
          escapeHtml(inputValue) +
          '" autocomplete="off" /></label>'
      }
    } else {
      choiceHtml =
        '<p class="ng-conflict-auto">Будет объединено автоматически: <b>' +
        escapeHtml(proposalText) +
        '</b></p>'
    }

    rows.push(
      '<div class="ng-conflict-row' +
        (isConflict ? ' is-conflict' : '') +
        '" data-field="' +
        escapeHtml(field) +
        '">' +
        '<div class="ng-conflict-field">' +
        escapeHtml(label) +
        '</div>' +
        '<div class="ng-conflict-values">' +
        '<div><span>Мои изменения:</span> <b>' +
        escapeHtml(localText) +
        '</b></div>' +
        '<div><span>Сейчас на сервере:</span> <b>' +
        escapeHtml(serverText) +
        '</b></div>' +
        '</div>' +
        choiceHtml +
        '</div>',
    )
  }

  const intro = analysis.hasConflicts
    ? 'Пока вы редактировали точку, другой редактор изменил некоторые сведения. Выберите, что сохранить для конфликтующих полей, или объедините изменения.'
    : 'Пока вы редактировали точку, другой редактор изменил другие сведения. Их можно объединить с вашими изменениями.'

  const html =
    '<div class="ng-modal-card" tabindex="-1">' +
    '<h3 id="ng-modal-title">Конфликт изменений</h3>' +
    '<p class="ng-modal-text">' +
    escapeHtml(intro) +
    '</p>' +
    '<div class="ng-conflict-list">' +
    rows.join('') +
    '</div>' +
    '<p class="ng-modal-hint" data-conflict-hint></p>' +
    '<div class="ng-modal-actions">' +
    '<button type="button" class="ng-btn ng-btn-primary" data-action="merge">Объединить изменения</button>' +
    '<button type="button" class="ng-btn" data-action="server">Загрузить актуальные данные</button>' +
    '<button type="button" class="ng-btn" data-action="cancel">Отмена</button>' +
    '</div>' +
    '</div>'

  return openModal(elements, html, {
    labelledBy: 'ng-modal-title',
    onEscape: () => model.onCancel && model.onCancel(),
    onMount: (modal) => {
      const mergeBtn = modal.querySelector('[data-action="merge"]')
      const hint = modal.querySelector('[data-conflict-hint]')

      function resolved(field) {
        const c = choices[field]
        if (c === 'mine' || c === 'theirs') return true
        return !!(c && typeof c === 'object' && Object.prototype.hasOwnProperty.call(c, 'value'))
      }

      function updateState() {
        const unresolved = analysis.conflictFields.filter((field) => !resolved(field))
        if (mergeBtn) mergeBtn.disabled = unresolved.length > 0
        if (hint) {
          hint.textContent = unresolved.length
            ? 'Пока выбор не сделан, сохранение конфликтующих изменений недоступно.'
            : 'Изменения можно объединить. После объединения проверьте результат и сохраните точку.'
        }
      }

      const radios = modal.querySelectorAll('input[type="radio"]')
      for (let i = 0; i < radios.length; i++) {
        radios[i].addEventListener('change', (event) => {
          const input = event.target
          const name = String(input.name || '')
          const field = name.replace(/^ng-conflict-/, '')
          if (!field) return
          choices[field] = input.value
          const textInput = modal.querySelector('[data-conflict-input="' + field + '"]')
          if (textInput) {
            const value =
              input.value === 'theirs'
                ? formatValue(field, analysis.server ? analysis.server[field] : undefined, context)
                : formatValue(field, analysis.local ? analysis.local[field] : undefined, context)
            textInput.value = value === '—' ? '' : value
          }
          updateState()
        })
      }

      const inputs = modal.querySelectorAll('[data-conflict-input]')
      for (let i = 0; i < inputs.length; i++) {
        inputs[i].addEventListener('input', (event) => {
          const input = event.target
          const field = String(input.getAttribute('data-conflict-input') || '')
          if (!field) return
          choices[field] = { value: input.value }
          const fieldRadios = modal.querySelectorAll('input[name="ng-conflict-' + field + '"]')
          for (let j = 0; j < fieldRadios.length; j++) fieldRadios[j].checked = false
          updateState()
        })
      }

      updateState()

      const merge = modal.querySelector('[data-action="merge"]')
      if (merge) merge.addEventListener('click', () => model.onMerge && model.onMerge(choices))
      const server = modal.querySelector('[data-action="server"]')
      if (server) server.addEventListener('click', () => model.onLoadServer && model.onLoadServer())
      const cancel = modal.querySelector('[data-action="cancel"]')
      if (cancel) cancel.addEventListener('click', () => model.onCancel && model.onCancel())
    },
  })
}

/** Диалог несохранённых изменений перед переходом. */
export function showUnsavedDialog(elements, model) {
  const html =
    '<div class="ng-modal-card" tabindex="-1">' +
    '<h3 id="ng-modal-title">Несохранённые изменения</h3>' +
    '<p class="ng-modal-text">Есть несохранённые изменения. Сохранить их перед переходом?</p>' +
    '<div class="ng-modal-actions">' +
    '<button type="button" class="ng-btn ng-btn-primary" data-action="save">Сохранить и перейти</button>' +
    '<button type="button" class="ng-btn" data-action="discard">Не сохранять и перейти</button>' +
    '<button type="button" class="ng-btn" data-action="cancel">Отмена</button>' +
    '</div>' +
    '</div>'

  return openModal(elements, html, {
    labelledBy: 'ng-modal-title',
    onEscape: () => model.onCancel && model.onCancel(),
    onMount: (modal) => {
      const save = modal.querySelector('[data-action="save"]')
      if (save) save.addEventListener('click', () => model.onSave && model.onSave())
      const discard = modal.querySelector('[data-action="discard"]')
      if (discard) discard.addEventListener('click', () => model.onDiscard && model.onDiscard())
      const cancel = modal.querySelector('[data-action="cancel"]')
      if (cancel) cancel.addEventListener('click', () => model.onCancel && model.onCancel())
    },
  })
}

/** Сообщение об удалении точки другим редактором. */
export function showDeletedDialog(elements, model) {
  const html =
    '<div class="ng-modal-card" tabindex="-1">' +
    '<h3 id="ng-modal-title">Точка удалена</h3>' +
    '<p class="ng-modal-text">Эта точка была удалена другим редактором. Ваши изменения не сохранены.</p>' +
    '<label class="ng-deleted-text">Сведения, которые вы ввели' +
    '<textarea readonly rows="6" data-deleted-text>' +
    escapeHtml(model.text || '') +
    '</textarea></label>' +
    '<div class="ng-modal-actions">' +
    '<button type="button" class="ng-btn" data-action="copy">Скопировать сведения</button>' +
    '<button type="button" class="ng-btn ng-btn-primary" data-action="close">Закрыть форму</button>' +
    '</div>' +
    '</div>'

  return openModal(elements, html, {
    labelledBy: 'ng-modal-title',
    closeOnEscape: false,
    onMount: (modal) => {
      const copy = modal.querySelector('[data-action="copy"]')
      if (copy) {
        copy.addEventListener('click', () => {
          const area = modal.querySelector('[data-deleted-text]')
          const text = area ? String(area.value || '') : String(model.text || '')
          const done = () => {
            copy.textContent = 'Сведения скопированы'
            copy.disabled = true
          }
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(() => {
              if (area && typeof area.select === 'function') area.select()
              try {
                if (typeof document !== 'undefined' && document.execCommand) document.execCommand('copy')
              } catch (e) {
                /* копирование не критично */
              }
              done()
            })
          } else {
            if (area && typeof area.select === 'function') area.select()
            try {
              if (typeof document !== 'undefined' && document.execCommand) document.execCommand('copy')
            } catch (e) {
              /* копирование не критично */
            }
            done()
          }
        })
      }
      const close = modal.querySelector('[data-action="close"]')
      if (close) close.addEventListener('click', () => model.onClose && model.onClose())
    },
  })
}

/** Сообщение об изменении подложки/версии слоя. */
export function showLayerStaleDialog(elements, model) {
  const canConfirm = !!model.canConfirm
  const html =
    '<div class="ng-modal-card" tabindex="-1">' +
    '<h3 id="ng-modal-title">Подложка карты изменилась</h3>' +
    '<p class="ng-modal-text">Во время редактирования изменилась подложка карты. Проверьте положение точки перед сохранением.</p>' +
    '<p class="ng-modal-hint">' +
    (canConfirm
      ? 'Если положение точки на новой подложке верное, подтвердите проверку и сохраните точку.'
      : 'Сначала обновите карту, затем проверьте положение точки.') +
    '</p>' +
    '<div class="ng-modal-actions">' +
    '<button type="button" class="ng-btn" data-action="refresh">Обновить карту</button>' +
    '<button type="button" class="ng-btn" data-action="reposition">Указать положение заново</button>' +
    '<button type="button" class="ng-btn ng-btn-primary" data-action="confirm"' +
    (canConfirm ? '' : ' disabled') +
    '>Положение проверено</button>' +
    '<button type="button" class="ng-btn" data-action="cancel">Понятно</button>' +
    '</div>' +
    '</div>'

  return openModal(elements, html, {
    labelledBy: 'ng-modal-title',
    onEscape: () => model.onCancel && model.onCancel(),
    onMount: (modal) => {
      const refresh = modal.querySelector('[data-action="refresh"]')
      if (refresh) refresh.addEventListener('click', () => model.onRefresh && model.onRefresh())
      const reposition = modal.querySelector('[data-action="reposition"]')
      if (reposition) reposition.addEventListener('click', () => model.onReposition && model.onReposition())
      const confirm = modal.querySelector('[data-action="confirm"]')
      if (confirm) confirm.addEventListener('click', () => model.onConfirm && model.onConfirm())
      const cancel = modal.querySelector('[data-action="cancel"]')
      if (cancel) cancel.addEventListener('click', () => model.onCancel && model.onCancel())
    },
  })
}

/** Диалог подтверждения удаления точки. */
export function showDeleteDialog(elements, model) {
  const info = model.info || {}
  const stale = !!model.stale
  const lines = []
  if (info.label) lines.push('<li>Точка: <b>' + escapeHtml(info.label) + '</b></li>')
  if (info.title) lines.push('<li>Название: <b>' + escapeHtml(info.title) + '</b></li>')
  if (info.layerTitle) lines.push('<li>Слой: <b>' + escapeHtml(info.layerTitle) + '</b></li>')
  if (info.targetText) lines.push('<li>Связанный объект: <b>' + escapeHtml(info.targetText) + '</b></li>')

  const html =
    '<div class="ng-modal-card" tabindex="-1">' +
    '<h3 id="ng-modal-title">Удалить точку с карты?</h3>' +
    '<p class="ng-modal-text">Точка будет удалена с выбранного слоя карты. Карточка дачи, участка и связанные с ними музейные сведения сохранятся.</p>' +
    (lines.length ? '<ul class="ng-delete-info">' + lines.join('') + '</ul>' : '') +
    (stale
      ? '<p class="ng-modal-warning">Сведения об этой точке изменились. Проверьте актуальные данные перед удалением.</p>'
      : '') +
    '<div class="ng-modal-actions">' +
    '<button type="button" class="ng-btn is-danger" data-action="delete"' +
    (stale ? ' disabled' : '') +
    '>Удалить точку</button>' +
    (stale ? '<button type="button" class="ng-btn" data-action="refresh">Обновить данные</button>' : '') +
    '<button type="button" class="ng-btn" data-action="cancel">Отмена</button>' +
    '</div>' +
    '</div>'

  return openModal(elements, html, {
    labelledBy: 'ng-modal-title',
    onEscape: () => model.onCancel && model.onCancel(),
    onMount: (modal) => {
      const del = modal.querySelector('[data-action="delete"]')
      if (del) del.addEventListener('click', () => model.onDelete && model.onDelete())
      const refresh = modal.querySelector('[data-action="refresh"]')
      if (refresh) refresh.addEventListener('click', () => model.onRefresh && model.onRefresh())
      const cancel = modal.querySelector('[data-action="cancel"]')
      if (cancel) cancel.addEventListener('click', () => model.onCancel && model.onCancel())
    },
  })
}

/** Постоянная плашка в панели редактора (неразрешённый конфликт, устаревшая подложка и т.п.). */
export function renderNotice(elements, model) {
  if (!elements || !elements.notice) return
  if (!model || !model.text) {
    elements.notice.hidden = true
    elements.notice.innerHTML = ''
    return
  }
  const actions = model.actions || []
  elements.notice.hidden = false
  elements.notice.className = 'ng-editor-notice' + (model.kind ? ' is-' + model.kind : '')
  elements.notice.innerHTML =
    '<div class="ng-editor-notice-text">' +
    escapeHtml(model.text) +
    '</div>' +
    (actions.length
      ? '<div class="ng-editor-notice-actions">' +
        actions
          .map(
            (action, index) =>
              '<button type="button" class="ng-btn" data-notice-action="' +
              index +
              '">' +
              escapeHtml(action.label) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '')
  const buttons = elements.notice.querySelectorAll('[data-notice-action]')
  for (let i = 0; i < buttons.length; i++) {
    buttons[i].addEventListener('click', () => {
      const index = Number(buttons[i].getAttribute('data-notice-action'))
      const action = actions[index]
      if (action && typeof action.onClick === 'function') action.onClick()
    })
  }
}
