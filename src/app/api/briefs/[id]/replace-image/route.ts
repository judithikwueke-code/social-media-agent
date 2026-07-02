import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const fileName = formData.get('fileName') as string | null;

  if (!file || !fileName) {
    return NextResponse.json({ error: 'file and fileName required' }, { status: 400 });
  }

  const imagePattern = /^(hook|outro|broll_\d+)\.(webp|jpg|jpeg|png)$/;
  const videoPattern = /^(hook|outro|broll_\d+)\.(mp4|webm|mov|m4v|avi|mkv)$/;
  if (!imagePattern.test(fileName) && !videoPattern.test(fileName)) {
    return NextResponse.json({ error: 'Invalid fileName' }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const dir = path.join(process.cwd(), 'public', 'generated', 'images', params.id);
  fs.mkdirSync(dir, { recursive: true });

  // Normalise image extensions to .webp; keep video extensions as-is
  const isVideo = videoPattern.test(fileName);
  const saveName = isVideo ? fileName : fileName.replace(/\.(jpg|jpeg|png)$/, '.webp');
  const filePath = path.join(dir, saveName);
  fs.writeFileSync(filePath, buffer);

  return NextResponse.json({ ok: true, imageUrl: `/generated/images/${params.id}/${saveName}?t=${Date.now()}` });
}
