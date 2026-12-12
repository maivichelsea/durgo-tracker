/**
 * Texto de un PDF, renglón por renglón, leído en el dispositivo (el archivo no sale de él).
 * Se carga solo cuando se usa, para no hacer más pesada la app.
 */

export class PdfPasswordError extends Error {
  readonly wrong: boolean;
  constructor(wrong: boolean) {
    super(wrong ? 'Contraseña incorrecta' : 'El PDF tiene contraseña');
    this.wrong = wrong;
  }
}

interface TextItem {
  str: string;
  transform: number[];
  width: number;
}

export async function pdfLines(file: File, password?: string): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;

  const data = new Uint8Array(await file.arrayBuffer());
  let doc;
  try {
    doc = await pdfjs.getDocument({ data, password: password || undefined }).promise;
  } catch (e) {
    if (e && typeof e === 'object' && 'name' in e && e.name === 'PasswordException') {
      throw new PdfPasswordError('code' in e && e.code === 2);
    }
    throw e;
  }

  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as TextItem[]).filter((i) => 'str' in i && i.str.trim());
    // Agrupa por altura (y) con un poco de tolerancia; luego de izquierda a derecha.
    const rows: { y: number; items: TextItem[] }[] = [];
    for (const it of items) {
      const y = it.transform[5];
      const row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (row) row.items.push(it);
      else rows.push({ y, items: [it] });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.items.sort((a, b) => a.transform[4] - b.transform[4]);
      let text = '';
      let end = -Infinity;
      for (const it of r.items) {
        const x = it.transform[4];
        // Un hueco grande entre textos es otra columna: se separa con doble espacio.
        text += text ? (x - end > 12 ? '  ' : x - end > 1 ? ' ' : '') : '';
        text += it.str;
        end = x + it.width;
      }
      lines.push(text.trim());
    }
    page.cleanup();
  }
  await doc.cleanup();
  return lines;
}
