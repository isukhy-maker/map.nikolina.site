/**
 * Настройки автономного модуля карты.
 *
 * Модуль живёт на GitHub Pages и не знает, где именно развернут сайт-музей,
 * поэтому адрес API задан здесь. Родительская страница может передать свой
 * адрес через postMessage (`init.apiUrl`) — он важнее значения по умолчанию.
 */

/** Версия модуля (видна в манифесте комплекта и в адресе скриптов). */
export const MODULE_VERSION = '20261228c'

/** Пространство имён сообщений между страницей `/map` и этим модулем. */
export const MESSAGE_NAMESPACE = 'nikolina-map'

/** Адрес контракта карты на сайте музея. */
export const DEFAULT_API_URL = 'https://nikolina.site/nikolina-houses-2/api/map/export'

/**
 * Локальный снимок данных (режим «snapshot», если API недоступен).
 * Путь считается от `js/config.js` → корень модуля (`../data.json`), поэтому
 * снимок находится рядом с модулем независимо от адреса страницы.
 */
export const SNAPSHOT_URL = new URL('../data.json', import.meta.url).href

/** Origin, сообщения от которых принимаются. */
export const PARENT_ORIGINS = ['https://nikolina.site', 'https://www.nikolina.site']

/** Сколько ждать данные от родительской страницы, прежде чем грузить самим. */
export const PARENT_WAIT_MS = 3000
