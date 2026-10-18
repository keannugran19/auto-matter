import { createServiceClient } from "./supabase/server";

const DOCX_BUCKET = "docx";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

let bucketEnsured = false;

async function ensureDocxBucket() {
  if (bucketEnsured) return;
  const db = createServiceClient();
  const { data: buckets } = await db.storage.listBuckets();
  if (!buckets?.some((b) => b.id === DOCX_BUCKET)) {
    await db.storage.createBucket(DOCX_BUCKET, { public: true });
  }
  bucketEnsured = true;
}

export async function uploadDocxToStorage(
  storagePath: string,
  buffer: Buffer
): Promise<string | null> {
  try {
    await ensureDocxBucket();
    const db = createServiceClient();
    const cleanPath = storagePath.replace(/^\/+/, "");
    const { error } = await db.storage.from(DOCX_BUCKET).upload(cleanPath, buffer, {
      contentType: DOCX_MIME,
      upsert: true,
    });
    if (error) {
      console.error("[docxStorage] Upload error:", error.message);
      return null;
    }
    const { data } = db.storage.from(DOCX_BUCKET).getPublicUrl(cleanPath);
    return data?.publicUrl || null;
  } catch (err) {
    console.error("[docxStorage] Unexpected error:", err);
    return null;
  }
}

