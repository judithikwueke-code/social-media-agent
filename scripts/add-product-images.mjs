/**
 * Add product screenshot images to a product in the DB.
 * Usage: node scripts/add-product-images.mjs <productId> <imageUrl1> [imageUrl2] ...
 *
 * Example:
 *   node scripts/add-product-images.mjs cmo8kq10e0000rggdi56ilv8x \
 *     https://example.com/mat1.jpg \
 *     https://example.com/mat2.jpg
 *
 * Images are stored as type 'product_screenshot' and used as b-roll in videos.
 */

import path from 'path';
import fs from 'fs';
import https from 'https';
import http from 'http';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const [,, productId, ...imageUrls] = process.argv;

if (!productId || imageUrls.length === 0) {
  console.error('Usage: node scripts/add-product-images.mjs <productId> <url1> [url2] ...');
  process.exit(1);
}

// Dynamically import Prisma (needs to be compiled, use ts-node or run via tsx)
// We use require via a CJS bridge to avoid needing tsx
const prismaClientPath = path.join(ROOT, 'node_modules', '.prisma', 'client');

async function downloadAndSave(url, destPath) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;
    const file = fs.createWriteStream(destPath);
    protocol.get(url, { rejectUnauthorized: false }, (res) => {
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
    }).on('error', (err) => { fs.unlink(destPath, () => {}); reject(err); });
  });
}

async function main() {
  // Save images locally first
  const savedUrls = [];
  const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

  for (let i = 0; i < imageUrls.length; i++) {
    const url = imageUrls[i];

    if (url.startsWith('http')) {
      // Download to public/generated/products/
      const ext = url.split('.').pop()?.split('?')[0] ?? 'jpg';
      const filename = `${productId}_screenshot_${i}.${ext}`;
      const localDir = path.join(ROOT, 'public', 'generated', 'products');
      fs.mkdirSync(localDir, { recursive: true });
      const localPath = path.join(localDir, filename);

      console.log(`Downloading ${url} ...`);
      await downloadAndSave(url, localPath);
      const savedUrl = `${APP_URL}/generated/products/${filename}`;
      savedUrls.push(savedUrl);
      console.log(`  → saved as ${savedUrl}`);
    } else if (url.startsWith('/') || url.startsWith('./')) {
      // Local file path — copy to public/generated/products/
      const ext = path.extname(url) || '.jpg';
      const filename = `${productId}_screenshot_${i}${ext}`;
      const destDir = path.join(ROOT, 'public', 'generated', 'products');
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(url, path.join(destDir, filename));
      savedUrls.push(`${APP_URL}/generated/products/${filename}`);
      console.log(`  → copied as ${filename}`);
    } else {
      savedUrls.push(url);
    }
  }

  // Register in DB via Prisma
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();

  try {
    // Clear existing screenshots for this product
    const deleted = await prisma.productImage.deleteMany({
      where: { productId, type: 'product_screenshot' },
    });
    if (deleted.count > 0) {
      console.log(`Removed ${deleted.count} existing product screenshots`);
    }

    // Add new ones
    for (let i = 0; i < savedUrls.length; i++) {
      await prisma.productImage.create({
        data: {
          productId,
          type: 'product_screenshot',
          url: savedUrls[i],
          label: `Product screenshot ${i + 1}`,
        },
      });
    }

    console.log(`\nAdded ${savedUrls.length} product screenshot(s) to product ${productId}`);
    console.log('These will be used as b-roll in the next pipeline run.');

    const product = await prisma.product.findUnique({ where: { id: productId }, select: { name: true } });
    console.log(`Product: ${product?.name}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(e => { console.error(e.message); process.exit(1); });
