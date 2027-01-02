const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i;

export function isImageDocUrl(url: string, fileName?: string): boolean {
  if (!url) return false;
  if (url.startsWith('data:image/')) return true;
  if (IMAGE_EXT_RE.test(url)) return true;
  if (fileName && IMAGE_EXT_RE.test(fileName)) return true;
  return false;
}

export function isPdfDocUrl(url: string, fileName?: string): boolean {
  if (!url) return false;
  if (url.startsWith('data:application/pdf')) return true;
  if (/\.pdf(\?|#|$)/i.test(url)) return true;
  if (fileName && /\.pdf$/i.test(fileName)) return true;
  return false;
}

export function appendInlineParam(url: string): string {
  if (!url) return url;
  if (!url.includes('/api/v1/storage/local-object') && !url.includes('/local-object?')) {
    return url;
  }
  if (/[?&]inline=1(&|$)/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}inline=1`;
}

export function dataUrlToBlobUrl(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(5, commaIdx);
    const payload = dataUrl.slice(commaIdx + 1);
    const isBase64 = /;base64/i.test(header);
    const mimeMatch = header.match(/^([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';

    if (isBase64) {
      const binary = atob(payload.replace(/\s+/g, ''));
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return URL.createObjectURL(new Blob([bytes], { type: mime }));
    }

    const decoded = decodeURIComponent(payload);
    return URL.createObjectURL(new Blob([decoded], { type: mime }));
  } catch {
    return null;
  }
}

export interface PreviewUrlResult {
  url: string;
  isObjectUrl: boolean;
}

export function getPreviewBlobUrl(rawUrl: string): PreviewUrlResult {
  if (!rawUrl) return { url: '', isObjectUrl: false };
  if (rawUrl.startsWith('data:')) {
    const blobUrl = dataUrlToBlobUrl(rawUrl);
    if (blobUrl) return { url: blobUrl, isObjectUrl: true };
    return { url: rawUrl, isObjectUrl: false };
  }
  return { url: appendInlineParam(rawUrl), isObjectUrl: false };
}

export function revokePreviewUrl(preview: PreviewUrlResult | null | undefined): void {
  if (preview?.isObjectUrl && preview.url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(preview.url);
    } catch {
      // ignore revoke errors
    }
  }
}

export function downloadDocFile(rawUrl: string, fileName?: string): void {
  if (!rawUrl) return;
  const safeName = fileName && fileName.trim() ? fileName.trim() : 'document';
  const isData = rawUrl.startsWith('data:');
  const blobUrl = isData ? dataUrlToBlobUrl(rawUrl) : null;
  const href = blobUrl || rawUrl;

  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = safeName;
  anchor.rel = 'noopener noreferrer';
  if (!isData && !rawUrl.startsWith(window.location.origin)) {
    anchor.target = '_blank';
  }
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  if (blobUrl) {
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
    }, 1500);
  }
}
