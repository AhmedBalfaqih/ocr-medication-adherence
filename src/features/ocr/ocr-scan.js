// FR7 CIR3 Read the label in the browser, so no third party ever sees the image

// Served from public/tesseract by scripts/copy-tesseract.js, so nothing loads from a CDN
const ASSETS = {
  workerPath: '/tesseract/worker.min.js',
  corePath: '/tesseract/core', // a folder, so Tesseract.js picks the build this browser supports
  langPath: '/tesseract/lang',
};

// Foil texture and printed patterns read as letters score under this; real words score higher
const MIN_LINE_CONFIDENCE = 60;

// Only the lines the reader is fairly sure of, one per row
export function sureLines(blocks) {
  if (!blocks) return '';
  const lines = [];
  for (const block of blocks) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const text = line.text.trim();
        if (text !== '' && line.confidence >= MIN_LINE_CONFIDENCE) lines.push(text);
      }
    }
  }
  return lines.join('\n');
}

// Figure 5 OCRScan.extractText(): String
export async function extractText(image, onProgress) {
  // Loaded here, so it only ever runs in the browser
  const { createWorker, PSM } = await import('tesseract.js');

  function reportProgress(message) {
    if (message.status !== 'recognizing text') return;
    if (onProgress) onProgress(message.progress);
  }

  // Tesseract 7 can wait for ever after a language load error, so the error handler ends the wait
  let failLoading;
  const loadingFailed = new Promise((resolve, reject) => {
    failLoading = reject;
  });
  // Engine 1 is LSTM only, which matches the copied 4.0.0_best_int English data
  const workerStarting = createWorker('eng', 1, {
    ...ASSETS,
    logger: reportProgress,
    errorHandler: (error) => failLoading(new Error(String(error))),
  });
  const worker = await Promise.race([workerStarting, loadingFailed]);

  try {
    // A box has words spread around it, not one block of text as on a page
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    // Blocks carry how sure the reader is of each line
    const { data } = await worker.recognize(image, {}, { blocks: true });
    return sureLines(data.blocks);
  } finally {
    await worker.terminate();
  }
}
