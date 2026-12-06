// §3.10.4 DR5 Label photos in a private Supabase Storage bucket, reached only from this server
// The secret key goes on the apikey header, as Supabase's API key docs say for sb_secret_ keys
const BUCKET = 'label-images';
// Supabase removes at most 1000 objects in one request
const REMOVE_LIMIT = 1000;
// A slow storage service must not hold the request open
const TIMEOUT_MS = 10 * 1000;

// Read on each call, so a missing variable only stops the photo step
function storageSettings() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Label photo storage is not set up.');
  return { url: url.replace(/\/$/, ''), key };
}

// The message holds the status only, never the key or the address
function failUnlessOk(response, step) {
  if (response.ok) return;
  throw new Error(`The label photo ${step} failed with status ${response.status}.`);
}

// Upload one JPEG to label-images/<path>; an existing path is never overwritten
export async function uploadLabelPhoto(path, bytes) {
  const { url, key } = storageSettings();
  const response = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'image/jpeg' },
    body: bytes,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  failUnlessOk(response, 'upload');
}

// The bytes of one photo; the bucket is private, so only the secret key can read it
export async function readLabelPhoto(path) {
  const { url, key } = storageSettings();
  const response = await fetch(`${url}/storage/v1/object/authenticated/${BUCKET}/${path}`, {
    headers: { apikey: key },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  failUnlessOk(response, 'download');
  return Buffer.from(await response.arrayBuffer());
}

// DR5 Delete photos for good; an empty list needs no request and no settings
export async function removeLabelPhotos(paths) {
  if (paths.length === 0) return;
  const { url, key } = storageSettings();
  for (let start = 0; start < paths.length; start += REMOVE_LIMIT) {
    const response = await fetch(`${url}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: paths.slice(start, start + REMOVE_LIMIT) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    failUnlessOk(response, 'removal');
  }
}
