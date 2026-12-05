type Asset = { assetPath: string; bytes: number; sha256: string };

export async function fetchAsset(asset: Asset, signal: AbortSignal): Promise<ArrayBuffer> {
  const url = new URL(asset.assetPath, location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith('/data/')) throw new Error('Unexpected data origin.');
  const response = await fetch(url, { redirect: 'error', signal });
  if (!response.ok) throw new Error('The data asset is unavailable.');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== asset.bytes) throw new Error('The data asset has the wrong size.');
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (digest !== asset.sha256) throw new Error('The data asset failed its checksum.');
  }
  return bytes;
}
