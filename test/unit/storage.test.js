import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { readLabelPhoto, removeLabelPhotos, uploadLabelPhoto } from '@/lib/storage';

// Made up settings, so no real key or address can reach the test output
const URL_BASE = 'https://test-project.supabase.example';
const KEY = 'sb_secret_test-key-for-unit-tests';
const PATH = '12/0b7d5c1e-8f6a-4a8e-9a43-3c2f0e9d1b21.jpg';
const BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

// Every request goes to this fake, so nothing leaves the test
const fetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('SUPABASE_URL', URL_BASE);
  vi.stubEnv('SUPABASE_SECRET_KEY', KEY);
  fetch.mockReset();
  fetch.mockResolvedValue(new Response(null, { status: 200 }));
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function request(index = 0) {
  const [url, options] = fetch.mock.calls[index];
  return { url, ...options };
}

test('§3.10.4 an upload sends the JPEG to label-images with the key on the apikey header', async () => {
  await uploadLabelPhoto(PATH, BYTES);

  expect(fetch).toHaveBeenCalledTimes(1);
  const sent = request();
  expect(sent.url).toBe(`${URL_BASE}/storage/v1/object/label-images/${PATH}`);
  expect(sent.method).toBe('POST');
  expect(sent.headers).toEqual({ apikey: KEY, 'Content-Type': 'image/jpeg' });
  expect(sent.body).toBe(BYTES);
  // A slow storage service cannot hold the request open
  expect(sent.signal).toBeInstanceOf(AbortSignal);
});

test('a photo is read from the private bucket and comes back as bytes', async () => {
  fetch.mockResolvedValue(new Response(BYTES, { status: 200 }));

  const photo = await readLabelPhoto(PATH);
  expect(Buffer.isBuffer(photo)).toBe(true);
  expect(photo.equals(BYTES)).toBe(true);
  const sent = request();
  expect(sent.url).toBe(`${URL_BASE}/storage/v1/object/authenticated/label-images/${PATH}`);
  expect(sent.method).toBeUndefined();
  expect(sent.headers).toEqual({ apikey: KEY });
});

test('DR5 photos are removed in one request with their paths as prefixes', async () => {
  const paths = [PATH, '12/second.jpg'];
  await removeLabelPhotos(paths);

  expect(fetch).toHaveBeenCalledTimes(1);
  const sent = request();
  expect(sent.url).toBe(`${URL_BASE}/storage/v1/object/label-images`);
  expect(sent.method).toBe('DELETE');
  expect(sent.headers).toEqual({ apikey: KEY, 'Content-Type': 'application/json' });
  expect(JSON.parse(sent.body)).toEqual({ prefixes: paths });
});

test('more than 1000 photos are removed 1000 at a time', async () => {
  const paths = Array.from({ length: 1500 }, (_, index) => `12/${index}.jpg`);
  await removeLabelPhotos(paths);

  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(request(0).body).prefixes).toEqual(paths.slice(0, 1000));
  expect(JSON.parse(request(1).body).prefixes).toEqual(paths.slice(1000));
});

test('an empty list sends nothing and needs no settings', async () => {
  vi.stubEnv('SUPABASE_URL', '');
  vi.stubEnv('SUPABASE_SECRET_KEY', '');

  await expect(removeLabelPhotos([])).resolves.toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});

test('missing settings stop the photo step before any request', async () => {
  vi.stubEnv('SUPABASE_SECRET_KEY', '');

  const notSetUp = 'Label photo storage is not set up.';
  await expect(uploadLabelPhoto(PATH, BYTES)).rejects.toThrow(notSetUp);
  await expect(readLabelPhoto(PATH)).rejects.toThrow(notSetUp);
  await expect(removeLabelPhotos([PATH])).rejects.toThrow(notSetUp);
  expect(fetch).not.toHaveBeenCalled();
});

test('a refusal throws with the status only, never the key or the address', async () => {
  const steps = [
    ['upload', () => uploadLabelPhoto(PATH, BYTES)],
    ['download', () => readLabelPhoto(PATH)],
    ['removal', () => removeLabelPhotos([PATH])],
  ];
  for (const [step, call] of steps) {
    fetch.mockResolvedValueOnce(new Response('{"statusCode":"403"}', { status: 403 }));
    const error = await call().catch((thrown) => thrown);
    expect(error.message).toBe(`The label photo ${step} failed with status 403.`);
    expect(error.message).not.toContain(KEY);
    expect(error.message).not.toContain(URL_BASE);
  }
});

test('a slash at the end of the project address is dropped', async () => {
  vi.stubEnv('SUPABASE_URL', `${URL_BASE}/`);

  await uploadLabelPhoto(PATH, BYTES);
  expect(request().url).toBe(`${URL_BASE}/storage/v1/object/label-images/${PATH}`);
});
