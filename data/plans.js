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
    "scan-2685x1914": {
      "id": "scan-2685x1914",
      "crs": "scan",
      "unit": "px",
      "origin": "top-left",
      "width": 2685,
      "height": 1914
    },
    "scan-2854x1918": {
      "id": "scan-2854x1918",
      "crs": "scan",
      "unit": "px",
      "origin": "top-left",
      "width": 2854,
      "height": 1918
    },
    "scan-4000x3000": {
      "id": "scan-4000x3000",
      "crs": "scan",
      "unit": "px",
      "origin": "top-left",
      "width": 4000,
      "height": 3000
    },
    "nikolina-archive-1952-pixel-v1": {
      "id": "nikolina-archive-1952-pixel-v1",
      "crs": "simple",
      "unit": "px",
      "origin": "top-left",
      "width": 2048,
      "height": 1536
    },
    "nikolina-archive-2000-pixel-v1": {
      "id": "nikolina-archive-2000-pixel-v1",
      "crs": "simple",
      "unit": "px",
      "origin": "top-left",
      "width": 2048,
      "height": 1536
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
      "image": "https://slt.cdn-chatium.io/get/image_msk_DjCmPH2AmN.2685x1914.jpeg",
      "format": "jpeg",
      "width": 2685,
      "height": 1914,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-2685x1914",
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
        "note": "скан ориентирован по листу, требуется привязка по опорным точкам"
      },
      "layers": []
    },
    {
      "id": "archive-ranis",
      "title": "Дачно-строительный кооператив «РАНИС» — Николина гора",
      "kind": "archive",
      "year": "1920-е",
      "pairId": "ranis",
      "image": "https://slt.cdn-chatium.io/get/image_msk_qwDJlvmKXB.2854x1918.jpeg",
      "format": "jpeg",
      "width": 2854,
      "height": 1918,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-2854x1918",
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
        "note": "скан ориентирован по листу, требуется привязка по опорным точкам"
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
      "id": "archive-1926",
      "title": "Первоначальный план поселка (1926)",
      "kind": "archive",
      "year": "1926",
      "pairId": "",
      "image": "https://slt.cdn-chatium.io/get/image_msk_DjCmPH2AmN.2685x1914.jpeg",
      "format": "jpeg",
      "width": 2685,
      "height": 1914,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-2685x1914",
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
      "image": "https://slt.cdn-chatium.io/get/image_msk_qwDJlvmKXB.2854x1918.jpeg",
      "format": "jpeg",
      "width": 2854,
      "height": 1918,
      "bounds": null,
      "view": null,
      "crs": "scan",
      "spaceId": "scan-2854x1918",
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
      "title": "План земельного участка Д.С.К. «Работники науки и искусства» (1952)",
      "kind": "archive",
      "year": "1952",
      "pairId": "",
      "image": "./plans/plan-1952.webp",
      "format": "webp",
      "width": 2048,
      "height": 1536,
      "bounds": {
        "x": 0,
        "y": 0,
        "width": 2048,
        "height": 1536
      },
      "view": {
        "x": 9,
        "y": 168,
        "width": 1957,
        "height": 1142
      },
      "crs": "simple",
      "spaceId": "nikolina-archive-1952-pixel-v1",
      "version": "1",
      "status": "active",
      "default": false,
      "attribution": "Масштаб листа 1:2500 · план с экспликацией",
      "sourceDocument": {
        "title": "План земельного участка Д.С.К. «Работники науки и искусства» (1:2500)",
        "archive": "Архив поселка Николина Гора",
        "url": "https://slt.cdn-chatium.io/get/image_msk_GCket6c56m.4000x3000.jpeg"
      },
      "calibration": {
        "required": false,
        "confirmed": true,
        "note": ""
      },
      "layers": []
    },
    {
      "id": "archive-2000",
      "title": "План водопроводных трасс ДСК «РАНИС» (2000)",
      "kind": "archive",
      "year": "2000",
      "pairId": "",
      "image": "./plans/plan-2000.webp",
      "format": "webp",
      "width": 2048,
      "height": 1536,
      "bounds": {
        "x": 0,
        "y": 0,
        "width": 2048,
        "height": 1536
      },
      "view": {
        "x": 22,
        "y": 150,
        "width": 1942,
        "height": 1113
      },
      "crs": "simple",
      "spaceId": "nikolina-archive-2000-pixel-v1",
      "version": "1",
      "status": "active",
      "default": false,
      "attribution": "Масштаб листа 1:2000 · план водопроводных трасс",
      "sourceDocument": {
        "title": "План водопроводных трасс ДСК «РАНИС» (1:2000)",
        "archive": "Архив поселка Николина Гора",
        "url": "https://slt.cdn-chatium.io/get/image_msk_lv452RSGAh.4000x3000.jpeg"
      },
      "calibration": {
        "required": false,
        "confirmed": true,
        "note": ""
      },
      "layers": []
    }
  ]
}

export default plansCatalog
