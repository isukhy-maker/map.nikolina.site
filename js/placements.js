/**
 * Слой размещений объектов музея на активной подложке.
 *
 * Кружки с номерами рисуются ПОВЕРХ SVG/PNG: сама подложка — это изображение,
 * а точки, подписи и карточки строит приложение. Координаты хранятся в единицах
 * схемы слоя и не зависят от масштаба и ширины экрана.
 *
 * В редакторском режиме маркеры перетаскиваются мышью (`draggable`), а клик
 * открывает карточку точки.
 */

import { clampToLayer, escapeHtml, toLatLngIn, toPointIn } from './contract.js'

/** Подпись в кружке: рабочая, иначе исходный номер, иначе точка. */
export function placementLabel(placement) {
  const label = String((placement && placement.label) || '').trim()
  if (label) return label
  const original = String((placement && placement.originalLabel) || '').trim()
  return original || '•'
}

/** Заголовок точки для подсказки и поиска. */
export function placementTitle(placement) {
  const title = String((placement && placement.title) || '').trim()
  if (title) return title
  const target = placement && placement.target
  if (target && target.title) return target.title
  return 'Точка ' + placementLabel(placement)
}

function tooltipHtml(placement) {
  const parts = ['<strong>' + escapeHtml(placementTitle(placement)) + '</strong>']
  const target = placement.target
  if (target && target.title) {
    parts.push(escapeHtml(target.title))
  } else {
    parts.push('<em>привязка не задана</em>')
  }
  const original = String(placement.originalLabel || '').trim()
  if (original && original !== String(placement.label || '').trim()) {
    parts.push('исходный номер: ' + escapeHtml(original))
  }
  return parts.join('<br>')
}

export function createPlacements(map, handlers) {
  const group = window.L.layerGroup()
  const markers = new Map()

  let layer = null
  let editor = false
  let visible = true

  function clear() {
    markers.forEach((marker) => group.removeLayer(marker))
    markers.clear()
  }

  /**
   * Перерисовать точки слоя.
   * `options.editor` включает перетаскивание и показ черновиков.
   */
  function render(placements, nextLayer, options) {
    clear()
    layer = nextLayer || null
    editor = !!(options && options.editor)
    if (!layer) return

    for (const placement of placements || []) {
      const marker = window.L.marker(toLatLngIn(placement.point, layer), {
        keyboard: true,
        riseOnHover: true,
        draggable: editor,
        title: placementTitle(placement),
        icon: window.L.divIcon({
          className: 'ng-point',
          html: '<span class="ng-point-dot">' + escapeHtml(placementLabel(placement)) + '</span>',
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
      })

      marker.on('click', () => handlers.onPointClick(placement))

      if (editor) {
        marker.on('dragend', () => {
          const point = clampToLayer(toPointIn(marker.getLatLng(), layer), layer)
          handlers.onPointMoved(placement, point)
        })
      }

      marker.bindTooltip(tooltipHtml(placement), {
        direction: 'top',
        offset: [0, -18],
        className: 'ng-tooltip',
      })

      marker.addTo(group)
      markers.set(placement.id, marker)
    }

    if (visible && !map.hasLayer(group)) group.addTo(map)
  }

  /** Показать/скрыть слой точек. */
  function setVisible(nextVisible) {
    visible = !!nextVisible
    if (visible && !map.hasLayer(group)) group.addTo(map)
    if (!visible && map.hasLayer(group)) map.removeLayer(group)
  }

  /**
   * Обновить оформление: видимость, выбранная точка, связанные, черновики.
   * `state.visiblePlacementIds` — что вообще можно показывать этому зрителю.
   */
  function apply(state) {
    const visibleIds = state.visiblePlacementIds || new Set()
    const relatedIds = state.relatedPlacementIds || new Set()

    markers.forEach((marker, placementId) => {
      const element = marker.getElement()
      const dot = element ? element.querySelector('.ng-point-dot') : null
      const placement = (state.placementsById && state.placementsById.get(placementId)) || null
      const show = visibleIds.has(placementId)

      if (element) element.style.display = show ? '' : 'none'
      if (!dot || !placement) return

      const classes = ['ng-point-dot']
      if (placement.target) classes.push('is-linked')
      else classes.push('is-free')
      if (placement.publicationStatus !== 'published') classes.push('is-draft')
      if (state.selectedPlacementId === placementId) classes.push('is-selected')
      if (relatedIds.has(placementId)) classes.push('is-related')
      if (state.dimNonLinked && !placement.target) classes.push('is-dim')
      dot.className = classes.join(' ')
    })
  }

  /** Приблизить точку. */
  function focus(placement) {
    if (!placement || !layer) return
    const zoom = Math.min(Math.max(map.getZoom(), 0.5), 1.25)
    map.setView(toLatLngIn(placement.point, layer), zoom)
  }

  /** Маркер точки (для подсветки после сохранения). */
  function getMarker(placementId) {
    return markers.get(placementId) || null
  }

  return { render, apply, focus, setVisible, getMarker, group }
}
