import fs from 'node:fs';
import AdmZip from 'adm-zip';
import { test, expect } from '@playwright/test';
import {
  ORIGINAL_DOCX,
  REFERENCE_DOCX,
  filePayload,
  inspectDocx,
  pollJobDone,
} from './helpers/docx';

test.describe.serial('climate fixture acceptance pipeline', () => {
  let jobId: string | undefined;
  let outBuffer: Buffer;
  let outDocx: ReturnType<typeof inspectDocx>;
  let origDocx: ReturnType<typeof inspectDocx>;
  let report: any;

  test.beforeAll(async ({ request }) => {
    origDocx = inspectDocx(fs.readFileSync(ORIGINAL_DOCX));

    const res = await request.post('/api/convert', {
      multipart: {
        target: filePayload(ORIGINAL_DOCX, 'climate_original.docx'),
        reference: filePayload(REFERENCE_DOCX, 'climate_reference.docx'),
      },
    });
    expect(res.status()).toBe(202);
    jobId = (await res.json()).jobId as string;

    const jobData = await pollJobDone(request, jobId);
    report = jobData.report;

    const dlRes = await request.get(`/api/jobs/${jobId}/download`);
    expect(dlRes.status()).toBe(200);
    outBuffer = await dlRes.body();
    outDocx = inspectDocx(outBuffer);
  });

  test.afterAll(async ({ request }) => {
    if (jobId) {
      await request.delete(`/api/jobs/${jobId}`);
    }
  });

  test('output is a valid ZIP archive', () => {
    const zip = new AdmZip(outBuffer);
    expect(zip.getEntries().length).toBeGreaterThan(0);
  });

  test('output contains essential OOXML parts', () => {
    expect(outDocx.hasPart('word/document.xml')).toBe(true);
    expect(outDocx.hasPart('word/styles.xml')).toBe(true);
    expect(outDocx.hasPart('word/numbering.xml')).toBe(true);
    expect(outDocx.hasPart('word/_rels/document.xml.rels')).toBe(true);
    expect(outDocx.hasPart('[Content_Types].xml')).toBe(true);
  });

  test('text content is identical to original', () => {
    expect(outDocx.extractTextNodes()).toEqual(origDocx.extractTextNodes());
  });

  test('hyperlink relationships are preserved', () => {
    const origHyperlinks = origDocx.extractHyperlinks();
    const outHyperlinks = outDocx.extractHyperlinks();
    const origEntries = Object.entries(origHyperlinks);
    expect(origEntries.length).toBeGreaterThanOrEqual(6);
    for (const [id, target] of origEntries) {
      expect(outHyperlinks[id]).toBe(target);
    }
  });

  test('media entries are preserved', () => {
    const origMedia = origDocx.parts().filter((p) => p.includes('media'));
    const outMedia = new Set(outDocx.parts().filter((p) => p.includes('media')));
    for (const entry of origMedia) {
      expect(outMedia.has(entry)).toBe(true);
    }
  });

  test('page size matches reference (Legal 12240 x 20160)', () => {
    const sectPr = outDocx.extractFinalSectPr();
    const pgSzMatch = sectPr.match(/<w:pgSz\b[^>]*\/?>/);
    expect(pgSzMatch).not.toBeNull();
    expect(pgSzMatch![0]).toMatch(/\bw:w="12240"/);
    expect(pgSzMatch![0]).toMatch(/\bw:h="20160"/);
  });

  test('margins match formatting policy (top/left 720, right 360, bottom 288)', () => {
    const sectPr = outDocx.extractFinalSectPr();
    const pgMarMatch = sectPr.match(/<w:pgMar\b[^>]*\/?>/);
    expect(pgMarMatch).not.toBeNull();
    expect(pgMarMatch![0]).toMatch(/\bw:top="720"/);
    expect(pgMarMatch![0]).toMatch(/\bw:right="360"/);
    expect(pgMarMatch![0]).toMatch(/\bw:bottom="288"/);
    expect(pgMarMatch![0]).toMatch(/\bw:left="720"/);
  });

  test('header and footer references are removed from sectPr', () => {
    const sectPr = outDocx.extractFinalSectPr();
    expect(sectPr).not.toContain('w:headerReference');
    expect(sectPr).not.toContain('w:footerReference');
  });

  test('FT_* styles are injected into styles.xml', () => {
    const styleIds = outDocx.extractStyleIds();
    expect(styleIds.has('FT_body')).toBe(true);
    expect(styleIds.has('FT_list_item')).toBe(true);
  });

  test('change report matches §10 structure', () => {
    expect(report.sectionChanges).toEqual({
      pageSize: true,
      margins: true,
      headerFooterRemoved: true,
    });
    expect(Array.isArray(report.roles)).toBe(true);
    expect(report.roles.length).toBeGreaterThan(0);
    const roleNames = new Set(report.roles.map((r: any) => r.role));
    expect(roleNames.has('body')).toBe(true);
    expect(Array.isArray(report.warnings)).toBe(true);
    expect(report.classifier).toBe('fallback');
  });
});
