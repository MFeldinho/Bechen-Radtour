import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const UTM_HELPERS = `
const BECHEN_GEOID_M = 46.7;
function bechenUtm32ToLonLat(easting, northing) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const x = easting - 500000.0;
  const y = northing;
  const lon0 = 9 * Math.PI / 180;
  const m = y / k0;
  const mu = m / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 * e2 * e2 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 = mu
    + (3 * e1 / 2 - 27 * e1 * e1 * e1 / 32) * Math.sin(2 * mu)
    + (21 * e1 * e1 / 16 - 55 * e1 * e1 * e1 * e1 / 32) * Math.sin(4 * mu)
    + (151 * e1 * e1 * e1 / 96) * Math.sin(6 * mu)
    + (1097 * e1 * e1 * e1 * e1 / 512) * Math.sin(8 * mu);
  const sinPhi = Math.sin(phi1);
  const cosPhi = Math.cos(phi1);
  const tanPhi = Math.tan(phi1);
  const n1 = a / Math.sqrt(1 - e2 * sinPhi * sinPhi);
  const t1 = tanPhi * tanPhi;
  const c1 = ep2 * cosPhi * cosPhi;
  const r1 = a * (1 - e2) / Math.pow(1 - e2 * sinPhi * sinPhi, 1.5);
  const d = x / (n1 * k0);
  const lat = phi1 - (n1 * tanPhi / r1) * (
    d * d / 2
    - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d * d * d * d / 24
    + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d * d * d * d * d * d / 720
  );
  const lon = lon0 + (
    d
    - (1 + 2 * t1 + c1) * d * d * d / 6
    + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d * d * d * d * d / 120
  ) / cosPhi;
  return { lon: lon * 180 / Math.PI, lat: lat * 180 / Math.PI };
}
function bechenLonLatToUtm32(lonDeg, latDeg) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const lat = latDeg * Math.PI / 180;
  const lon = lonDeg * Math.PI / 180;
  const lon0 = 9 * Math.PI / 180;
  const n = a / Math.sqrt(1 - e2 * Math.sin(lat) * Math.sin(lat));
  const t = Math.tan(lat) * Math.tan(lat);
  const c = ep2 * Math.cos(lat) * Math.cos(lat);
  const aa = Math.cos(lat) * (lon - lon0);
  const m = a * (
    (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 * e2 * e2 / 256) * lat
    - (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 * e2 * e2 / 1024) * Math.sin(2 * lat)
    + (15 * e2 * e2 / 256 + 45 * e2 * e2 * e2 / 1024) * Math.sin(4 * lat)
    - (35 * e2 * e2 * e2 / 3072) * Math.sin(6 * lat)
  );
  const easting = 500000 + k0 * n * (
    aa + (1 - t + c) * aa * aa * aa / 6
    + (5 - 18 * t + t * t + 72 * c - 58 * ep2) * aa * aa * aa * aa * aa / 120
  );
  const northing = k0 * (
    m + n * Math.tan(lat) * (
      aa * aa / 2
      + (5 - t + 9 * c + 4 * c * c) * aa * aa * aa * aa / 24
      + (61 - 58 * t + t * t + 600 * c - 330 * ep2) * aa * aa * aa * aa * aa * aa / 720
    )
  );
  return { easting, northing };
}
function bechenLooksProjected(x, y) {
  return Math.abs(x) > 180 || Math.abs(y) > 90;
}
function bechenConvertNode(node) {
  if (!node) return node;
  if (node.obb && bechenLooksProjected(node.obb.center[0], node.obb.center[1])) {
    const geo = bechenUtm32ToLonLat(node.obb.center[0], node.obb.center[1]);
    const hx = node.obb.halfSize[0];
    const hy = node.obb.halfSize[1];
    const hz = node.obb.halfSize[2];
    const radius = Math.sqrt(hx * hx + hy * hy + hz * hz) * 1.2;
    node.mbs = [geo.lon, geo.lat, node.obb.center[2] + BECHEN_GEOID_M, radius];
    node._bechenProjected = true;
    delete node.obb;
  } else if (node.mbs && bechenLooksProjected(node.mbs[0], node.mbs[1])) {
    const geo = bechenUtm32ToLonLat(node.mbs[0], node.mbs[1]);
    node.mbs = [geo.lon, geo.lat, node.mbs[2] + BECHEN_GEOID_M, node.mbs[3]];
    node._bechenProjected = true;
  }
  return node;
}
function bechenConvertExtent(extent) {
  if (!extent || extent.length < 4 || !bechenLooksProjected(extent[0], extent[1])) {
    return extent;
  }
  const corners = [
    bechenUtm32ToLonLat(extent[0], extent[1]),
    bechenUtm32ToLonLat(extent[0], extent[3]),
    bechenUtm32ToLonLat(extent[2], extent[1]),
    bechenUtm32ToLonLat(extent[2], extent[3]),
  ];
  const lons = corners.map((c) => c.lon);
  const lats = corners.map((c) => c.lat);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}
`;

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function write(rel, contents) {
  fs.writeFileSync(path.join(root, rel), contents);
}

