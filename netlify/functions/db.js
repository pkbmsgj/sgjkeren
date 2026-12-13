// Netlify Serverless Function: Sinkronisasi Permanen & Smart Merge Multi-Guru SGJ-RAPOR <-> GitHub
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

function normalizeSubjectKey(group, name, idx, editableName) {
  const g = String(group || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (editableName || g.includes('pilihan')) return 'pilihan_' + idx;
  const n = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return (g || 'mapel') + '__' + (n || ('row_' + idx));
}

function mergeGradesServer(listA, listB) {
  const a = Array.isArray(listA) ? listA : [];
  const b = Array.isArray(listB) ? listB : [];
  const mapB = new Map();
  b.forEach((g, idx) => {
    const k = g.key || normalizeSubjectKey(g.group, g.name, idx, g.editableName);
    mapB.set(k, Object.assign({}, g, { key: k }));
  });
  const seen = new Set();
  const out = [];
  a.forEach((gA, idx) => {
    const k = gA.key || normalizeSubjectKey(gA.group, gA.name, idx, gA.editableName);
    seen.add(k);
    const gB = mapB.get(k);
    if (!gB) { out.push(Object.assign({}, gA, { key: k })); return; }
    const row = Object.assign({}, gA, { key: k });
    if (Number(gB.nilaiUpdatedAt || gB.updatedAt || 0) >= Number(gA.nilaiUpdatedAt || gA.updatedAt || 0)) {
      row.nilai = gB.nilai;
      row.nilaiUpdatedAt = Number(gB.nilaiUpdatedAt || gB.updatedAt || 0);
      if (gB.updatedBy) row.updatedBy = gB.updatedBy;
    }
    if (Number(gB.capaianUpdatedAt || gB.updatedAt || 0) >= Number(gA.capaianUpdatedAt || gA.updatedAt || 0)) {
      row.capaian = gB.capaian;
      row.capaianUpdatedAt = Number(gB.capaianUpdatedAt || gB.updatedAt || 0);
      if (gB.updatedBy) row.updatedBy = gB.updatedBy;
    }
    if (Number(gB.nameUpdatedAt || gB.updatedAt || 0) >= Number(gA.nameUpdatedAt || gA.updatedAt || 0)) {
      row.name = gB.name;
      row.nameUpdatedAt = Number(gB.nameUpdatedAt || gB.updatedAt || 0);
    }
    row.updatedAt = Math.max(Number(row.nilaiUpdatedAt || 0), Number(row.capaianUpdatedAt || 0), Number(row.nameUpdatedAt || 0));
    out.push(row);
  });
  b.forEach((gB, idx) => {
    const k = gB.key || normalizeSubjectKey(gB.group, gB.name, idx, gB.editableName);
    if (!seen.has(k)) out.push(Object.assign({}, gB, { key: k }));
  });
  out.sort((x, y) => Number(x.order ?? 999) - Number(y.order ?? 999));
  return out;
}

function mergeStudentServer(remoteSt, incomingSt) {
  const out = Object.assign({}, remoteSt);
  const fA = (remoteSt && remoteSt._fieldUpdatedAt) || {};
  const fB = (incomingSt && incomingSt._fieldUpdatedAt) || {};
  const outF = Object.assign({}, fA);
  const fields = [
    'nama', 'nisn', 'nis', 'tempatLahir', 'tanggalLahir', 'jenisKelamin', 'agama', 'anakKe',
    'telepon', 'alamat', 'kelas', 'paket', 'fase', 'sebagai', 'sekolahAsal', 'namaAyah',
    'namaIbu', 'pekerjaanAyah', 'pekerjaanIbu', 'alamatOrtu', 'namaWali', 'pekerjaanWali',
    'alamatWali', 'tanggalDiterima', 'semester', 'tahunPelajaran', 'waliKelas', 'nipWaliKelas',
    'sakit', 'izin', 'alpa', 'catatanWali', 'ekskul', 'extraFields'
  ];
  fields.forEach(f => {
    const tA = Number(fA[f] || remoteSt._updatedAt || 0);
    const tB = Number(fB[f] || incomingSt._updatedAt || 0);
    if (tB >= tA && incomingSt[f] !== undefined) {
      out[f] = incomingSt[f];
      outF[f] = tB;
    }
  });
  out._fieldUpdatedAt = outF;
  out.grades = mergeGradesServer(remoteSt.grades, incomingSt.grades);
  out._updatedAt = Math.max(Number(remoteSt._updatedAt || 0), Number(incomingSt._updatedAt || 0));
  out._deleted = Boolean((remoteSt._deleted && remoteSt._deletedAt >= out._updatedAt) || (incomingSt._deleted && incomingSt._deletedAt >= out._updatedAt));
  out._deletedAt = Math.max(Number(remoteSt._deletedAt || 0), Number(incomingSt._deletedAt || 0));
  return out;
}

function mergeDatabasesServer(remoteDb, incomingDb) {
  const rDb = remoteDb && typeof remoteDb === 'object' ? remoteDb : {};
  const iDb = incomingDb && typeof incomingDb === 'object' ? incomingDb : {};
  const deletedMap = Object.assign({}, rDb.deletedStudents || {}, iDb.deletedStudents || {});
  Object.keys(deletedMap).forEach(id => {
    deletedMap[id] = Math.max(Number((rDb.deletedStudents || {})[id] || 0), Number((iDb.deletedStudents || {})[id] || 0));
  });

  // Merge school per field
  const schA = rDb.school || {};
  const schB = iDb.school || {};
  const outSch = Object.assign({}, schA);
  const sFa = schA._fieldUpdatedAt || {};
  const sFb = schB._fieldUpdatedAt || {};
  const outSf = Object.assign({}, sFa);
  Object.keys(schB).forEach(k => {
    if (k.startsWith('_')) return;
    const tA = Number(sFa[k] || schA._updatedAt || 0);
    const tB = Number(sFb[k] || schB._updatedAt || 0);
    if (tB >= tA) {
      outSch[k] = schB[k];
      outSf[k] = tB;
    }
  });
  outSch._fieldUpdatedAt = outSf;
  outSch._updatedAt = Math.max(Number(schA._updatedAt || 0), Number(schB._updatedAt || 0));

  const byId = new Map();
  const order = [];
  (Array.isArray(rDb.students) ? rDb.students : []).forEach(st => {
    if (!st || !st.id) return;
    byId.set(st.id, st);
    order.push(st.id);
  });
  (Array.isArray(iDb.students) ? iDb.students : []).forEach(st => {
    if (!st || !st.id) return;
    if (!byId.has(st.id)) {
      byId.set(st.id, st);
      order.push(st.id);
    } else {
      byId.set(st.id, mergeStudentServer(byId.get(st.id), st));
    }
  });

  const finalStudents = [];
  order.forEach(id => {
    const st = byId.get(id);
    if (!st) return;
    const delTs = Number(deletedMap[id] || 0);
    if (st._deleted || (delTs > 0 && delTs >= Number(st._updatedAt || 0))) return;
    finalStudents.push(st);
  });

  return {
    updatedAt: Math.max(Date.now(), Number(rDb.updatedAt || 0), Number(iDb.updatedAt || 0)),
    school: outSch,
    students: finalStudents,
    deletedStudents: deletedMap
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

  async function readRemoteFile() {
    const res = await fetch(apiBase + '?ref=' + encodeURIComponent(branch), { headers: ghHeaders });
    if (res.status === 404) return { exists: false, sha: null, data: null };
    if (!res.ok) {
      const errText = await res.text();
      throw new Error('GitHub GET gagal (' + res.status + '): ' + errText);
    }
    const meta = await res.json();
    const clientSha = event.queryStringParameters && event.queryStringParameters.sha;
    if (event.httpMethod === 'GET' && clientSha && meta.sha === clientSha) {
      return { exists: true, sha: meta.sha, unchanged: true, data: null };
    }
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
    return { exists: true, sha: meta.sha || null, unchanged: false, data: parsed };
  }

  try {
    if (event.httpMethod === 'GET') {
      const remote = await readRemoteFile();
      if (!remote.exists) return respond(200, { ok: true, empty: true, sha: null, data: null });
      if (remote.unchanged) return respond(200, { ok: true, unchanged: true, sha: remote.sha });
      return respond(200, { ok: true, empty: !remote.data, sha: remote.sha, data: remote.data });
    }

    if (event.httpMethod === 'POST') {
      const payload = JSON.parse(event.body || '{}');

      async function saveMergedToGithub(attempt) {
        const remote = await readRemoteFile();
        const merged = remote.exists && remote.data
          ? mergeDatabasesServer(remote.data, payload)
          : {
              updatedAt: Number(payload.updatedAt) || Date.now(),
              school: payload.school || {},
              students: Array.isArray(payload.students) ? payload.students : [],
              deletedStudents: payload.deletedStudents || {}
            };

        const jsonContent = JSON.stringify(merged, null, 2);
        const putBody = {
          message: 'Merge Sync SGJ-RAPOR DB (' + merged.students.length + ' siswa)',
          content: Buffer.from(jsonContent, 'utf8').toString('base64'),
          branch
        };
        if (remote.sha) putBody.sha = remote.sha;

        const putRes = await fetch(apiBase, {
          method: 'PUT',
          headers: Object.assign({}, ghHeaders, { 'Content-Type': 'application/json' }),
          body: JSON.stringify(putBody)
        });

        if (putRes.status === 409 && attempt < 5) {
          await new Promise(r => setTimeout(r, 180 + Math.floor(Math.random() * 250)));
          return await saveMergedToGithub(attempt + 1);
        }
        if (!putRes.ok) {
          const errText = await putRes.text();
          throw new Error('GitHub PUT gagal (' + putRes.status + '): ' + errText);
        }
        const putJson = await putRes.json();
        return { sha: putJson && putJson.content ? putJson.content.sha : null, merged };
      }

      const savedRes = await saveMergedToGithub(1);
      return respond(200, { ok: true, saved: true, sha: savedRes.sha, mergedData: savedRes.merged });
    }

    return respond(405, { ok: false, error: 'Method tidak didukung.' });
  } catch (err) {
    return respond(500, { ok: false, error: err.message || 'Server error.' });
  }
};
