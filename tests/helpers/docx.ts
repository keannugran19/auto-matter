import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { expect, type APIRequestContext } from '@playwright/test';

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const FIXTURES_DIR = path.resolve(__dirname, '../../backend/tests/fixtures');
export const ORIGINAL_DOCX = path.join(FIXTURES_DIR, 'climate_original.docx');
export const REFERENCE_DOCX = path.join(FIXTURES_DIR, 'climate_reference.docx');

export function filePayload(filePath: string, overrideName?: string) {
  return {
    name: overrideName ?? path.basename(filePath),
    mimeType: DOCX_MIME,
    buffer: fs.readFileSync(filePath),
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export async function pollJobDone(request: APIRequestContext, jobId: string) {
  let latest: any = null;
  await expect
    .poll(
      async () => {
        const res = await request.get(`/api/jobs/${jobId}`);
        expect(res.status()).toBe(200);
        latest = await res.json();
        if (latest.status === 'error') {
          throw new Error(`Job ${jobId} failed: ${latest.error ?? 'unknown error'}`);
        }
        return latest.status;
      },
      { timeout: 30_000, intervals: [150, 300, 500] },
    )
    .toBe('done');
  return latest;
}

export function inspectDocx(buffer: Buffer) {
  const zip = new AdmZip(buffer);
  const entryNames = zip.getEntries().map((e) => e.entryName);
  const entrySet = new Set(entryNames);
  const readText = (partName: string): string => zip.readAsText(partName);

  return {
    parts: () => entryNames,
    hasPart: (partName: string) => entrySet.has(partName),
    extractTextNodes: () =>
      // Boundary after w:t prevents matching <w:tbl>, <w:tab/>, <w:tr>, <w:tc>.
      [...readText('word/document.xml').matchAll(/<w:t(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/w:t>)/g)].map(
        (m) => (m[1] === undefined ? '' : decodeXmlEntities(m[1])),
      ),
    extractHyperlinks: () => {
      const hyperlinks: Record<string, string> = {};
      for (const m of readText('word/_rels/document.xml.rels').matchAll(/<Relationship\b([^>]*)\/?>/g)) {
        const attrs = Object.fromEntries(
          [...m[1].matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map((a) => [a[1], decodeXmlEntities(a[3])]),
        );
        if (attrs.Type?.toLowerCase().includes('hyperlink') && attrs.Id) {
          hyperlinks[attrs.Id] = attrs.Target ?? '';
        }
      }
      return hyperlinks;
    },
    extractFinalSectPr: () => {
      const xml = readText('word/document.xml');
      const bodyXml = xml.match(/<w:body\b[^>]*>([\s\S]*)<\/w:body>/)?.[1] ?? xml;
      return bodyXml.match(/<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/g)?.at(-1) ?? '';
    },
    extractStyleIds: () =>
      new Set(
        [...readText('word/styles.xml').matchAll(/<w:style\b[^>]*\bw:styleId=(["'])([^"']+)\1/g)].map((m) =>
          decodeXmlEntities(m[2]),
        ),
      ),
  };
}