function patchI3SLayer() {
  const rel = "node_modules/@cesium/engine/Source/Scene/I3SLayer.js";
  let src = read(rel);
  if (src.includes("bechenConvertNode")) {
    return;
  }
  src = src.replace(
    'import I3SSymbology from "./I3SSymbology.js";',
    `import I3SSymbology from "./I3SSymbology.js";\n${UTM_HELPERS}`,
  );
  src = src.replace(
    `  if (this._data.spatialReference.wkid !== 4326) {
    throw new RuntimeError(
      \`Unsupported spatial reference: \${this._data.spatialReference.wkid}\`,
    );
  }`,
    `  const wkid = this._data.spatialReference.wkid ?? this._data.spatialReference.latestWkid;
  if (wkid !== 4326 && wkid !== 25832) {
    throw new RuntimeError(
      \`Unsupported spatial reference: \${wkid}\`,
    );
  }`,
  );
  src = src.replace(
    `        that._nodePages[page] = data.nodes;
        return data;`,
    `        if (Array.isArray(data.nodes)) {
          for (let i = 0; i < data.nodes.length; i++) {
            bechenConvertNode(data.nodes[i]);
          }
        }
        that._nodePages[page] = data.nodes;
        return data;`,
  );
  src = src.replace(
    `  if (defined(this._data.fullExtent)) {
    this._extent = Rectangle.fromDegrees(
      this._data.fullExtent.xmin,
      this._data.fullExtent.ymin,
      this._data.fullExtent.xmax,
      this._data.fullExtent.ymax,
    );`,
    `  if (defined(this._data.fullExtent)) {
    const extent = bechenConvertExtent([
      this._data.fullExtent.xmin,
      this._data.fullExtent.ymin,
      this._data.fullExtent.xmax,
      this._data.fullExtent.ymax,
    ]);
    this._extent = Rectangle.fromDegrees(
      extent[0],
      extent[1],
      extent[2],
      extent[3],
    );`,
  );
  src = src.replace(
    `  } else if (defined(this._data.store.extent)) {
    this._extent = Rectangle.fromDegrees(
      this._data.store.extent[0],
      this._data.store.extent[1],
      this._data.store.extent[2],
      this._data.store.extent[3],
    );
  }`,
    `  } else if (defined(this._data.store.extent)) {
    const extent = bechenConvertExtent(this._data.store.extent);
    this._extent = Rectangle.fromDegrees(
      extent[0],
      extent[1],
      extent[2],
      extent[3],
    );
  }`,
  );
  write(rel, src);
}

function patchI3SDecoder() {
  const rel = "node_modules/@cesium/engine/Source/Scene/I3SDecoder.js";
  let src = read(rel);
  if (src.includes("projectedCrs")) {
    return;
  }
  src = src.replace(
    "      calculateNormals: geometryData._dataProvider.calculateNormals,\n    };",
    "      calculateNormals: geometryData._dataProvider.calculateNormals,\n      projectedCrs: Boolean(parentData._bechenProjected),\n    };",
  );
  write(rel, src);
}

