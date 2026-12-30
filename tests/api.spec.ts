import AdmZip from 'adm-zip';
import { test, expect } from '@playwright/test';
import {
  DOCX_MIME,
  ORIGINAL_DOCX,
  REFERENCE_DOCX,
  filePayload,
  inspectDocx,
  pollJobDone,
} from './helpers/docx';

const nonDocxZip = (() => {
  const zip = new AdmZip();
  zip.addFile('test.txt', Buffer.from('hello', 'utf8'));
  return zip.toBuffer();
})();

test('health check returns ok', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok' });
});

for (const [label, target, reference, expected] of [
  [
    'non-DOCX target',
    { name: 'file.txt', mimeType: 'text/plain', buffer: Buffer.from('plain text') },
    filePayload(REFERENCE_DOCX, 'ref.docx'),
    '.docx',
  ],
  [
    'non-DOCX reference',
    filePayload(ORIGINAL_DOCX, 'target.docx'),
    { name: 'ref.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4...') },
    '.docx',
  ],
  [
    'empty file',
    { name: 'empty.docx', mimeType: DOCX_MIME, buffer: Buffer.alloc(0) },
    filePayload(REFERENCE_DOCX, 'ref.docx'),
    'empty',
  ],
  [
    'corrupt DOCX',
    { name: 'corrupt.docx', mimeType: DOCX_MIME, buffer: Buffer.from('not a zip file at all') },
    filePayload(REFERENCE_DOCX, 'ref.docx'),
    'not a valid docx',
  ],
  [
    'ZIP missing word/document.xml',
    { name: 'not_docx.docx', mimeType: DOCX_MIME, buffer: nonDocxZip },
    filePayload(REFERENCE_DOCX, 'ref.docx'),
    'not a valid docx',
  ],
] as const) {
  test(`POST /api/convert rejects ${label}`, async ({ request }) => {
    const res = await request.post('/api/convert', { multipart: { target, reference } });
    expect(res.status()).toBe(400);
    const data = await res.json();
    expect((data.error || data.detail || '').toLowerCase()).toContain(expected);
  });
}

test('POST /api/convert accepts valid fixtures', async ({ request }) => {
  let jobId: string | undefined;
  try {
    const res = await request.post('/api/convert', {
      multipart: {
        target: filePayload(ORIGINAL_DOCX, 'target.docx'),
        reference: filePayload(REFERENCE_DOCX, 'reference.docx'),
      },
    });
    expect(res.status()).toBe(202);
    const data = await res.json();
    expect(typeof data.jobId).toBe('string');
    expect(data.jobId.length).toBeGreaterThan(0);
    jobId = data.jobId;
    await pollJobDone(request, jobId!);
  } finally {
    if (jobId) {
      await request.delete(`/api/jobs/${jobId}`);
    }
  }
});

test('GET /api/jobs returns 404 for unknown ID', async ({ request }) => {
  const res = await request.get('/api/jobs/non-existent-uuid');
  expect(res.status()).toBe(404);
  const data = await res.json();
  expect((data.error || data.detail || '').toLowerCase()).toContain('not found');
});

test('full job processing, download, original, and delete lifecycle', async ({ request }) => {
  let jobId: string | undefined;
  try {
    const res = await request.post('/api/convert', {
      multipart: {
        target: filePayload(ORIGINAL_DOCX, 'climate_original.docx'),
        reference: filePayload(REFERENCE_DOCX, 'climate_reference.docx'),
      },
    });
    expect(res.status()).toBe(202);
    jobId = (await res.json()).jobId as string;

    const data = await pollJobDone(request, jobId);
    expect(data.status).toBe('done');
    expect(data.error).toBeFalsy();
    expect(data.report).toBeDefined();
    expect(data.report.sectionChanges).toBeDefined();
    expect(data.report.roles).toBeDefined();
    expect(data.report.classifier).toBe('fallback');
    expect(data.downloadUrl).toBe(`/api/jobs/${jobId}/download`);

    const dlRes = await request.get(`/api/jobs/${jobId}/download`);
    expect(dlRes.status()).toBe(200);
    expect(dlRes.headers()['content-type'] ?? '').toContain('application/vnd.openxmlformats');

    const origRes = await request.get(`/api/jobs/${jobId}/original`);
    expect(origRes.status()).toBe(200);
    expect(origRes.headers()['content-type'] ?? '').toContain('application/vnd.openxmlformats');

    const docx = inspectDocx(await dlRes.body());
    expect(docx.hasPart('word/document.xml')).toBe(true);
    expect(docx.hasPart('word/styles.xml')).toBe(true);

    const delRes = await request.delete(`/api/jobs/${jobId}`);
    expect(delRes.status()).toBe(200);
    expect(await delRes.json()).toEqual({ status: 'deleted' });

    const goneRes = await request.get(`/api/jobs/${jobId}`);
    expect(goneRes.status()).toBe(404);
    jobId = undefined;
  } finally {
    if (jobId) {
      await request.delete(`/api/jobs/${jobId}`);
    }
  }
});

for (const [method, endpoint] of [
  ['get', '/api/jobs/missing-id/download'],
  ['get', '/api/jobs/missing-id/original'],
  ['delete', '/api/jobs/missing-id'],
  ['get', '/api/jobs/123/preview/middle/page-1.jpg'],
  ['post', '/api/jobs/missing-id/pdf'],
  ['get', '/api/jobs/missing-id/pdf'],
] as const) {
  test(`${method.toUpperCase()} ${endpoint} returns 404`, async ({ request }) => {
    const res = await request[method](endpoint);
    expect(res.status()).toBe(404);
  });
}
