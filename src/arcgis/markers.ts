import Graphic from "@arcgis/core/Graphic.js";
import Mesh from "@arcgis/core/geometry/Mesh.js";
import Point from "@arcgis/core/geometry/Point.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import MeshSymbol3D from "@arcgis/core/symbols/MeshSymbol3D.js";
import FillSymbol3DLayer from "@arcgis/core/symbols/FillSymbol3DLayer.js";
import PointSymbol3D from "@arcgis/core/symbols/PointSymbol3D.js";
import ObjectSymbol3DLayer from "@arcgis/core/symbols/ObjectSymbol3DLayer.js";
import { CHECKPOINTS, type Checkpoint } from "../game/checkpoints";
import { lonLatToUtm32 } from "../geo/utm32";
import { FALLBACK_GROUND_M } from "../game/constants";
import { SR } from "./world";

export interface MarkerRig {
  checkpoints: globalThis.Map<string, Graphic>;
  arrow: Graphic;
}

function torusMesh(easting: number, northing: number, z: number, radius: number, tube: number, color: number[]): Mesh {
  const radial = 22;
  const tubular = 10;
  const position: number[] = [];
  const faces: number[] = [];
  for (let i = 0; i <= radial; i++) {
    const u = (i / radial) * Math.PI * 2;
    for (let j = 0; j <= tubular; j++) {
      const v = (j / tubular) * Math.PI * 2;
      const cx = Math.cos(u) * (radius + Math.cos(v) * tube);
      const cy = Math.sin(u) * (radius + Math.cos(v) * tube);
      const cz = Math.sin(v) * tube;
      position.push(easting + cx, northing + cy, z + cz);
    }
  }
  for (let i = 0; i < radial; i++) {
    for (let j = 0; j < tubular; j++) {
      const a = i * (tubular + 1) + j;
      const b = a + tubular + 1;
      faces.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return new Mesh({
    spatialReference: SR,
    vertexSpace: { type: "georeferenced" },
    vertexAttributes: { position: new Float64Array(position) },
    components: [{ faces: new Uint32Array(faces), material: { color } }],
  });
}

function ringSymbol(color: number[]): MeshSymbol3D {
  return new MeshSymbol3D({
    symbolLayers: [
      new FillSymbol3DLayer({
        material: { color },
      }),
    ],
  });
}

export function createMarkers(layer: GraphicsLayer, groundHeight = FALLBACK_GROUND_M): MarkerRig {
  const checkpoints = new globalThis.Map<string, Graphic>();
  for (const checkpoint of CHECKPOINTS) {
    const utm = lonLatToUtm32(checkpoint.lon, checkpoint.lat);
    const color = checkpoint.aerial ? [80, 220, 255, 0.92] : [255, 214, 64, 0.95];
    const graphic = new Graphic({
      geometry: torusMesh(utm.easting, utm.northing, groundHeight + checkpoint.heightOffsetM, checkpoint.aerial ? 4.4 : 1.8, 0.28, color),
      symbol: ringSymbol(color),
      attributes: { id: checkpoint.id, role: "checkpoint" },
    });
    checkpoints.set(checkpoint.id, graphic);
    layer.add(graphic);
  }

  const arrow = new Graphic({
    geometry: new Point({ x: 374505, y: 5655855, z: groundHeight + 4, spatialReference: SR }),
    symbol: new PointSymbol3D({
      symbolLayers: [
        new ObjectSymbol3DLayer({
          resource: { primitive: "cone" },
          width: 1.4,
          height: 2.4,
          depth: 1.4,
          tilt: 90,
          material: { color: [255, 92, 64, 0.95] },
        }),
      ],
    }),
    attributes: { role: "arrow" },
  });
  layer.add(arrow);
  return { checkpoints, arrow };
}

let lastGround = Number.NaN;

export function updateCheckpointHeights(rig: MarkerRig, groundHeight: number): void {
  if (Number.isFinite(lastGround) && Math.abs(lastGround - groundHeight) < 0.35) {
    return;
  }
  lastGround = groundHeight;
  for (const checkpoint of CHECKPOINTS) {
    const graphic = rig.checkpoints.get(checkpoint.id);
    if (!graphic || !graphic.visible) {
      continue;
    }
    const utm = lonLatToUtm32(checkpoint.lon, checkpoint.lat);
    const color = checkpoint.aerial ? [80, 220, 255, 0.92] : [255, 214, 64, 0.95];
    graphic.geometry = torusMesh(
      utm.easting,
      utm.northing,
      groundHeight + checkpoint.heightOffsetM,
      checkpoint.aerial ? 4.4 : 1.8,
      0.28,
      color,
    );
  }
}

export function markCheckpointCollected(rig: MarkerRig, id: string): void {
  const graphic = rig.checkpoints.get(id);
  if (graphic) {
    graphic.visible = false;
  }
}

export function resetCheckpointMarkers(rig: MarkerRig): void {
  for (const graphic of rig.checkpoints.values()) {
    graphic.visible = true;
  }
}

export function updateDirectionArrow(
  rig: MarkerRig,
  easting: number,
  northing: number,
  height: number,
  headingDeg: number,
  target: Checkpoint | null,
): void {
  if (!target) {
    rig.arrow.visible = false;
    return;
  }
  const utm = lonLatToUtm32(target.lon, target.lat);
  const dx = utm.easting - easting;
  const dy = utm.northing - northing;
  const heading = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  const rad = (heading * Math.PI) / 180;
  rig.arrow.visible = true;
  rig.arrow.geometry = new Point({
    x: easting + Math.sin(rad) * 8,
    y: northing + Math.cos(rad) * 8,
    z: height + 3.4,
    spatialReference: SR,
  });
  const symbol = rig.arrow.symbol as PointSymbol3D;
  const layer = symbol.symbolLayers.getItemAt(0) as ObjectSymbol3DLayer;
  layer.heading = heading;
  layer.tilt = 90;
  void headingDeg;
}
