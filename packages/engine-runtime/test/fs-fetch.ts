// fetch() over the local file system for Node tests (404 for missing files).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function fsFetch(root: string, opts: { missing?: string[]; corrupt?: string[] } = {}): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    const rel = url.replace(/^\/+/, '');
    if (opts.missing?.some((m) => rel.endsWith(m))) return new Response('not found', { status: 404 });
    try {
      let body = new Uint8Array(await readFile(join(root, rel)));
      if (opts.corrupt?.some((c) => rel.endsWith(c))) body = body.map((b, i) => (i === 0 ? b ^ 0xff : b));
      return new Response(body, { status: 200 });
    } catch {
      return new Response('not found', { status: 404 });
    }
  }) as typeof fetch;
}
