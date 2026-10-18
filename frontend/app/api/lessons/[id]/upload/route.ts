import { NextRequest, NextResponse } from "next/server";
import { getLessonById, updateLesson } from "@/lib/lessonsStore";
import { uploadDocxToStorage } from "@/lib/docxStorage";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    const lesson = await getLessonById(id);
    if (!lesson) {
      return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const filename = file.name || `lesson-${lesson.number}.docx`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const storageUrl = await uploadDocxToStorage(
      `original/${id}/${filename}`,
      buffer
    );
    if (!storageUrl) {
      return NextResponse.json(
        { error: "Failed to persist document in storage" },
        { status: 500 }
      );
    }

    const updated = await updateLesson(id, {
      originalFileName: filename,
      fileSizeBytes: file.size,
      originalDocxUrl: storageUrl,
      formatStatus: "needs_transfer",
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
