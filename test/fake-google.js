// Stands in for Google by replacing fetch: checks the signed login and serves files with byte ranges.
import { createVerify, generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

export const serviceAccount = JSON.stringify({ client_email: 'player@test.iam.gserviceaccount.com', private_key: privateKey });

/** Set `driveOff` to act like a project where the Drive API was never enabled. Files with `shared` count as shared with the player. */
export function fakeGoogle({ files, pageSize = 1000, driveOff = false }) {
  const google = { driveOff, tokensIssued: 0, validTokens: new Set(), requests: [] };
  google.fetch = async (input, init = {}) => {
    const url = new URL(input);
    const headers = new Headers(init.headers);
    google.requests.push({ url, headers });
    if (url.href === 'https://oauth2.googleapis.com/token') {
      const [header, claims, signature] = init.body.get('assertion').split('.');
      const verified = createVerify('RSA-SHA256').update(`${header}.${claims}`).verify(publicKey, signature, 'base64url');
      const { iat, exp, scope } = JSON.parse(Buffer.from(claims, 'base64url'));
      if (!verified || exp - iat > 3600 || !scope.endsWith('drive.readonly')) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      const token = `token-${++google.tokensIssued}`;
      google.validTokens.add(token);
      return Response.json({ access_token: token, expires_in: 3600 });
    }
    if (!google.validTokens.has(headers.get('Authorization')?.replace('Bearer ', ''))) return Response.json({ error: { message: 'bad token' } }, { status: 401 });

    if (google.driveOff) {
      return Response.json({ error: { message: 'Drive API has not been used', errors: [{ reason: 'accessNotConfigured' }] } }, { status: 403 });
    }

    const id = url.pathname.split('/files/')[1];
    if (!id) {
      if (url.searchParams.get('q').startsWith('sharedWithMe')) {
        return Response.json({ files: files.filter((f) => f.shared).map(({ id: fileId, name }) => ({ id: fileId, name })) });
      }
      const parents = [...url.searchParams.get('q').matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
      const matches = files.filter((f) => parents.includes(f.parents[0]));
      const start = Number(url.searchParams.get('pageToken') ?? 0);
      const more = start + pageSize < matches.length;
      return Response.json({
        files: matches.slice(start, start + pageSize).map(({ data, ...f }) => ({ ...f, size: String(data?.length ?? 0) })),
        ...(more && { nextPageToken: String(start + pageSize) }),
      });
    }
    const file = files.find((f) => f.id === id);
    if (!file) return Response.json({ error: { message: 'File not found' } }, { status: 404 });
    const range = /^bytes=(\d+)-(\d*)$/.exec(headers.get('Range') ?? '');
    if (!range) return new Response(file.data, { headers: { 'Content-Type': file.mimeType, 'Content-Length': file.data.length } });
    const from = Number(range[1]);
    if (from >= file.data.length) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${file.data.length}` } });
    const to = Math.min(Number(range[2] || Infinity), file.data.length - 1);
    return new Response(file.data.subarray(from, to + 1), {
      status: 206,
      headers: { 'Content-Type': file.mimeType, 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${file.data.length}` },
    });
  };
  return google;
}
