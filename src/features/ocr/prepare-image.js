// FR7 Turn a camera frame or a photo into a clear gray picture for reading

// Small pictures are scaled up until the shorter side reaches this, as Tesseract likes large text
const MIN_SHORT_SIDE = 1000;
// Larger pictures only slow the reading down, so the longer side stops here
const MAX_LONG_SIDE = 2000;
// A white margin helps Tesseract find text that runs to the edge
const BORDER = 10;

export function prepareImage(source) {
  const { width, height } = sourceSize(source);
  if (!width || !height) throw new Error('The picture is not ready yet. Please try again.');

  const scale = scaleFor(width, height);
  // Both sides use the same scale, so the picture keeps its shape
  const drawWidth = Math.round(width * scale);
  const drawHeight = Math.round(height * scale);

  const canvas = document.createElement('canvas');
  // Room for the border on both sides
  canvas.width = drawWidth + BORDER * 2;
  canvas.height = drawHeight + BORDER * 2;
  const context = canvas.getContext('2d');
  // White first, so the border left around the picture is white
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  // The picture starts one border width in from the top left corner
  context.drawImage(source, BORDER, BORDER, drawWidth, drawHeight);
  makeGray(context, canvas.width, canvas.height);
  return canvas;
}

// A video and an image name their pixel size differently
export function sourceSize(source) {
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  return { width: source.naturalWidth, height: source.naturalHeight };
}

// The cap on the longer side wins, so a long thin picture never becomes huge
function scaleFor(width, height) {
  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  let scale = 1;
  // A small picture grows until its shorter side reaches MIN_SHORT_SIDE
  if (shortSide < MIN_SHORT_SIDE) scale = MIN_SHORT_SIDE / shortSide;
  // Then the longer side is held to MAX_LONG_SIDE, which may shrink a big picture
  if (longSide * scale > MAX_LONG_SIDE) scale = MAX_LONG_SIDE / longSide;
  return scale;
}

// Each pixel becomes its brightness, with the usual weights for red, green and blue
function makeGray(context, width, height) {
  const picture = context.getImageData(0, 0, width, height);
  const pixels = picture.data;
  // Each pixel is four numbers in a row: red, green, blue and alpha
  for (let index = 0; index < pixels.length; index += 4) {
    // Green counts most and blue least, as the eye sees green as the brightest
    const gray = 0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2];
    // Red, green and blue all get the gray value; alpha stays as it is
    pixels[index] = gray;
    pixels[index + 1] = gray;
    pixels[index + 2] = gray;
  }
  context.putImageData(picture, 0, 0);
}
