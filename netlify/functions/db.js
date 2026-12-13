// Netlify Serverless Function: Sinkronisasi Permanen Database SGJ-RAPOR <-> GitHub
const CORS_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store, no-cache, must-revalidate'
};

function respond(statusCode, payload) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(payload)
  };
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  const token = (process.env.GITHUB_TOKEN || '').trim();
  const owner = (process.env.GITHUB_OWNER || '').trim();
  const repo = (process.env.GITHUB_REPO || '').trim();
  const branch = (process.env.GITHUB_BRANCH || 'main').trim() || 'main';
  const dbPath = (process.env.GITHUB_DB_PATH || 'data/sgj-rapor-db.json').replace(/^\/+/, '').trim();

  const configured = Boolean(token && owner && repo);

  if (event.queryStringParameters && event.queryStringParameters.ping === '1') {
    return respond(200, {
      ok: true,
      configured,
      repo: configured ? (owner + '/' + repo) : ''
    });
  }

  if (!configured) {
    return respond(503, {
      ok: false,
      error: 'Environment Variables Netlify (GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO) belum diisi.'
    });
  }

  const encodedPath = dbPath.split('/').map(encodeURIComponent).join('/');
  const apiBase = 'https://api.github.com/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/contents/' + encodedPath;
  const ghHeaders = {
    'Authorization': 'Bearer ' + token,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'SGJ-RAPOR-Netlify-Function'
  };

  try {
    if (event.httpMethod === 'GET') {
      const res = await fetch(apiBase + '?ref=' + encodeURIComponent(branch), { headers: ghHeaders });
      if (res.status === 404) {
        return respond(200, { ok: true, empty: true, data: null });
      }
      if (!res.ok) {
        const errText = await res.text();
        return respond(res.status, { ok: false, error: 'GitHub GET gagal: ' + errText });
      }

      const meta = await res.json();
      let rawJsonText = '';

      if (meta && typeof meta.content === 'string' && meta.content.trim()) {
        rawJsonText = Buffer.from(meta.content.replace(/\s/g, ''), 'base64').toString('utf8');
      } else if (meta && meta.sha) {
        const blobRes = await fetch(
          'https://api.github.com/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/git/blobs/' + meta.sha,
          { headers: ghHeaders }
        );
        if (blobRes.ok) {
          const blobJson = await blobRes.json();
          rawJsonText = Buffer.from(String(blobJson.content || '').replace(/\s/g, ''), 'base64').toString('utf8');
        }
      }

      const parsed = rawJsonText ? JSON.parse(rawJsonText.replace(/^\uFEFF/, '')) : null;
      return respond(200, { ok: true, empty: !parsed, data: parsed });
    }

    if (event.httpMethod === 'POST') {
      const payload = JSON.parse(event.body || '{}');
      const jsonContent = JSON.stringify({
        updatedAt: Number(payload.updatedAt) || Date.now(),
        school: payload.school || {},
        students: Array.isArray(payload.students) ? payload.students : []
      }, null, 2);

      async function saveToGithub(attempt) {
        let sha = null;
        const headRes = await fetch(apiBase + '?ref=' + encodeURIComponent(branch), { headers: ghHeaders });
        if (headRes.ok) {
          const headMeta = await headRes.json();
          sha = headMeta.sha || null;
        }

        const putBody = {
          message: 'Sync SGJ-RAPOR DB (' + (Array.isArray(payload.students) ? payload.students.length : 0) + ' siswa)',
          content: Buffer.from(jsonContent, 'utf8').toString('base64'),
          branch
        };
        if (sha) putBody.sha = sha;

        const putRes = await fetch(apiBase, {
          method: 'PUT',
          headers: Object.assign({}, ghHeaders, { 'Content-Type': 'application/json' }),
          body: JSON.stringify(putBody)
        });

        if (putRes.status === 409 && attempt < 2) {
          return await saveToGithub(attempt + 1);
        }
        if (!putRes.ok) {
          const errText = await putRes.text();
          throw new Error('GitHub PUT gagal (' + putRes.status + '): ' + errText);
        }
        return await putRes.json();
      }

      await saveToGithub(1);
      return respond(200, { ok: true, saved: true });
    }

    return respond(405, { ok: false, error: 'Method tidak didukung.' });
  } catch (err) {
    return respond(500, { ok: false, error: err.message || 'Server error.' });
  }
};
