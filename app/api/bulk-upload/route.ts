import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import prisma from '@/lib/prisma';
import { fallbackCo2Saved } from '@/lib/co2';
import { isAllowedListingImage, normalizeCategory, shopCanSell } from '@/lib/listing-rules';

interface ParseError { row: number; field: string; message: string; }

function parseCSV(text: string): { headers: string[]; rows: string[][]; errors: ParseError[] } {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l);
  if (lines.length < 2) return { headers: [], rows: [], errors: [{ row: 0, field: '', message: 'File is empty or has no data rows' }] };

  const parseLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { inQuotes = !inQuotes; continue; }
      if (ch === ',' && !inQuotes) { result.push(current.trim()); current = ''; continue; }
      current += ch;
    }
    result.push(current.trim());
    return result;
  };

  const headers = parseLine(lines[0]).map(h => h.toLowerCase().trim());
  const required = ['name', 'price'];
  const errors: ParseError[] = [];
  for (const req of required) {
    if (!headers.includes(req)) errors.push({ row: 0, field: req, message: `Missing required column: ${req}` });
  }
  if (errors.length > 0) return { headers, rows: [], errors };

  const rows: string[][] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseLine(lines[i]);
    if (cols.length === 0 || cols.every(c => !c)) continue;
    rows.push(cols);
  }
  return { headers, rows, errors };
}

const MAX_BYTES = 1024 * 1024;
const MAX_ROWS = 500;

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const shop = await prisma.shop.findUnique({ where: { ownerId: userId } });
    if (!shop) return NextResponse.json({ error: 'No shop found. Create a shop first.' }, { status: 400 });

    if (!shopCanSell(shop.status)) return NextResponse.json({ error: 'Your shop cannot publish listings. Please contact support.' }, { status: 403 });

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    if (!file) return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });

    if (typeof file === 'string' || file.size > MAX_BYTES) return NextResponse.json({ error: 'Please upload a CSV file under 1 MB' }, { status: 400 });

    const text = await file.text();
    const { headers, rows, errors } = parseCSV(text);
    if (errors.length > 0) return NextResponse.json({ error: errors[0].message, errors }, { status: 400 });

    if (rows.length > MAX_ROWS) return NextResponse.json({ error: `Please upload at most ${MAX_ROWS} rows at a time` }, { status: 400 });

    const nameIdx = headers.indexOf('name');
    const priceIdx = headers.indexOf('price');
    const descIdx = headers.indexOf('description');
    const catIdx = headers.indexOf('category');
    const stockIdx = headers.indexOf('stock');
    const weightIdx = headers.indexOf('weight');
    const imageIdx = headers.indexOf('image_url');

    const created: any[] = [];
    const rowErrors: ParseError[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 2;
      const name = row[nameIdx]?.trim();
      const priceRaw = row[priceIdx]?.trim();

      if (!name) { rowErrors.push({ row: rowNum, field: 'name', message: 'Name is required' }); continue; }
      if (name.length > 150) { rowErrors.push({ row: rowNum, field: 'name', message: 'Name is too long (150 characters max)' }); continue; }
      if (!priceRaw || !(Number(priceRaw) > 0) || Number(priceRaw) > 1_000_000) { rowErrors.push({ row: rowNum, field: 'price', message: 'Invalid price' }); continue; }

      const price = Math.round(Number(priceRaw) * 100) / 100;
      const description = (row[descIdx]?.trim() || name).slice(0, 5000);
      const categoryName = normalizeCategory(row[catIdx]);
      const stock = Number(row[stockIdx]?.trim() || '1');
      if (!Number.isInteger(stock) || stock < 1 || stock > 1000) { rowErrors.push({ row: rowNum, field: 'stock', message: 'Stock must be between 1 and 1000' }); continue; }
      const weight = Number(row[weightIdx]?.trim() || '0.5');
      if (!(weight > 0) || weight > 1000) { rowErrors.push({ row: rowNum, field: 'weight', message: 'Weight must be between 0 and 1000 kg' }); continue; }
      const imageUrl = row[imageIdx]?.trim() || '';
      if (imageUrl && !isAllowedListingImage(imageUrl)) { rowErrors.push({ row: rowNum, field: 'image_url', message: 'Upload photos to CircuCity first; links to other sites are not supported' }); continue; }
      const co2Saved = fallbackCo2Saved({ name, description, category: categoryName, weight });

      try {
        const product = await prisma.product.create({
          data: {
            name, description, price, inventory: stock, weight,
            co2Saved, images: imageUrl ? [imageUrl] : [],
            shop: { connect: { id: shop.id } }, status: 'ACTIVE',
            category: { connectOrCreate: { where: { name: categoryName }, create: { name: categoryName } } },
          },
        });
        created.push({ id: product.id, name: product.name, price: product.price });
      } catch (e: any) {
        console.error('Bulk upload row failed:', e?.message);
        rowErrors.push({ row: rowNum, field: '', message: 'This row could not be saved' });
      }
    }

    return NextResponse.json({
      success: true,
      created: created.length,
      total: rows.length,
      products: created.slice(0, 10),
      errors: rowErrors.length > 0 ? rowErrors : undefined,
    });
  } catch (e: any) {
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
