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

export function makeNonDocxZip(): Buffer {
  const zip = new AdmZip();
  zip.addFile('test.txt', Buffer.from('hello', 'utf8'));
  return zip.toBuffer();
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

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(attrText)) !== null) {
    attrs[match[1]] = decodeXmlEntities(match[3]);
  }
  return attrs;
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
    parts(): string[] {
      return entryNames;
    },
    hasPart(partName: string): boolean {
      return entrySet.has(partName);
    },
    readText,
    extractTextNodes(): string[] {
      const xml = readText('word/document.xml');
      const nodes: string[] = [];
      // Boundary after w:t prevents matching <w:tbl>, <w:tab/>, <w:tr>, <w:tc>.
      const re = /<w:t(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/w:t>)/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(xml)) !== null) {
        nodes.push(match[1] === undefined ? '' : decodeXmlEntities(match[1]));
      }
      return nodes;
    },
    extractHyperlinks(): Record<string, string> {
      const relsXml = readText('word/_rels/document.xml.rels');
      const hyperlinks: Record<string, string> = {};
      const re = /<Relationship\b([^>]*)\/?>/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(relsXml)) !== null) {
        const attrs = parseAttributes(match[1]);
        if (attrs.Type?.toLowerCase().includes('hyperlink') && attrs.Id) {
          hyperlinks[attrs.Id] = attrs.Target ?? '';
        }
      }
      return hyperlinks;
    },
    extractFinalSectPr(): string {
      const xml = readText('word/document.xml');
      const bodyMatch = xml.match(/<w:body\b[^>]*>([\s\S]*)<\/w:body>/);
      const bodyXml = bodyMatch ? bodyMatch[1] : xml;
      const matches = bodyXml.match(/<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/g);
      return matches ? matches[matches.length - 1] : '';
    },
    extractStyleIds(): Set<string> {
      const xml = readText('word/styles.xml');
      const ids = new Set<string>();
      const re = /<w:style\b[^>]*\bw:styleId=(["'])([^"']+)\1/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(xml)) !== null) {
        ids.add(decodeXmlEntities(match[2]));
      }
      return ids;
    },
  };
}
