import { createServiceClient } from "./supabase/server";

const DOCX_BUCKET = "docx";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const ensuredBuckets = new Set<string>();

async function ensureBucket(bucket: string) {
  if (ensuredBuckets.has(bucket)) return;
  const db = createServiceClient();
  const { data: buckets } = await db.storage.listBuckets();
  if (!buckets?.some((b) => b.id === bucket)) {
    await db.storage.createBucket(bucket, { public: true });
  }
  ensuredBuckets.add(bucket);
}

export async function uploadDocxToStorage(
  storagePath: string,
  buffer: Buffer,
  bucket = DOCX_BUCKET,
  contentType = DOCX_MIME
): Promise<string | null> {
  try {
    await ensureBucket(bucket);
    const db = createServiceClient();
    const cleanPath = storagePath.replace(/^\/+/, "");
    const { error } = await db.storage.from(bucket).upload(cleanPath, buffer, {
      contentType,
      upsert: true,
    });
    if (error) {
      console.error("[docxStorage] Upload error:", error.message);
      return null;
    }
    const { data } = db.storage.from(bucket).getPublicUrl(cleanPath);
    return data?.publicUrl || null;
  } catch (err) {
    console.error("[docxStorage] Unexpected error:", err);
    return null;
  }
}

export async function deleteDocxPrefix(
  prefix: string,
  bucket = DOCX_BUCKET
): Promise<void> {
  try {
    const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");
    if (!cleanPrefix) return;
    const db = createServiceClient();
    const { data } = await db.storage
      .from(bucket)
      .list(cleanPrefix, { limit: 100 });
    if (data?.length) {
      await db.storage
        .from(bucket)
        .remove(data.map((f) => `${cleanPrefix}/${f.name}`));
    }
  } catch (err) {
    console.error("[docxStorage] Delete error:", err);
  }
}

export async function persistRunDocx(
  runId: string,
  fileName: string,
  backendUrl: string
): Promise<string | null> {
  try {
    const res = await fetch(`${backendUrl}/api/jobs/${runId}/download`, { cache: "no-store" });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const restyledName = fileName.startsWith("restyled-") ? fileName : `restyled-${fileName}`;
    return await uploadDocxToStorage(`restyled/${runId}/${restyledName}`, buf);
  } catch {
    return null;
  }
}

