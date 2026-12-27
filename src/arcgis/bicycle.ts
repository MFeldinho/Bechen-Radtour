import Graphic from "@arcgis/core/Graphic.js";
import Point from "@arcgis/core/geometry/Point.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import PointSymbol3D from "@arcgis/core/symbols/PointSymbol3D.js";
import ObjectSymbol3DLayer from "@arcgis/core/symbols/ObjectSymbol3DLayer.js";
import type { RideState } from "../game/physics";
import { SR } from "./world";

export interface BicycleRig {
  parts: Graphic[];
  body: Graphic;
}

function pointAt(state: RideState, eastOffset = 0, northOffset = 0, upOffset = 0): Point {
  return new Point({
    x: state.easting + eastOffset,
    y: state.northing + northOffset,
    z: state.height + upOffset,
    spatialReference: SR,
  });
}

function symbol(
  primitive: "sphere" | "cylinder" | "cube" | "cone",
  size: { width: number; height: number; depth: number },
  color: number[],
  heading: number,
  tilt = 0,
  roll = 0,
): PointSymbol3D {
  return new PointSymbol3D({
    symbolLayers: [
      new ObjectSymbol3DLayer({
        resource: { primitive },
        width: size.width,
        height: size.height,
        depth: size.depth,
        heading,
        tilt,
        roll,
        material: { color },
      }),
    ],
  });
}

export function createBicycle(layer: GraphicsLayer): BicycleRig {
  const start = new Point({ x: 374505.541, y: 5655855.146, z: 229.15, spatialReference: SR });
  const parts = [
    new Graphic({ geometry: start, symbol: symbol("cylinder", { width: 0.16, height: 0.9, depth: 0.9 }, [20, 20, 22, 1], 156, 90), attributes: { role: "wheel-rear" } }),
    new Graphic({ geometry: start, symbol: symbol("cylinder", { width: 0.16, height: 0.9, depth: 0.9 }, [20, 20, 22, 1], 156, 90), attributes: { role: "wheel-front" } }),
    new Graphic({ geometry: start, symbol: symbol("cube", { width: 0.16, height: 0.16, depth: 1.35 }, [196, 32, 42, 1], 156), attributes: { role: "frame" } }),
    new Graphic({ geometry: start, symbol: symbol("cube", { width: 0.5, height: 0.1, depth: 0.34 }, [30, 30, 34, 1], 156), attributes: { role: "rack" } }),
    new Graphic({ geometry: start, symbol: symbol("sphere", { width: 0.16, height: 0.16, depth: 0.16 }, [220, 24, 24, 1], 156), attributes: { role: "light" } }),
    new Graphic({ geometry: start, symbol: symbol("cube", { width: 0.48, height: 0.62, depth: 0.28 }, [28, 92, 186, 1], 156), attributes: { role: "jacket" } }),
    new Graphic({ geometry: start, symbol: symbol("sphere", { width: 0.36, height: 0.36, depth: 0.36 }, [242, 206, 64, 1], 156), attributes: { role: "helmet" } }),
    new Graphic({ geometry: start, symbol: symbol("cube", { width: 0.85, height: 0.08, depth: 0.1 }, [40, 40, 44, 1], 156), attributes: { role: "bars" } }),
    new Graphic({
      geometry: start,
      visible: false,
      symbol: symbol("cube", { width: 2.4, height: 0.06, depth: 0.45 }, [120, 210, 235, 0.9], 156),
      attributes: { role: "wing" },
    }),
  ];
  layer.addMany(parts);
  return { parts, body: parts[2] };
}

export function updateBicycle(rig: BicycleRig, state: RideState): void {
  const heading = state.headingDeg;
  const rad = (heading * Math.PI) / 180;
  const forward = (meters: number) => ({
    east: Math.sin(rad) * meters,
    north: Math.cos(rad) * meters,
  });
  const lean = state.leanDeg;
  const flying = state.flyBlend > 0.35;

  const rear = forward(-0.55);
  const front = forward(0.62);
  const rack = forward(-0.42);
  const light = forward(-0.62);
  const bars = forward(0.38);

  const place = (role: string, east: number, north: number, up: number, tilt = 0) => {
    const graphic = rig.parts.find((item) => item.attributes?.role === role);
    if (!graphic) return;
    graphic.geometry = pointAt(state, east, north, up);
    const current = graphic.symbol as PointSymbol3D;
    const layer = current.symbolLayers.getItemAt(0) as ObjectSymbol3DLayer;
    layer.heading = heading;
    layer.tilt = tilt;
    layer.roll = lean;
  };

  place("wheel-rear", rear.east, rear.north, -0.78, 90);
  place("wheel-front", front.east, front.north, -0.78, 90);
  place("frame", 0, 0, -0.35);
  place("rack", rack.east, rack.north, -0.15);
  place("light", light.east, light.north, -0.2);
  place("jacket", 0, 0, 0.15);
  place("helmet", 0, 0, 0.55);
  place("bars", bars.east, bars.north, 0.28);
  const wing = rig.parts.find((item) => item.attributes?.role === "wing");
  if (wing) {
    wing.visible = flying;
    wing.geometry = pointAt(state, 0, 0, 0.35);
    const layer = (wing.symbol as PointSymbol3D).symbolLayers.getItemAt(0) as ObjectSymbol3DLayer;
    layer.heading = heading;
  }
}
