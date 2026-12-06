import { afterEach, expect, test, vi } from 'vitest';
import {
  PHOTO_LONG_SIDE,
  base64FromDataUrl,
  copyLabelPhoto,
  photoCopySize,
} from '@/features/ocr/label-photo-copy';

// §3.10.4 The copy sent with Confirm and save is at most 1000 pixels on its longer side

test('a wide photo is scaled so its width is 1000 pixels', () => {
  expect(photoCopySize(2020, 1520)).toEqual({ width: 1000, height: 752 });
});

test('a tall photo is scaled so its height is 1000 pixels', () => {
  expect(photoCopySize(1020, 2000)).toEqual({ width: 510, height: 1000 });
});

test('a photo that is already small enough keeps its size', () => {
  expect(photoCopySize(800, 600)).toEqual({ width: 800, height: 600 });
  expect(photoCopySize(PHOTO_LONG_SIDE, 400)).toEqual({ width: PHOTO_LONG_SIDE, height: 400 });
});

test('the longer side never goes past the limit after rounding', () => {
  for (const [width, height] of [
    [1999, 1333],
    [1021, 3001],
    [4032, 3024],
  ]) {
    const size = photoCopySize(width, height);
    expect(Math.max(size.width, size.height)).toBe(PHOTO_LONG_SIDE);
  }
});

test('the base64 text is sent without the data: prefix', () => {
  expect(base64FromDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe('/9j/4AAQSkZJRg==');
});

// The tests run without a browser, so a stand-in canvas records what is drawn and saved
class FakeVideo {
  constructor(width, height) {
    this.videoWidth = width;
    this.videoHeight = height;
  }
}

function fakeCanvas() {
  const canvas = {
    drawn: null,
    saved: null,
    getContext: () => ({
      drawImage: (source, x, y, width, height) => {
        canvas.drawn = { source, x, y, width, height };
      },
    }),
    toDataURL: (type, quality) => {
      canvas.saved = { type, quality };
      return 'data:image/jpeg;base64,/9j/4AAQ';
    },
  };
  return canvas;
}

function useFakeBrowser() {
  const canvas = fakeCanvas();
  vi.stubGlobal('HTMLVideoElement', FakeVideo);
  vi.stubGlobal('document', { createElement: () => canvas });
  return canvas;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('a camera frame is copied in color from its video size', () => {
  const canvas = useFakeBrowser();
  const video = new FakeVideo(1920, 1080);
  expect(copyLabelPhoto(video)).toBe('/9j/4AAQ');
  expect(canvas.drawn).toEqual({ source: video, x: 0, y: 0, width: 1000, height: 563 });
  expect([canvas.width, canvas.height]).toEqual([1000, 563]);
  expect(canvas.saved).toEqual({ type: 'image/jpeg', quality: 0.8 });
});

test('an opened photo is copied from its natural size, and a small one is never made bigger', () => {
  const canvas = useFakeBrowser();
  const photo = { naturalWidth: 640, naturalHeight: 480, width: 10, height: 10 };
  copyLabelPhoto(photo);
  expect(canvas.drawn).toEqual({ source: photo, x: 0, y: 0, width: 640, height: 480 });
});
