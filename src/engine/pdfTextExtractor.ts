/**
 * Extractor de texto PDF 100% local en el navegador usando pdfjs-dist.
 * - Carga perezosa (code-splitting): no añade peso al arranque inicial de la PWA.
 * - Worker empaquetado localmente por Vite (`?url`): funciona offline sin CDN externos.
 * - Reconstruye saltos de línea según coordenadas Y para respetar tablas y secciones de dieta.
 */
export async function extractTextFromPdfFile(file: File): Promise<{
  text: string;
  pageCount: number;
}> {
  const buffer = await file.arrayBuffer();
  const [pdfjsLib, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  });
  const pdf = await loadingTask.promise;

  const pages: string[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const rawItem of content.items) {
      if (!('str' in rawItem)) continue;
      const textChunk = rawItem.str;
      const transform: unknown[] = Array.isArray(rawItem.transform) ? rawItem.transform : [];
      const yVal = transform[5];
      const y: number | null = typeof yVal === 'number' ? yVal : lastY;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3.5) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = textChunk;
      } else {
        if (currentLine && textChunk && !currentLine.endsWith(' ') && !textChunk.startsWith(' ')) {
          currentLine += ' ';
        }
        currentLine += textChunk;
      }

      if (rawItem.hasEOL && currentLine.trim()) {
        lines.push(currentLine.trim());
        currentLine = '';
        lastY = null;
      } else {
        lastY = y;
      }
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }
    pages.push(lines.join('\n'));
  }

  return {
    text: pages.join('\n\n'),
    pageCount: pdf.numPages,
  };
}
