/**
 * Панели управления: слои, подложки, периоды, фильтр семьи, легенда, поиск.
 * Панели строятся обычным DOM — без фреймворков, чтобы модуль оставался статическим.
 */

import { escapeHtml } from './contract.js'

const LAYER_DEFS = [
  { id: 'houses', label: 'Дома' },
  { id: 'land', label: 'Земля' },
  { id: 'events', label: 'События' },
  { id: 'families', label: 'Семьи' },
  { id: 'historical', label: 'Исторические места', hint: 'Сведения об исторических местах уточняются.' },
  { id: 'lost', label: 'Утраченные здания', hint: 'Сведения об утраченных зданиях уточняются.' },
]

export function renderLayers(container, layers, onChange, extra) {
  container.innerHTML = ''
  for (const def of LAYER_DEFS) {
    const label = document.createElement('label')
    label.className = 'ng-check'

    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = !!layers[def.id]
    input.addEventListener('change', () => {
      layers[def.id] = input.checked
      onChange()
    })

    label.appendChild(input)
    label.appendChild(document.createTextNode(def.label))
    container.appendChild(label)
  }

  // дополнительные слои, которые описывает каталог подложек (например, GeoJSON)
  for (const def of extra || []) {
    const label = document.createElement('label')
    label.className = 'ng-check'

    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = !!def.checked
    input.addEventListener('change', () => def.onChange(input.checked))

    label.appendChild(input)
    label.appendChild(document.createTextNode(def.label))
    container.appendChild(label)
  }
}

export function updateLayersHint(hint, layers) {
  const lines = []
  if (layers.events) lines.push('События подсвечивают дома с историческими событиями.')
  if (layers.families) lines.push('Дачи без связей с семьями приглушаются.')
  if (layers.historical) lines.push('Сведения об исторических местах уточняются.')
  if (layers.lost) lines.push('Сведения об утраченных зданиях уточняются.')
  hint.innerHTML = lines.map((line) => escapeHtml(line)).join('<br>')
  hint.hidden = lines.length === 0
}

export function renderPeriods(container, periods, activeId, onChange) {
  container.innerHTML = ''
  for (const period of periods) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'ng-chip' + (period.id === activeId ? ' is-active' : '')
    button.textContent = period.label
    button.addEventListener('click', () => onChange(period.id))
    container.appendChild(button)
  }
}

export function renderFamilies(select, families, activeId, onChange) {
  select.innerHTML = ''

  const all = document.createElement('option')
  all.value = ''
  all.textContent = 'Все семьи'
  select.appendChild(all)

  const sorted = families
    .slice()
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'))

  for (const family of sorted) {
    const option = document.createElement('option')
    option.value = family.id
    option.textContent = family.name || 'Семья без названия'
    select.appendChild(option)
  }

  select.value = activeId || ''
  select.onchange = () => onChange(select.value)
}

/**
 * Легенда. `options.base === false` — на современной схеме нет геометрии
 * прежней карты, поэтому остаются только обозначения точек.
 */
export function renderLegend(container, options) {
  const settings = options || {}
  const base = settings.base !== false

  const baseItems = [
    { color: '#3f5144', text: 'Дача с историей' },
    { color: '#8fa08f', text: 'Данные уточняются (пунктир)' },
    { color: '#7a6a2f', text: 'Дом с событием' },
    { color: '#115142', ring: true, text: 'Связанная семья' },
    { line: true, text: 'Разделение участка' },
  ]
  const pointItems = [
    { color: '#115142', point: true, text: 'Точка схемы с объектом' },
    { color: '#b9b2a1', point: true, text: 'Свободная точка (заготовка)' },
  ]

  const items = base ? baseItems.concat(pointItems) : pointItems

  container.innerHTML = items
    .map((item) => {
      let swatch = ''
      if (item.line) swatch = '<span class="ng-swatch is-line"></span>'
      else if (item.point) swatch = '<span class="ng-swatch is-point" style="border-color:' + item.color + '"></span>'
      else {
        swatch =
          '<span class="ng-swatch" style="background:' +
          item.color +
          (item.ring ? ';box-shadow:0 0 0 2px #d9912a' : '') +
          '"></span>'
      }
      return '<li>' + swatch + '<span>' + escapeHtml(item.text) + '</span></li>'
    })
    .join('')
}

/**
 * Переключатель подложек.
 *
 * На виду — только основная подложка (современная схема). Остальные
 * масштабируемые подложки (`active`/`test`) убраны под кнопку «Дополнительно».
 * Архивные оригиналы и слои в подготовке показываются отдельными списками:
 * первые — ссылками для сверки, вторые — только редактору.
 */

/** Раскрыт ли блок «Дополнительно» — состояние переживает перерисовку панели. */
let extraOpen = false

/** Склонение числительного: 1 подложка, 2 подложки, 5 подложек. */
function plural(count, one, few, many) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

/** Кнопка одной подложки в панели «Подложка». */
function basemapButton(plan, activeId, onSelect) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'ng-basemap' + (plan.id === activeId ? ' is-active' : '')

  const title = document.createElement('strong')
  title.textContent = plan.title || plan.id
  button.appendChild(title)

  const meta = document.createElement('span')
  meta.textContent = [
    plan.year,
    plan.format ? String(plan.format).toUpperCase() : '',
    plan.status === 'test' ? 'проверочный' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  if (meta.textContent) button.appendChild(meta)

  button.addEventListener('click', () => onSelect(plan.id))
  return button
}

