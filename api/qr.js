import QRCode from 'qrcode';

export default async function handler(req, res) {
  const token = String(req.query.token || '').trim();
  if (!token || token.length < 8) {
    res.status(400).send('Invalid token');
    return;
  }

  try {
    const pngBuffer = await QRCode.toBuffer(token, {
      type: 'png',
      width: 600,
      margin: 4,
      color: {
        dark: '#4f3a24',
        light: '#ffffff',
      },
    });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    res.status(200).send(pngBuffer);
  } catch (err) {
    res.status(500).send('Failed to generate QR code');
  }
}
