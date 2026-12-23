const SUPABASE_URL = 'https://yffaasbjvqthjcuziedi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_BoxRzt9viOgqvnNjofqF-g_LJLyOrGe';
const SITE_URL = 'https://invitation-eight-ebon.vercel.app';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default async function handler(req, res) {
  const token = String(req.query.token || '').trim();
  let title = 'Amjad & Noor — Wedding Entry Pass';
  let description = 'Thursday, 14 January 2027 · 7:00 PM · Rixos Gulf Hotel Doha';
  let imageUrl = `${SITE_URL}/assets/og-preview.jpeg`;
  const pageUrl = `${SITE_URL}/pass/${encodeURIComponent(token)}`;

  if (token) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_passes_by_token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
        body: JSON.stringify({ p_pass_token: token }),
      });

      if (r.ok) {
        const data = await r.json();
        if (data && data.qr_token) {
          const total = data.total_guests || 1;
          const accCount = Array.isArray(data.accompanying_guests)
            ? data.accompanying_guests.length
            : 0;
          title = `Entry Pass: ${data.primary_guest_name} (Total: ${total})`;
          description = `Primary Guest: ${data.primary_guest_name} · Accompanying: ${accCount} · Total: ${total} · Rixos Gulf Hotel Doha`;
          imageUrl = `${SITE_URL}/api/qr?token=${encodeURIComponent(data.qr_token)}&total=${total}`;
        }
      }
    } catch {
      // Fallback to default preview
    }
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)}</title>
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Amjad & Noor">
  <meta property="og:url" content="${escapeHtml(pageUrl)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${escapeHtml(imageUrl)}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="600">
  <meta property="og:image:height" content="680">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}">
</head>
<body>
  <p>Loading entry pass for ${escapeHtml(title)}...</p>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  res.status(200).send(html);
}
