/**
 * КАТАЛОГ ПОДЛОЖЕК — СГЕНЕРИРОВАННЫЙ ФАЙЛ.
 *
 * Источник правды — `shared/mapLayers.ts` в воркспейсе музея. Файл перезаписывается
 * при публикации модуля (`api/map/push-app.ts`), поэтому править его вручную
 * бессмысленно: правьте реестр слоёв и публикуйте модуль заново.
 */

export const plansCatalog = {
  "format": "nikolina-map-plans",
  "version": 2,
  "spaces": {
    "nikolina-modern-scheme-v1": {
      "id": "nikolina-modern-scheme-v1",
      "crs": "simple",
      "unit": "px",
      "origin": "top-left",
      "width": 1452.00726,
      "height": 559
    },
    "simple-1123x793": {
      "id": "simple-1123x793",
      "crs": "simple",
      "unit": "px",
      "origin": "top-left",
      "width": 1123,
      "height": 793
    },
    "test-frame-800x400": {
      "id": "test-frame-800x400",
      "crs": "simple",
      "unit": "px",
      "origin": "top-left",
      "width": 800,
      "height": 400
    },
    "scan-1914x2685": {
      "id": "scan-1914x2685",
      "crs": "scan",
      "unit": "px",
      "origin": "top-left",
      "width": 1914,
      "height": 2685
    },
    "scan-1918x2854": {
      "id": "scan-1918x2854",
      "crs": "scan",
      "unit": "px",
      "origin": "top-left",
      "width": 1918,
      "height": 2854
    },
    "scan-4000x3000": {
      "id": "scan-4000x3000",
      "crs": "scan",
      "unit": "px",
      "origin": "top-left",
      "width": 4000,
      "height": 3000
    },
    "scan-1975x2646": {
      "id": "scan-1975x2646",
      "crs": "scan",
      "unit": "px",
      "origin": "top-left",
      "width": 1975,
      "height": 2646
    },
    "scan-1869x2438": {
      "id": "scan-1869x2438",
      "crs": "scan",
      "unit": "px",
      "origin": "top-left",
      "width": 1869,
      "height": 2438
    }
  },
  "defaultPlanId": "modern-scheme",
  "plans": [
    {
      "id": "modern-scheme",
      "title": "Современная схема",
      "kind": "modern",
      "year": "2025",
      "pairId": "",
      "image": "./plans/nikolina-modern.svg",
      "format": "svg",
      "width": 1452.00726,
      "height": 559,
      "bounds": {
        "x": 0,
        "y": 0,
        "width": 1452.00726,
        "height": 559
      },
      "view": null,
      "crs": "simple",
      "spaceId": "nikolina-modern-scheme-v1",
      "version": "1",
      "status": "active",
      "default": true,
      "attribution": "Условная схема · без геопривязки",
      "sourceDocument": {
        "title": "Схема 1. Современная схема поселка (собрана из scheme-1.pdf)",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": false,
        "confirmed": true,
        "note": ""
      },
      "layers": []
    },
    {
      "id": "base",
      "title": "Прежняя карта",
      "kind": "base",
      "year": "1925—2025",
      "pairId": "",
      "image": "https://slt.cdn-chatium.io/get/image_msk_DUxpfkG14b.1123x793.png",
      "format": "png",
      "width": 1123,
      "height": 793,
      "bounds": {
        "x": 0,
        "y": 0,
        "width": 1123,
        "height": 793
      },
      "view": {
        "x": 0,
        "y": 200,
        "width": 1123,
        "height": 440
      },
      "crs": "simple",
      "spaceId": "simple-1123x793",
      "version": "1",
      "status": "active",
      "default": false,
      "attribution": "Условная схема поселка — не географическая карта",
      "sourceDocument": null,
      "calibration": {
        "required": false,
        "confirmed": true,
        "note": ""
      },
      "layers": [
        {
          "id": "plots-vector",
          "title": "Участки (GeoJSON)",
          "type": "geojson",
          "module": "./data/layers/plots.js",
          "url": "",
          "color": "#508b79",
          "weight": 1,
          "fillOpacity": 0.12,
          "default": false
        }
      ]
    },
    {
      "id": "scheme-vector",
      "title": "Векторная схема участков (SVG)",
      "kind": "reconstructed",
      "year": "2025",
      "pairId": "",
      "image": "./plans/scheme-vector.svg",
      "format": "svg",
      "width": 1123,
      "height": 793,
      "bounds": {
        "x": 0,
        "y": 0,
        "width": 1123,
        "height": 793
      },
      "view": {
        "x": 0,
        "y": 200,
        "width": 1123,
        "height": 440
      },
      "crs": "simple",
      "spaceId": "simple-1123x793",
      "version": "1",
      "status": "active",
      "default": false,
      "attribution": "Векторная подложка, построенная из контуров участков",
      "sourceDocument": null,
      "calibration": {
        "required": false,
        "confirmed": true,
        "note": ""
      },
      "layers": []
    },
    {
      "id": "test-frame",
      "title": "Тестовый слой (рамка 800 × 400)",
      "kind": "test",
      "year": "",
      "pairId": "",
      "image": "./plans/test-frame.svg",
      "format": "svg",
      "width": 800,
      "height": 400,
      "bounds": {
        "x": 0,
        "y": 0,
        "width": 800,
        "height": 400
      },
      "view": null,
      "crs": "simple",
      "spaceId": "test-frame-800x400",
      "version": "1",
      "status": "test",
      "default": false,
      "attribution": "Проверочный слой: независимая координатная рамка",
      "sourceDocument": null,
      "calibration": {
        "required": false,
        "confirmed": true,
        "note": ""
      },
      "layers": []
    },
    {
      "id": "archive-1925",
      "title": "Первый план разделения общинной земли на участки (1925—1928)",
      "kind": "archive",
      "year": "1925—1928",
      "pairId": "1925",
      "image": "https://slt.cdn-chatium.io/get/image_msk_CiRpWXXzAo.1914x2685.jpeg",
      "format": "jpeg",
      "width": 1914,
      "height": 2685,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-1914x2685",
      "version": "1",
      "status": "archive",
      "default": false,
      "attribution": "Схема 1. Масштаб 1:2400",
      "sourceDocument": {
        "title": "Первый план разделения общинной земли на участки (1925—1928)",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "скан развёрнут на 90°, требуется привязка по опорным точкам"
      },
      "layers": []
    },
    {
      "id": "archive-ranis",
      "title": "Дачно-строительный кооператив «РАНИС» — Николина гора",
      "kind": "archive",
      "year": "1920-е",
      "pairId": "ranis",
      "image": "https://slt.cdn-chatium.io/get/image_msk_iggSNAjnDd.1918x2854.jpeg",
      "format": "jpeg",
      "width": 1918,
      "height": 2854,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-1918x2854",
      "version": "1",
      "status": "archive",
      "default": false,
      "attribution": "Схема 2. Экспликация участков, масштаб 1:4000",
      "sourceDocument": {
        "title": "Дачно-строительный кооператив «РАНИС» — Николина гора",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "скан развёрнут на 90°, требуется привязка по опорным точкам"
      },
      "layers": []
    },
    {
      "id": "archive-dsk-2500",
      "title": "План земельного участка Д.С.К. «Работники науки и искусства» (1:2500)",
      "kind": "archive",
      "year": "",
      "pairId": "dsk",
      "image": "https://slt.cdn-chatium.io/get/image_msk_GCket6c56m.4000x3000.jpeg",
      "format": "jpeg",
      "width": 4000,
      "height": 3000,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-4000x3000",
      "version": "1",
      "status": "archive",
      "default": false,
      "attribution": "Фотография планшета с планом и экспликацией",
      "sourceDocument": {
        "title": "План земельного участка Д.С.К. «Работники науки и искусства» (1:2500)",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "фотография планшета под углом, требуется перспективная привязка"
      },
      "layers": []
    },
    {
      "id": "archive-water-2000",
      "title": "План водопроводных трасс ДСК «РАНИС» (1:2000)",
      "kind": "archive",
      "year": "",
      "pairId": "water",
      "image": "https://slt.cdn-chatium.io/get/image_msk_lv452RSGAh.4000x3000.jpeg",
      "format": "jpeg",
      "width": 4000,
      "height": 3000,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-4000x3000",
      "version": "1",
      "status": "archive",
      "default": false,
      "attribution": "Фотография планшета, М-1:2000",
      "sourceDocument": {
        "title": "План водопроводных трасс ДСК «РАНИС» (1:2000)",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "фотография планшета под углом, требуется перспективная привязка"
      },
      "layers": []
    },
    {
      "id": "archive-guide-1",
      "title": "Схема-указатель «Николина Гора», лист 1",
      "kind": "archive",
      "year": "",
      "pairId": "guide",
      "image": "https://slt.cdn-chatium.io/get/image_msk_wBjOG4juFM.1975x2646.jpeg",
      "format": "jpeg",
      "width": 1975,
      "height": 2646,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-1975x2646",
      "version": "1",
      "status": "archive",
      "default": false,
      "attribution": "Современная схема-указатель (проспект Шмидта, аллеи, просеки)",
      "sourceDocument": {
        "title": "Схема-указатель «Николина Гора», лист 1",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "схема без координатной сетки, привязка не выполнена"
      },
      "layers": []
    },
    {
      "id": "archive-guide-2",
      "title": "Схема-указатель «Николина Гора», лист 2",
      "kind": "archive",
      "year": "",
      "pairId": "guide",
      "image": "https://slt.cdn-chatium.io/get/image_msk_u3Gtwpksw8.1869x2438.jpeg",
      "format": "jpeg",
      "width": 1869,
      "height": 2438,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-1869x2438",
      "version": "1",
      "status": "archive",
      "default": false,
      "attribution": "Современная схема-указатель (Москва-река, комплекс «Сосны»)",
      "sourceDocument": {
        "title": "Схема-указатель «Николина Гора», лист 2",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "схема без координатной сетки, привязка не выполнена"
      },
      "layers": []
    },
    {
      "id": "archive-1926",
      "title": "Первоначальный план поселка (1926)",
      "kind": "archive",
      "year": "1926",
      "pairId": "",
      "image": "https://slt.cdn-chatium.io/get/image_msk_CiRpWXXzAo.1914x2685.jpeg",
      "format": "jpeg",
      "width": 1914,
      "height": 2685,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-1914x2685",
      "version": "1",
      "status": "preparation",
      "default": false,
      "attribution": "Слой заведён в реестре, подложка готовится к калибровке",
      "sourceDocument": {
        "title": "Первоначальный план поселка (1926)",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "нужна привязка по опорным точкам и перевод в общую географическую систему"
      },
      "layers": []
    },
    {
      "id": "archive-1939",
      "title": "Исторический план РАНИС (1939)",
      "kind": "archive",
      "year": "1939",
      "pairId": "",
      "image": "https://slt.cdn-chatium.io/get/image_msk_iggSNAjnDd.1918x2854.jpeg",
      "format": "jpeg",
      "width": 1918,
      "height": 2854,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-1918x2854",
      "version": "1",
      "status": "preparation",
      "default": false,
      "attribution": "Слой заведён в реестре, подложка готовится к калибровке",
      "sourceDocument": {
        "title": "Исторический план РАНИС (1939)",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "нужна привязка по опорным точкам и перевод в общую географическую систему"
      },
      "layers": []
    },
    {
      "id": "archive-1952",
      "title": "План земельных участков ДСК «Работники науки и искусства» (1952)",
      "kind": "archive",
      "year": "1952",
      "pairId": "",
      "image": "https://slt.cdn-chatium.io/get/image_msk_GCket6c56m.4000x3000.jpeg",
      "format": "jpeg",
      "width": 4000,
      "height": 3000,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-4000x3000",
      "version": "1",
      "status": "preparation",
      "default": false,
      "attribution": "Слой заведён в реестре, подложка готовится к калибровке",
      "sourceDocument": {
        "title": "План земельных участков ДСК «Работники науки и искусства» (1952)",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "фотография планшета под углом, требуется перспективная привязка"
      },
      "layers": []
    },
    {
      "id": "archive-2000",
      "title": "План водопроводных трасс ДСК «РАНИС» (2000)",
      "kind": "archive",
      "year": "2000",
      "pairId": "",
      "image": "https://slt.cdn-chatium.io/get/image_msk_lv452RSGAh.4000x3000.jpeg",
      "format": "jpeg",
      "width": 4000,
      "height": 3000,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-4000x3000",
      "version": "1",
      "status": "preparation",
      "default": false,
      "attribution": "Слой заведён в реестре, подложка готовится к калибровке",
      "sourceDocument": {
        "title": "План водопроводных трасс ДСК «РАНИС» (2000)",
        "archive": "Архив поселка Николина Гора",
        "url": ""
      },
      "calibration": {
        "required": true,
        "confirmed": false,
        "note": "на основе листа позднее можно показать инженерную сеть отдельным тематическим слоем"
      },
      "layers": []
    }
  ]
}

export default plansCatalog
