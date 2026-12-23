import QRCode from 'qrcode';
import sharp from 'sharp';

const SITE_URL = 'https://invitation-eight-ebon.vercel.app';

export default async function handler(req, res) {
  const token = String(req.query.token || '').trim();
  const total = Math.max(1, parseInt(String(req.query.total || '1'), 10) || 1);

  if (!token || token.length < 8) {
    res.status(400).send('Invalid token');
    return;
  }

  try {
    const W = 600;
    const H = 640;
    const qrSize = 380;

    // 1. Crisp QR code
    const qrBuffer = await QRCode.toBuffer(token, {
      type: 'png',
      width: qrSize,
      margin: 2,
      color: {
        dark: '#4f3a24',
        light: '#faf7f4',
      },
    });

    // 2. Pure vector background + double gold border (NO SVG <text> so zero tofu boxes on Vercel)
    const frameSvg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" fill="#e9dfd5"/>
  <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="#8b6a3e" stroke-width="4"/>
  <rect x="30" y="30" width="${W - 60}" height="${H - 60}" fill="none" stroke="#8b6a3e" stroke-width="1.5"/>
  <rect x="${(W - qrSize - 24) / 2}" y="176" width="${qrSize + 24}" height="${qrSize + 24}" rx="10" fill="#faf7f4"/>
</svg>`;

    const composites = [
      {
        input: qrBuffer,
        left: Math.round((W - qrSize) / 2),
        top: 188,
      },
    ];

    // 3. Overlay pre-rasterized header PNG (Amjad & Noor / WEDDING ENTRY PASS)
    try {
      const hdrRes = await fetch(`${SITE_URL}/assets/qr-header.png`);
      if (hdrRes.ok) {
        const hdrBuf = Buffer.from(await hdrRes.arrayBuffer());
        composites.push({ input: hdrBuf, left: 0, top: 38 });
      }
    } catch {
      // Fallback cleanly to bordered QR if header fetch fails
    }

    const finalPng = await sharp(Buffer.from(frameSvg))
      .composite(composites)
      .png({ quality: 92 })
      .toBuffer();

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    res.status(200).send(finalPng);
  } catch {
    res.status(500).send('Failed to generate styled QR card');
  }
}