function patchWorkerSource() {
  const rel = "node_modules/@cesium/engine/Source/Workers/decodeI3S.js";
  let src = read(rel);
  if (src.includes("projectedCrs")) {
    return;
  }
  src = src.replace(
    "function transformToLocal(\n  vertexCount,\n  positions,\n  normals,\n  cartographicCenter,\n  cartesianCenter,\n  parentRotation,\n  ellipsoidRadiiSquare,\n  scale_x,\n  scale_y,\n) {",
    `${UTM_HELPERS}
function transformToLocal(
  vertexCount,
  positions,
  normals,
  cartographicCenter,
  cartesianCenter,
  parentRotation,
  ellipsoidRadiiSquare,
  scale_x,
  scale_y,
  projectedCrs,
) {`,
  );
  src = src.replace(
    `    const cartographic = new Cartographic();
    cartographic.longitude =
      cartographicCenter.longitude +
      CesiumMath.toRadians(scale_x * positions[indexOffset]);

    cartographic.latitude =
      cartographicCenter.latitude +
      CesiumMath.toRadians(scale_y * positions[indexOffset1]);
    cartographic.height = cartographicCenter.height + positions[indexOffset2];`,
    `    const cartographic = new Cartographic();
    if (projectedCrs) {
      const center = bechenLonLatToUtm32(
        cartographicCenter.longitude * 180 / Math.PI,
        cartographicCenter.latitude * 180 / Math.PI,
      );
      const geo = bechenUtm32ToLonLat(
        center.easting + scale_x * positions[indexOffset],
        center.northing + scale_y * positions[indexOffset1],
      );
      cartographic.longitude = geo.lon * Math.PI / 180;
      cartographic.latitude = geo.lat * Math.PI / 180;
    } else {
      cartographic.longitude =
        cartographicCenter.longitude +
        CesiumMath.toRadians(scale_x * positions[indexOffset]);
      cartographic.latitude =
        cartographicCenter.latitude +
        CesiumMath.toRadians(scale_y * positions[indexOffset1]);
    }
    cartographic.height = cartographicCenter.height + positions[indexOffset2];`,
  );
  src = src.replace(
    "    geometryData.scale_y,\n  );",
    "    geometryData.scale_y,\n    parameters.projectedCrs,\n  );",
  );
  write(rel, src);
}

function patchBuiltWorker(rel) {
  let src = read(rel);
  if (src.includes("projectedCrs")) {
    return;
  }
  src = src.replace(
    "function transformToLocal(vertexCount, positions, normals, cartographicCenter, cartesianCenter, parentRotation, ellipsoidRadiiSquare, scale_x, scale_y) {",
    `${UTM_HELPERS}
function transformToLocal(vertexCount, positions, normals, cartographicCenter, cartesianCenter, parentRotation, ellipsoidRadiiSquare, scale_x, scale_y, projectedCrs) {`,
  );
  src = src.replace(
    `    cartographic.longitude = cartographicCenter.longitude + Math_default.toRadians(scale_x * positions[indexOffset]);
    cartographic.latitude = cartographicCenter.latitude + Math_default.toRadians(scale_y * positions[indexOffset1]);
    cartographic.height = cartographicCenter.height + positions[indexOffset2];`,
    `    if (projectedCrs) {
      const center = bechenLonLatToUtm32(
        cartographicCenter.longitude * 180 / Math.PI,
        cartographicCenter.latitude * 180 / Math.PI,
      );
      const geo = bechenUtm32ToLonLat(
        center.easting + scale_x * positions[indexOffset],
        center.northing + scale_y * positions[indexOffset1],
      );
      cartographic.longitude = geo.lon * Math.PI / 180;
      cartographic.latitude = geo.lat * Math.PI / 180;
    } else {
      cartographic.longitude = cartographicCenter.longitude + Math_default.toRadians(scale_x * positions[indexOffset]);
      cartographic.latitude = cartographicCenter.latitude + Math_default.toRadians(scale_y * positions[indexOffset1]);
    }
    cartographic.height = cartographicCenter.height + positions[indexOffset2];`,
  );
  src = src.replace(
    "    geometryData.scale_y\n  );",
    "    geometryData.scale_y,\n    parameters.projectedCrs\n  );",
  );
  write(rel, src);
}

patchI3SLayer();
patchI3SDecoder();
patchWorkerSource();
patchBuiltWorker("node_modules/cesium/Build/Cesium/Workers/decodeI3S.js");
patchBuiltWorker("node_modules/cesium/Build/CesiumUnminified/Workers/decodeI3S.js");
patchBuiltWorker("node_modules/@cesium/engine/Build/Workers/decodeI3S.js");

console.log("Cesium I3S patches for EPSG:25832 applied.");
