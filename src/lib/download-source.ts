/**
 * Downloads the HarbourStone source archive cleanly inside iframe/preview environments
 * using fetch -> Blob -> object URL so navigation never leaves the active tab.
 */
export async function downloadSourceArchive(): Promise<void> {
  const candidates = ['/api/download-source', '/harbourstone-source.zip'];
  let lastError: unknown = null;

  for (const url of candidates) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html')) continue;
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'harbourstone-source.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
      return;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to download the source archive. Please try again from the app preview.');
}
