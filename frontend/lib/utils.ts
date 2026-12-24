import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

export function deriveTitleFromFileName(fileName: string, fallbackNumber?: number): string {
    const base = fileName.replace(/\.docx$/i, "");
    const cleaned = base
        .replace(/^restyled[-_\s]*/i, "")
        .replace(/^(?:lesson\s*\d+|nb-\d+|mt-\d+|ld-\d+)[_\s-]*/i, "")
        .replace(/[_-]+/g, " ")
        .trim();
    if (cleaned) return cleaned;
    const fallback = base.replace(/[_-]+/g, " ").trim();
    return fallback || (fallbackNumber ? `Lesson ${fallbackNumber}` : "Untitled Lesson");
}
