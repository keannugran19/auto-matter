import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { getAllRuns, createRun, getLessonById, updateLesson, createLesson } from "@/lib/lessonsStore";
import { getAllCategories } from "@/lib/categoriesStore";
import { uploadDocxToStorage } from "@/lib/docxStorage";
import { Category, CATEGORY_LABELS, Lesson } from "@/lib/types";

export const dynamic = "force-dynamic";

const BACKEND_URL = (
  process.env.BACKEND_URL || "http://localhost:8000"
).replace(/\/+$/, "");

const JOBS_ROOT = "/tmp/auto_matter_jobs";

function findCachedJobFile(fileName: "reference.docx" | "target.docx"): Buffer | null {
  try {
    const defaultPath = path.join(JOBS_ROOT, `default_${fileName}`);
    if (fs.existsSync(defaultPath)) {
      return fs.readFileSync(defaultPath);
    }
    if (!fs.existsSync(JOBS_ROOT)) return null;
    const dirs = fs
      .readdirSync(JOBS_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => {
        const candidate = path.join(JOBS_ROOT, d.name, fileName);
        return fs.existsSync(candidate)
          ? { candidate, mtime: fs.statSync(candidate).mtimeMs }
          : null;
      })
      .filter((x): x is { candidate: string; mtime: number } => x !== null)
      .sort((a, b) => b.mtime - a.mtime);
    return dirs.length > 0 ? fs.readFileSync(dirs[0].candidate) : null;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const runs = await getAllRuns();
    return NextResponse.json(runs);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let targetFileName = "target.docx";
    let referenceFileName = "reference.docx";
    let lessonId: string | undefined;
    let category: Category = "new_believers";
    let classifier: "heuristic" | "gemini" = "gemini";
    let apiKey: string | undefined;

    let formData: FormData;
    if (contentType.includes("multipart/form-data")) {
      formData = await request.formData();
      const targetFile = formData.get("target") as File | null;
      const refFile = formData.get("reference") as File | null;
      if (targetFile) targetFileName = targetFile.name;
      if (refFile) referenceFileName = refFile.name;
      lessonId = formData.get("lessonId")?.toString();
      const cat = formData.get("category")?.toString();
      if (cat) {
        category = cat;
      }
      const c = formData.get("classifier")?.toString();
      if (c === "heuristic" || c === "gemini") classifier = c;
      apiKey = formData.get("api_key")?.toString();
    } else {
      formData = new FormData();
      const json = await request.json().catch(() => ({}));
      if (json.targetFileName) targetFileName = json.targetFileName;
      if (json.referenceFileName) referenceFileName = json.referenceFileName;
      if (json.lessonId) lessonId = json.lessonId;
      if (json.category) {
        category = json.category;
      }
      if (json.classifier) classifier = json.classifier;
      if (json.apiKey) {
        apiKey = json.apiKey;
        formData.set("api_key", apiKey!);
      }
    }

    const allCategories = await getAllCategories().catch(() => []);
    const matchedCat = allCategories.find(
      (c) => c.slug === category || c.id === category || c.name === category
    );
    const categorySlug = matchedCat ? matchedCat.slug : category;
    const seriesName = matchedCat
      ? matchedCat.name
      : CATEGORY_LABELS[categorySlug] || categorySlug;

    let activeLesson: Lesson | null = null;
    if (lessonId) {
      activeLesson = await getLessonById(lessonId);
      if (activeLesson && activeLesson.originalFileName && !formData.has("target")) {
        targetFileName = activeLesson.originalFileName;
      }
    } else {
      let number: number | undefined;
      const numMatch = targetFileName.match(/(?:lesson\s*|nb-|mt-|ld-)?(\d+)/i);
      if (numMatch) {
        number = parseInt(numMatch[1], 10);
      }

      let title = targetFileName
        .replace(/\.docx$/i, "")
        .replace(/^(?:lesson\s*\d+|nb-\d+|mt-\d+|ld-\d+)[_\s-]*/i, "")
        .replace(/[_-]+/g, " ")
        .trim();

      if (!title) {
        title = number ? `Lesson ${number}` : "Untitled Lesson";
      }

      const catPrefix =
        categorySlug === "mentoring"
          ? "mt"
          : categorySlug === "leadership"
          ? "ld"
          : categorySlug === "new_believers"
          ? "nb"
          : categorySlug;
      const customId = number ? `${catPrefix}-${number}` : undefined;

      const existingLesson = customId ? await getLessonById(customId) : null;
      if (existingLesson) {
        lessonId = existingLesson.id;
        activeLesson = existingLesson;
      } else {
        const newLesson = await createLesson({
          id: customId,
          number,
          category: categorySlug,
          title,
          series: seriesName,
          originalFileName: targetFileName,
          status: "draft",
          formatStatus: "needs_transfer",
        });
        lessonId = newLesson.id;
        activeLesson = newLesson;
      }
    }

    // Handle reference file caching / fallback
    const refEntry = formData.get("reference") as File | null;
    if (refEntry) {
      try {
        fs.mkdirSync(JOBS_ROOT, { recursive: true });
        const buf = Buffer.from(await refEntry.arrayBuffer());
        fs.writeFileSync(path.join(JOBS_ROOT, "default_reference.docx"), buf);
      } catch {
        // ignore cache write failure
      }
    } else {
      const cachedRef = findCachedJobFile("reference.docx");
      if (cachedRef) {
        formData.set(
          "reference",
          new Blob([new Uint8Array(cachedRef)]),
          referenceFileName || "reference.docx"
        );
      }
    }

    // Handle target file persistence to Supabase Storage or auto-fetch on re-run
    let uploadedOriginalUrl: string | null = null;
    let uploadedTargetSize: number | undefined;
    const targetEntry = formData.get("target") as File | null;
    if (targetEntry) {
      const targetBuf = Buffer.from(await targetEntry.arrayBuffer());
      uploadedTargetSize = targetBuf.byteLength;
      if (lessonId) {
        uploadedOriginalUrl = await uploadDocxToStorage(
          `original/${lessonId}/${targetFileName}`,
          targetBuf
        );
      }
    } else {
      let restoredTarget: Buffer | null = null;
      if (
        activeLesson?.originalDocxUrl &&
        /^https?:\/\//i.test(activeLesson.originalDocxUrl)
      ) {
        try {
          const storageRes = await fetch(activeLesson.originalDocxUrl, {
            cache: "no-store",
          });
          if (storageRes.ok) {
            restoredTarget = Buffer.from(await storageRes.arrayBuffer());
          }
        } catch {
          // fall back to local cache
        }
      }
      if (!restoredTarget) {
        restoredTarget = findCachedJobFile("target.docx");
      }
      if (restoredTarget) {
        formData.set(
          "target",
          new Blob([new Uint8Array(restoredTarget)]),
          targetFileName || "target.docx"
        );
      }
    }

    if (!formData.has("target") || !formData.has("reference")) {
      return NextResponse.json(
        {
          error:
            "Both target and reference .docx files are required to run format transfer.",
        },
        { status: 400 }
      );
    }

    let backendJobId: string;
    try {
      if (lessonId) formData.set("lesson_id", lessonId);
      const backendRes = await fetch(`${BACKEND_URL}/api/convert`, {
        method: "POST",
        body: formData,
      });
      if (!backendRes.ok) {
        const errData = await backendRes.json().catch(() => ({}));
        return NextResponse.json(
          {
            error:
              errData.error ||
              errData.detail ||
              "Format transfer conversion failed",
          },
          { status: backendRes.status }
        );
      }
      const data = await backendRes.json();
      backendJobId = data.jobId;
    } catch {
      return NextResponse.json(
        {
          error:
            "Format transfer engine is unreachable. Please ensure the backend service is running.",
        },
        { status: 503 }
      );
    }

    const newRun = await createRun({
      id: backendJobId,
      lessonId,
      targetFile: targetFileName,
      referenceTemplateId: referenceFileName,
      referenceFileName,
      classifier,
      status: "running",
      durationMs: 0,
    });

    if (lessonId) {
      await updateLesson(lessonId, {
        latestRunId: newRun.id,
        category: categorySlug,
        series: seriesName,
        status: "draft",
        originalFileName: targetFileName,
        ...(uploadedTargetSize !== undefined
          ? { fileSizeBytes: uploadedTargetSize }
          : {}),
        ...(uploadedOriginalUrl ? { originalDocxUrl: uploadedOriginalUrl } : {}),
      });
    }

    return NextResponse.json({
      runId: newRun.id,
      run: newRun,
      lessonId,
      status: "running",
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
