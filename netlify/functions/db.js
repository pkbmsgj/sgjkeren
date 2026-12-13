// Backend Serverless Netlify Function: Penyimpanan Permanen SGJ-RAPOR ke GitHub Repository
// Lokasi wajib: netlify/functions/db.js
// Environment Variables wajib di Netlify Dashboard:
//   GITHUB_TOKEN   = Personal Access Token GitHub (scope repo / Contents Read & Write)
//   GITHUB_OWNER   = Username / Organisasi GitHub
//   GITHUB_REPO    = Nama Repository GitHub
//   GITHUB_BRANCH  = main (opsional)
//   GITHUB_DB_PATH = data/sgj-rapor-db.json (opsional)

exports.handler = async function (event) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  const token = (process.env.GITHUB_TOKEN || "").trim();
  const owner = (process.env.GITHUB_OWNER || "").trim();
  const repo = (process.env.GITHUB_REPO || "").trim();
  const branch = (process.env.GITHUB_BRANCH || "main").trim();
  const dbPath = (process.env.GITHUB_DB_PATH || "data/sgj-rapor-db.json").trim().replace(/^\/+/, "");
  const isConfigured = Boolean(token && owner && repo);

  if (event.httpMethod === "GET" && event.queryStringParameters && event.queryStringParameters.ping === "1") {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ok: true,
        configured: isConfigured,
        repo: isConfigured ? owner + "/" + repo : "",
        branch: branch,
        path: dbPath
      })
    };
  }

  if (!isConfigured) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        ok: false,
        configured: false,
        error: "Environment Variables Netlify (GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO) belum diisi."
      })
    };
  }

  const apiUrl = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo) + "/contents/" + dbPath;
  const ghHeaders = {
    "Authorization": "Bearer " + token,
    "Accept": "application/vnd.github+json",
    "User-Agent": "SGJ-RAPOR-Netlify-Backend",
    "Content-Type": "application/json"
  };

  try {
    if (event.httpMethod === "GET") {
      const res = await fetch(apiUrl + "?ref=" + encodeURIComponent(branch), { headers: ghHeaders });
      if (res.status === 404) {
        return { statusCode: 200, headers, body: JSON.stringify({ ok: true, empty: true, data: null }) };
      }
      if (!res.ok) {
        const errText = await res.text();
        return { statusCode: res.status, headers, body: JSON.stringify({ ok: false, error: "GitHub GET Error (" + res.status + "): " + errText }) };
      }
      const fileObj = await res.json();
      const decodedStr = Buffer.from((fileObj.content || "").replace(/\s/g, ""), "base64").toString("utf8");
      const parsedData = JSON.parse(decodedStr);
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ ok: true, empty: false, sha: fileObj.sha, repo: owner + "/" + repo, data: parsedData })
      };
    }

    if (event.httpMethod === "POST") {
      const payload = JSON.parse(event.body || "{}");
      if (!payload || !Array.isArray(payload.students)) {
        return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: "Payload students tidak valid." }) };
      }
      const dbContent = JSON.stringify({
        updatedAt: payload.updatedAt || Date.now(),
        savedAtISO: new Date().toISOString(),
        school: payload.school || {},
        students: payload.students
      }, null, 2);
      const contentBase64 = Buffer.from(dbContent, "utf8").toString("base64");

      let lastError = "";
      for (let attempt = 1; attempt <= 3; attempt++) {
        let sha;
        const getRes = await fetch(apiUrl + "?ref=" + encodeURIComponent(branch), { headers: ghHeaders });
        if (getRes.ok) {
          const existing = await getRes.json();
          sha = existing.sha;
        }
        const putBody = {
          message: "Auto-Save Permanen SGJ-RAPOR (" + payload.students.length + " siswa)",
          content: contentBase64,
          branch: branch
        };
        if (sha) putBody.sha = sha;
        const putRes = await fetch(apiUrl, {
          method: "PUT",
          headers: ghHeaders,
          body: JSON.stringify(putBody)
        });
        if (putRes.ok) {
          const putData = await putRes.json();
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ ok: true, sha: putData.content && putData.content.sha, repo: owner + "/" + repo, count: payload.students.length })
          };
        }
        const errText = await putRes.text();
        lastError = "GitHub PUT Error (" + putRes.status + "): " + errText;
        if (putRes.status !== 409) break;
      }
      return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: lastError }) };
    }

    return { statusCode: 405, headers, body: JSON.stringify({ ok: false, error: "Method tidak didukung." }) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: err.message || "Server error" }) };
  }
};