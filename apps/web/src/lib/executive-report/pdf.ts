import fs from 'node:fs';
import path from 'node:path';

export function loadLogoDataUri(): string | null {
  const candidates = [
    path.join(process.cwd(), 'apps/web/src/app/(app)/assets/beElectricLogo.png'),
    path.join(process.cwd(), 'src/app/(app)/assets/beElectricLogo.png'),
  ];

  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const buffer = fs.readFileSync(candidate);
      return `data:image/png;base64,${buffer.toString('base64')}`;
    } catch {
      // try next candidate
    }
  }

  return null;
}

export async function htmlToPdfBuffer(html: string): Promise<Buffer> {
  const puppeteer = await import('puppeteer');
  const browser = await puppeteer.default.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 60_000 });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
