export function bechenAsset(path: string): string {
  return `${import.meta.env.BASE_URL}assets/bechen/${path}`;
}

export async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(bechenAsset(path));
  if (!response.ok) {
    throw new Error(`Asset fehlt: ${path} (${response.status})`);
  }
  return (await response.json()) as T;
}

export async function fetchBuffer(path: string): Promise<ArrayBuffer> {
  const response = await fetch(bechenAsset(path));
  if (!response.ok) {
    throw new Error(`Asset fehlt: ${path} (${response.status})`);
  }
  return response.arrayBuffer();
}
