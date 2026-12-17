import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-static';

export async function GET() {
  const archive = resolve(process.cwd(), '../../artifacts/vocamori-extension.zip');
  try {
    const bytes = await readFile(archive);
    return new Response(bytes, {
      headers: {
        'Cache-Control': 'public, max-age=0',
        'Content-Type': 'application/zip',
      },
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return new Response(null, { status: 404 });
    }
    throw error;
  }
}
