import { NextRequest, NextResponse } from "next/server";
import {
  getLessonById,
  updateLesson,
  createLesson,
  getRunById,
  updateRun,
} from "@/lib/lessonsStore";
import { getAllCategories } from "@/lib/categoriesStore";
import { uploadDocxToStorage } from "@/lib/docxStorage";
import { CATEGORY_LABELS } from "@/lib/types";

export const dynamic = "force-dynamic";

const BACKEND_URL = (
  process.env.BACKEND_URL || "http://localhost:8000"
).replace(/\/+$/, "");

function deriveTitleFromFileName(fileName: string, fallbackNumber?: number): string {
  const cleaned = fileName
    .replace(/\.docx$/i, "")
    .replace(/^restyled[-_\s]*/i, "")
    .replace(/^(?:lesson\s*\d+|nb-\d+|mt-\d+|ld-\d+)[_\s-]*/i, "")
    .replace(/[_-]+/g, " ")
    .trim();
  if (cleaned) return cleaned;
  const base = fileName.replace(/\.docx$/i, "").replace(/[_-]+/g, " ").trim();
  return base || (fallbackNumber ? `Lesson ${fallbackNumber}` : "Untitled Lesson");
}

export async function POST(
  request: NextRequest,
  props: { params: Promise<{ id: string; runId: string }> }
) {
  try {
    const { id, runId } = await props.params;
    const body = await request.json().catch(() => ({}));

    const rawFileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
    const normalizedFileName = rawFileName
      ? `${rawFileName.replace(/\.docx$/i, "").trim()}.docx`
      : undefined;

    const rawTitle = typeof body.title === "string" ? body.title.trim() : "";
    const hasSummary = typeof body.summary === "string";
    const summaryValue = hasSummary ? body.summary.trim() : undefined;

    const rawCategory =
      typeof body.category === "string" && body.category.trim()
        ? body.category.trim()
        : undefined;

    const allCategories = await getAllCategories().catch(() => []);
    const matchedCat = rawCategory
      ? allCategories.find(
          (c) => c.slug === rawCategory || c.id === rawCategory || c.name === rawCategory
        )
      : undefined;

    // Identifier (slug) -> category; Category Name -> series
    const targetCategory = matchedCat ? matchedCat.slug : rawCategory;
    const targetSeries = matchedCat
      ? matchedCat.name
      : typeof body.series === "string" && body.series.trim()
      ? body.series.trim()
      : targetCategory
      ? CATEGORY_LABELS[targetCategory] || targetCategory
      : undefined;

    const existingLesson = id && id !== "general" ? await getLessonById(id) : null;

    let formattedDocxUrl =
      existingLesson?.formattedDocxUrl &&
      /^https?:\/\//i.test(existingLesson.formattedDocxUrl)
        ? existingLesson.formattedDocxUrl
        : `/api/jobs/${runId}/download`;

    if (!/^https?:\/\//i.test(formattedDocxUrl)) {
      try {
        const dlRes = await fetch(`${BACKEND_URL}/api/jobs/${runId}/download`, {
          cache: "no-store",
        });
        if (dlRes.ok) {
          const buf = Buffer.from(await dlRes.arrayBuffer());
          const fileForStorage =
            normalizedFileName ||
            existingLesson?.originalFileName ||
            "document.docx";
          const restyledName = fileForStorage.startsWith("restyled-")
            ? fileForStorage
            : `restyled-${fileForStorage}`;
          const storageUrl = await uploadDocxToStorage(
            `restyled/${runId}/${restyledName}`,
            buf
          );
          if (storageUrl) {
            formattedDocxUrl = storageUrl;
          }
        }
      } catch {
        // Fall back to /api/jobs/:runId/download proxy
      }
    }

    let updatedLesson;
    if (existingLesson) {
      const patch: Record<string, any> = {
        status: "ready",
        formatStatus: "formatted",
        latestRunId: runId,
        formattedDocxUrl,
      };
      if (targetCategory) patch.category = targetCategory;
      if (targetSeries) patch.series = targetSeries;
      if (normalizedFileName) patch.originalFileName = normalizedFileName;
      if (rawTitle) patch.title = rawTitle;
      if (summaryValue !== undefined) patch.summary = summaryValue;

      updatedLesson = await updateLesson(existingLesson.id, patch);
    } else {
      const fileForCreate = normalizedFileName || "document.docx";
      const categorySlug = targetCategory || "new_believers";
      const seriesName =
        targetSeries || CATEGORY_LABELS[categorySlug] || categorySlug;

      updatedLesson = await createLesson({
        category: categorySlug,
        series: seriesName,
        originalFileName: fileForCreate,
        title: rawTitle || deriveTitleFromFileName(fileForCreate),
        summary: summaryValue ?? "",
        status: "ready",
        formatStatus: "formatted",
        latestRunId: runId,
        formattedDocxUrl,
      });
    }

    const runPatch: Record<string, any> = {};
    if (normalizedFileName) runPatch.targetFile = normalizedFileName;
    if (updatedLesson?.id) runPatch.lessonId = updatedLesson.id;

    const run =
      Object.keys(runPatch).length > 0
        ? (await updateRun(runId, runPatch)) || (await getRunById(runId))
        : await getRunById(runId);

    return NextResponse.json({
      lesson: updatedLesson,
      run,
      message: `Lesson ${updatedLesson?.number ?? ""} saved with format transfer`,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
