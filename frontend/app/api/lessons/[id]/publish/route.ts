import { NextRequest, NextResponse } from "next/server";
import { getLessonById, updateLesson } from "@/lib/lessonsStore";
import { getAllCategories } from "@/lib/categoriesStore";
import { uploadDocxToStorage } from "@/lib/docxStorage";
import { CATEGORY_LABELS } from "@/lib/types";

export const dynamic = "force-dynamic";

const BACKEND_URL = (
  process.env.BACKEND_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export async function POST(
  _request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    const lesson = await getLessonById(id);
    if (!lesson) {
      return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
    }

    const urlMatch = lesson.formattedDocxUrl?.match(/\/api\/jobs\/([^/]+)\//);
    const runId = lesson.latestRunId || (urlMatch ? urlMatch[1] : undefined);
    if (!runId) {
      return NextResponse.json(
        { error: "Format transfer must be completed before publishing" },
        { status: 400 }
      );
    }

    const pdfRes = await fetch(`${BACKEND_URL}/api/jobs/${runId}/pdf`, {
      method: "POST",
    });
    if (!pdfRes.ok) {
      const errData = await pdfRes.json().catch(() => ({}));
      return NextResponse.json(
        { error: errData.error || "Failed to convert DOCX to PDF" },
        { status: pdfRes.status }
      );
    }

    const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());

    const allCategories = await getAllCategories().catch(() => []);
    const matchedCat = allCategories.find(
      (c) => c.slug === lesson.category || c.id === lesson.category
    );
    const categoryFolder =
      matchedCat?.name ||
      CATEGORY_LABELS[lesson.category] ||
      lesson.series ||
      lesson.category ||
      "General";

    const rawBase = (lesson.originalFileName || `lesson-${lesson.number}`)
      .replace(/\.(docx|pdf)$/i, "")
      .trim();
    const pdfFileName = `${rawBase || `lesson-${lesson.number}`}.pdf`;
    const storagePath = `Lessons/${categoryFolder}/${pdfFileName}`;

    const pdfUrl =
      (await uploadDocxToStorage(storagePath, pdfBuffer, "pdfs", "application/pdf")) ||
      `/api/jobs/${runId}/pdf`;

    const updated = await updateLesson(id, {
      status: "published",
      pdfUrl,
    });

    return NextResponse.json({
      lesson: updated,
      pdfUrl,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to publish lesson" },
      { status: 500 }
    );
  }
}

