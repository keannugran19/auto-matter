import { NextRequest, NextResponse } from "next/server";
import { getRunById, getLessonById } from "@/lib/lessonsStore";

export const dynamic = "force-dynamic";

const BACKEND_URL = (
  process.env.BACKEND_URL || "http://localhost:8000"
).replace(/\/+$/, "");

async function proxyJobRequest(
  request: NextRequest,
  pathSegments: string[]
): Promise<NextResponse> {
  const subPath = pathSegments.map(encodeURIComponent).join("/");
  const targetUrl = `${BACKEND_URL}/api/jobs/${subPath}`;

  try {
    const res = await fetch(targetUrl, {
      method: request.method,
      cache: "no-store",
    });

    if (res.ok) {
      const headers = new Headers();
      const contentType = res.headers.get("content-type");
      const contentDisposition = res.headers.get("content-disposition");
      if (contentType) headers.set("content-type", contentType);
      if (contentDisposition)
        headers.set("content-disposition", contentDisposition);
      return new NextResponse(res.body, {
        status: res.status,
        headers,
      });
    }

    // Fallback to stored Supabase Storage URLs if local job files were purged
    if (request.method === "GET" && pathSegments.length === 2) {
      const [jobId, action] = pathSegments;
      if (action === "download" || action === "original") {
        const run = await getRunById(jobId).catch(() => null);
        const lesson = run?.lessonId
          ? await getLessonById(run.lessonId).catch(() => null)
          : null;
        const fallbackUrl =
          action === "download"
            ? lesson?.formattedDocxUrl
            : lesson?.originalDocxUrl;
        if (fallbackUrl && /^https?:\/\//i.test(fallbackUrl)) {
          const storageRes = await fetch(fallbackUrl, { cache: "no-store" });
          if (storageRes.ok) {
            return new NextResponse(storageRes.body, {
              status: 200,
              headers: {
                "content-type":
                  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "content-disposition": `attachment; filename="${action === "download" ? "restyled.docx" : "original.docx"}"`,
              },
            });
          }
        }
      }
    }

    const errBody = await res.text();
    return new NextResponse(errBody, {
      status: res.status,
      headers: {
        "content-type":
          res.headers.get("content-type") || "application/json",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Backend job service unreachable" },
      { status: 503 }
    );
  }
}

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ path: string[] }> }
) {
  const { path } = await props.params;
  return proxyJobRequest(request, path);
}

export async function POST(
  request: NextRequest,
  props: { params: Promise<{ path: string[] }> }
) {
  const { path } = await props.params;
  return proxyJobRequest(request, path);
}

export async function DELETE(
  request: NextRequest,
  props: { params: Promise<{ path: string[] }> }
) {
  const { path } = await props.params;
  return proxyJobRequest(request, path);
}

