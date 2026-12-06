/**
 * Инициализация Leaflet в режиме `CRS.Simple`.
 *
 * Подложка берётся из каталога `data/plans.js` (см. `plans.js`), поэтому замена
 * изображения не требует правки кода. У каждого слоя своя рамка: границы карты
 * и стартовый вид считаются по `bounds`/`view` слоя, а точка контракта `[x, y]`
 * переводится в `[−y, x]` (см. `contract.js`).
 */

import { layerBoundsLatLng, layerViewBounds } from './contract.js'
import { planImageUrl } from './plans.js'

export function createMap(container) {
  if (!window.L) {
    throw new Error('библиотека Leaflet не загрузилась (vendor/leaflet.js)')
  }

  const map = window.L.map(container, {
    crs: window.L.CRS.Simple,
    minZoom: -2,
    maxZoom: 2,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 90,
    attributionControl: false,
    zoomControl: false,
    preferCanvas: true,
    maxBoundsViscosity: 0.8,
  })

  // слева сверху: справа сверху открывается карточка и перекрыла бы кнопки
  window.L.control.zoom({ position: 'topleft' }).addTo(map)

  // Внутри страницы /map колесо должно прокручивать страницу, а не зумить карту:
  // зум колесом включается кликом по карте и выключается, когда курсор ушёл.
  if (document.documentElement.classList.contains('is-embedded')) {
    map.scrollWheelZoom.disable()
    map.on('click', () => map.scrollWheelZoom.enable())
    map.on('mouseout', () => map.scrollWheelZoom.disable())
  }

  // пересчёт размеров после изменения контейнера (мобильная панель, поворот экрана)
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(container)
  }
  window.addEventListener('resize', () => map.invalidateSize())

  const api = { map, basemap: null, basemapPlan: null }

  // Кнопка «Сбросить вид»: возвращает стартовый кадр текущего слоя —
  // у архивных листов это `view` из каталога, у современной схемы — весь лист.
  const ResetControl = window.L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const box = window.L.DomUtil.create('div', 'leaflet-bar ng-reset-control')
      const link = window.L.DomUtil.create('a', '', box)
      link.href = '#'
      link.title = 'Сбросить вид к начальному кадру слоя'
      link.setAttribute('role', 'button')
      link.setAttribute('aria-label', 'Сбросить вид')
      link.innerHTML = '&#8634;'
      window.L.DomEvent.on(link, 'click', (event) => {
        window.L.DomEvent.preventDefault(event)
        window.L.DomEvent.stopPropagation(event)
        fitPlan(api, api.basemapPlan)
      })
      return box
    },
  })
  new ResetControl().addTo(map)

  return api
}

/**
 * Поставить подложку из каталога. Старое изображение снимается.
 * Работает и с PNG/JPEG, и с SVG: Leaflet кладёт изображение в `<img>`,
 * браузер сам масштабирует вектор под размеры схемы.
 */
export function setBasemap(mapApi, plan) {
  if (!mapApi) return null

  if (mapApi.basemap) {
    mapApi.map.removeLayer(mapApi.basemap)
    mapApi.basemap = null
  }
  mapApi.basemapPlan = plan || null

  const url = planImageUrl(plan)
  if (!url) return null

  const overlay = window.L.imageOverlay(url, layerBoundsLatLng(plan), {
    className: 'ng-plan-image' + (plan.format === 'svg' ? ' is-vector' : ''),
    interactive: false,
    opacity: plan.opacity != null ? Number(plan.opacity) : 1,
    alt: plan.title || 'Условная схема поселка',
  })

  overlay.addTo(mapApi.map)
  mapApi.basemap = overlay
  return overlay
}

/** Показать слой целиком (или его `view`) и ограничить прокрутку его рамкой. */
export function fitPlan(mapApi, plan) {
  if (!mapApi || !plan) return
  mapApi.map.fitBounds(layerViewBounds(plan))
  mapApi.map.setMaxBounds(window.L.latLngBounds(layerBoundsLatLng(plan)).pad(0.2))
}
