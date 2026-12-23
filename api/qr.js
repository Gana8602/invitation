import QRCode from 'qrcode';
import sharp from 'sharp';

export default async function handler(req, res) {
  const token = String(req.query.token || '').trim();
  const total = Math.max(1, parseInt(String(req.query.total || '1'), 10) || 1);

  if (!token || token.length < 8) {
    res.status(400).send('Invalid token');
    return;
  }

  try {
    const W = 600;
    const H = 680;
    const qrSize = 360;

    // 1. Generate crisp QR code buffer
    const qrBuffer = await QRCode.toBuffer(token, {
      type: 'png',
      width: qrSize,
      margin: 2,
      color: {
        dark: '#4f3a24',
        light: '#faf7f4',
      },
    });

    // 2. Build matching #e9dfd5 card with double gold border + minimal text
    const cardSvg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${W}" height="${H}" fill="#e9dfd5"/>
  <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="#8b6a3e" stroke-width="4"/>
  <rect x="30" y="30" width="${W - 60}" height="${H - 60}" fill="none" stroke="#8b6a3e" stroke-width="1.5"/>

  <text x="${W / 2}" y="96" text-anchor="middle" font-family="sans-serif" font-size="38" font-weight="700" fill="#6d5439">Amjad &amp; Noor</text>
  <text x="${W / 2}" y="132" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="600" letter-spacing="3" fill="#8b6a3e">WEDDING ENTRY PASS</text>

  <rect x="${(W - qrSize - 24) / 2}" y="168" width="${qrSize + 24}" height="${qrSize + 24}" rx="8" fill="#faf7f4"/>

  <text x="${W / 2}" y="612" text-anchor="middle" font-family="sans-serif" font-size="28" font-weight="700" fill="#6d5439">Total Guests: ${total}</text>
</svg>`;

    const finalPng = await sharp(Buffer.from(cardSvg))
      .composite([
        {
          input: qrBuffer,
          left: Math.round((W - qrSize) / 2),
          top: 180,
        },
      ])
      .png({ quality: 92 })
      .toBuffer();

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    res.status(200).send(finalPng);
  } catch (err) {
    res.status(500).send('Failed to generate styled QR card');
  }
}
