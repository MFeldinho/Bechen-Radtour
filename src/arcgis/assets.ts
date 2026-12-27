import esriConfig from "@arcgis/core/config.js";

export function configureArcGisAssets(): void {
  const assetsPath = import.meta.env.DEV
    ? `${window.location.origin}/node_modules/@arcgis/core/assets`
    : new URL("./arcgis-assets/", window.location.href).href;
  esriConfig.assetsPath = assetsPath;
  window.esriConfig = { ...(window.esriConfig ?? {}), assetsPath };
}

declare global {
  interface Window {
    esriConfig?: { assetsPath?: string };
  }
}