export function renderBasemaps(container, plans, activeId, onSelect, options) {
  container.innerHTML = ''
  const settings = options || {}

  const usable = (plans || []).filter(
    (plan) => plan.status === 'active' || (settings.editor && plan.status === 'test'),
  )
  const archived = (plans || []).filter((plan) => plan.status === 'archive')
  const preparation = (plans || []).filter((plan) => plan.status === 'preparation')

  // На виду — только основная подложка (современная схема). Остальные
  // масштабируемые подложки убраны под кнопку «Дополнительно».
  const primary = usable.filter((plan) => plan.default || plan.kind === 'modern')
  const extra = usable.filter((plan) => primary.indexOf(plan) === -1)

  for (const plan of primary) {
    container.appendChild(basemapButton(plan, activeId, onSelect))
  }

  if (extra.length) {
    const details = document.createElement('details')
    details.className = 'ng-basemap-more'

    // заголовок оформлен как кнопка подложки — его видно сразу
    const summary = document.createElement('summary')
    summary.className = 'ng-basemap ng-basemap-toggle'

    const summaryTitle = document.createElement('strong')
    summaryTitle.textContent = 'Дополнительно'
    summary.appendChild(summaryTitle)

    const summaryMeta = document.createElement('span')
    summaryMeta.textContent =
      'ещё ' + extra.length + ' ' + plural(extra.length, 'подложка', 'подложки', 'подложек')
    summary.appendChild(summaryMeta)

    details.appendChild(summary)

    const hasActiveExtra = extra.some((plan) => plan.id === activeId)
    details.open = hasActiveExtra || extraOpen
    details.addEventListener('toggle', () => {
      extraOpen = details.open
    })

    for (const plan of extra) {
      details.appendChild(basemapButton(plan, activeId, onSelect))
    }

    container.appendChild(details)
  }

  // сведения об источнике выбранного слоя: название, масштаб и полноразмерный оригинал
  const activePlan = (plans || []).find((plan) => plan.id === activeId)
  const sourceDocument = activePlan && activePlan.sourceDocument
  if (sourceDocument && sourceDocument.url) {
    const block = document.createElement('div')
    block.className = 'ng-basemap-archive ng-basemap-source'

    const heading = document.createElement('h3')
    heading.textContent = 'Об источнике'
    block.appendChild(heading)

    if (sourceDocument.title) {
      const title = document.createElement('p')
      title.className = 'ng-source-title'
      title.textContent = sourceDocument.title
      block.appendChild(title)
    }

    if (activePlan.attribution) {
      const meta = document.createElement('p')
      meta.className = 'ng-hint'
      meta.textContent = activePlan.attribution
      block.appendChild(meta)
    }

    const link = document.createElement('a')
    link.className = 'ng-basemap-original'
    link.href = sourceDocument.url
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = 'Полноразмерный оригинал (JPEG)'
    block.appendChild(link)

    container.appendChild(block)
  }

  if (settings.editor && preparation.length) {
    const block = document.createElement('div')
    block.className = 'ng-basemap-archive'

    const heading = document.createElement('h3')
    heading.textContent = 'Готовятся к подключению'
    block.appendChild(heading)

    const hint = document.createElement('p')
    hint.className = 'ng-hint'
    hint.textContent = 'Слои заведены в реестре; подложка станет доступна после калибровки.'
    block.appendChild(hint)

    for (const plan of preparation) {
      const row = document.createElement('div')
      row.className = 'ng-basemap-original'
      row.textContent = plan.title + (plan.year ? ' · ' + plan.year : '')
      block.appendChild(row)
    }

    container.appendChild(block)
  }

  if (!archived.length) return

  const block = document.createElement('div')
  block.className = 'ng-basemap-archive'

  const heading = document.createElement('h3')
  heading.textContent = 'Архивные оригиналы'
  block.appendChild(heading)

  const hint = document.createElement('p')
  hint.className = 'ng-hint'
  hint.textContent =
    'Хранятся для сверки и не подставляются как подложка, пока не откалиброваны по опорным точкам.'
  block.appendChild(hint)

  for (const plan of archived) {
    const link = document.createElement('a')
    link.className = 'ng-basemap-original'
    link.href = plan.image
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = plan.title + (plan.width ? ' · ' + plan.width + '×' + plan.height : '')
    block.appendChild(link)
  }

  container.appendChild(block)
}

/**
 * Результаты поиска.
 * `items` — массив `{ id, number, title, onMap, onPick }` (точки схемы и дачи).
 */
export function renderSearchResults(container, items) {
  container.innerHTML = ''

  if (!items.length) {
    const empty = document.createElement('p')
    empty.className = 'ng-empty'
    empty.textContent = 'Ничего не найдено.'
    container.appendChild(empty)
    container.hidden = false
    return
  }

  for (const item of items) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'ng-result'
    button.innerHTML =
      '<strong>' +
      escapeHtml(item.number || '') +
      '</strong><span>' +
      escapeHtml(item.title || '') +
      '</span>' +
      (item.onMap ? '' : '<em>не на карте</em>')
    button.addEventListener('click', () => item.onPick())
    container.appendChild(button)
  }

  container.hidden = false
}
