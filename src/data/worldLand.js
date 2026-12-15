// Compact stylized vector continents GeoJSON for reliable monochrome MapLibre rendering
// (Works completely offline as well as online with globe & mercator projections)
export const WORLD_LAND_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: 'North America' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [-168, 65], [-160, 71], [-135, 70], [-120, 74], [-95, 74], [-80, 70],
          [-64, 62], [-53, 47], [-67, 45], [-74, 40], [-81, 31], [-80, 25],
          [-88, 29], [-97, 26], [-96, 19], [-87, 21], [-83, 10], [-78, 8],
          [-84, 9], [-92, 14], [-105, 19], [-112, 27], [-117, 32], [-124, 41],
          [-125, 49], [-137, 58], [-152, 60], [-162, 55], [-168, 65]
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Greenland' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [-52, 60], [-42, 60], [-20, 70], [-18, 81], [-45, 83], [-70, 77], [-55, 68], [-52, 60]
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'South America' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [-78, 9], [-72, 12], [-62, 10], [-50, 1], [-35, -6], [-38, -14],
          [-42, -23], [-52, -33], [-62, -41], [-68, -54], [-74, -52], [-73, -40],
          [-71, -30], [-70, -18], [-81, -5], [-78, 9]
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Europe' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 55], [5, 61],
          [14, 69], [28, 71], [44, 67], [58, 68], [60, 55], [48, 45], [38, 45],
          [29, 41], [23, 37], [16, 38], [12, 44], [5, 43], [-5, 36], [-9, 37]
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'UK & Ireland' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[-6, 50], [1.5, 51], [-2, 58], [-7, 57], [-10, 52], [-6, 50]]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Africa' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [-17, 15], [-13, 28], [-6, 36], [10, 37], [25, 32], [33, 31],
          [43, 12], [51, 12], [41, -2], [40, -11], [35, -24], [28, -33],
          [18, -35], [14, -22], [12, -6], [8, 4], [-8, 4], [-17, 15]
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Madagascar' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[44, -25], [47, -25], [50, -14], [48, -12], [44, -18], [44, -25]]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Asia' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [27, 41], [36, 36], [35, 30], [43, 13], [59, 22], [56, 26], [62, 25],
          [68, 24], [73, 19], [77, 8], [80, 13], [88, 22], [93, 18], [98, 14],
          [103, 2], [104, 10], [109, 13], [107, 21], [121, 24], [122, 31], [119, 39],
          [129, 35], [130, 42], [140, 52], [156, 52], [162, 60], [178, 66],
          [160, 70], [125, 73], [95, 76], [70, 72], [58, 68], [60, 55],
          [48, 45], [38, 42], [27, 41]
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Japan' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[130, 31], [136, 34], [141, 38], [145, 44], [140, 45], [136, 37], [130, 33], [130, 31]]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Indonesia & Maritime SE Asia' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[96, 5], [105, -6], [114, -8], [118, 4], [110, 1], [102, 1], [96, 5]]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Australia' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [114, -22], [122, -17], [131, -12], [136, -15], [143, -11], [150, -22],
          [153, -28], [150, -37], [141, -38], [131, -32], [115, -34], [114, -22]
        ]],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'New Zealand' },
      geometry: {
        type: 'Polygon',
        coordinates: [[[167, -46], [173, -41], [178, -37], [174, -42], [169, -46], [167, -46]]],
      },
    },
  ],
}
