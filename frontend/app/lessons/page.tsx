"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
    Download,
    Plus,
    Library,
    ListFilter,
    SlidersHorizontal,
    Ellipsis,
    Pencil,
    ClipboardCheck,
    FileCog,
    Trash2,
    ChevronLeft,
    ChevronRight,
    Check,
    FileText,
    RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    DropdownMenuCheckboxItem,
    DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { DeleteLessonDialog } from "@/components/lessons/delete-lesson-dialog";
import { Lesson, Category, CATEGORY_LABELS } from "@/lib/types";
import { useCategories } from "@/lib/useCategories";
import { cn } from "@/lib/utils";

export default function LessonsPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const categoryParam = searchParams.get("category");
    const { categories } = useCategories();

    const [lessons, setLessons] = React.useState<Lesson[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [searchQuery, setSearchQuery] = React.useState("");
    const [statusFilter, setStatusFilter] = React.useState<string>("all");
    const [page, setPage] = React.useState(1);
    const pageSize = 10;

    // Column visibility
    const [columnVisibility, setColumnVisibility] = React.useState({
        number: true,
        title: true,
        category: true,
        format: true,
        status: true,
        updated: true,
    });

    // Delete modal state
    const [deleteModalOpen, setDeleteModalOpen] = React.useState(false);
    const [lessonToDelete, setLessonToDelete] = React.useState<Lesson | null>(
        null,
    );
    const [isDeleting, setIsDeleting] = React.useState(false);
    const [isSyncing, setIsSyncing] = React.useState(false);

    // Active Category filter
    const activeCategory = React.useMemo<string>(() => {
        if (categoryParam === "nb") return "new_believers";
        if (categoryParam === "mt") return "mentoring";
        if (categoryParam === "ld") return "leadership";
        if (categoryParam) return categoryParam;
        return "all";
    }, [categoryParam]);

    const fetchLessons = React.useCallback(async () => {
        try {
            setLoading(true);
            const res = await fetch("/api/lessons");
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data)) {
                    setLessons(data);
                }
            }
        } catch {
            toast.error("Failed to load lessons");
        } finally {
            setLoading(false);
        }
    }, []);

    React.useEffect(() => {
        fetchLessons();
    }, [fetchLessons]);

    const handleSync = async () => {
        try {
            setIsSyncing(true);
            const res = await fetch("/api/lessons/sync", { method: "POST" });
            if (!res.ok) throw new Error("Failed to sync storage lessons");
            const data = await res.json();
            const count = data.count ?? data.lessons?.length ?? 42;
            toast.success(`Synced ${count} lessons from storage`);
            fetchLessons();
        } catch (err: any) {
            toast.error(err.message || "Failed to sync lessons");
        } finally {
            setIsSyncing(false);
        }
    };

    React.useEffect(() => {
        const handleRefresh = () => fetchLessons();
        window.addEventListener("refresh-lessons", handleRefresh);
        return () =>
            window.removeEventListener("refresh-lessons", handleRefresh);
    }, [fetchLessons]);

    // Statistics
    const stats = React.useMemo(() => {
        const total = lessons.length;
        const categoryCounts: Record<string, number> = {};
        for (const l of lessons) {
            if (l.category) {
                categoryCounts[l.category] = (categoryCounts[l.category] || 0) + 1;
            }
        }
        const nb = categoryCounts["new_believers"] || 0;
        const mt = categoryCounts["mentoring"] || 0;
        const ld = categoryCounts["leadership"] || 0;
        const needsTransfer = lessons.filter(
            (l) => l.formatStatus === "needs_transfer",
        ).length;
        return { total, categoryCounts, nb, mt, ld, needsTransfer };
    }, [lessons]);

    // Responsive columns for dynamic stat cards
    const statGridCols = React.useMemo(() => {
        const total = categories.length + 1;
        if (total <= 2) return "grid-cols-2";
        if (total === 3) return "grid-cols-2 sm:grid-cols-3";
        if (total === 4) return "grid-cols-2 lg:grid-cols-4";
        if (total === 5) return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";
        if (total === 6) return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6";
        return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6";
    }, [categories.length]);

    // Filtered lessons
    const filteredLessons = React.useMemo(() => {
        return lessons.filter((lesson) => {
            // Category filter
            if (
                activeCategory !== "all" &&
                lesson.category !== activeCategory
            ) {
                return false;
            }

            // Status filter
            if (
                statusFilter === "formatted" &&
                lesson.formatStatus !== "formatted"
            ) {
                return false;
            }
            if (
                statusFilter === "needs_transfer" &&
                lesson.formatStatus !== "needs_transfer"
            ) {
                return false;
            }
            if (statusFilter === "draft" && lesson.status !== "draft") {
                return false;
            }
            if (statusFilter === "ready" && lesson.status !== "ready") {
                return false;
            }
            if (statusFilter === "published" && lesson.status !== "published") {
                return false;
            }

            // Text search
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase();
                const matchesTitle = lesson.title.toLowerCase().includes(q);
                const matchesNum = lesson.number.toString().includes(q);
                const matchesSeries = (lesson.series || "")
                    .toLowerCase()
                    .includes(q);
                if (!matchesTitle && !matchesNum && !matchesSeries)
                    return false;
            }

            return true;
        });
    }, [lessons, activeCategory, statusFilter, searchQuery]);

    // Pagination
    const totalPages = Math.max(
        1,
        Math.ceil(filteredLessons.length / pageSize),
    );
    const paginatedLessons = React.useMemo(() => {
        const start = (page - 1) * pageSize;
        return filteredLessons.slice(start, start + pageSize);
    }, [filteredLessons, page, pageSize]);

    const handleCategoryTab = (cat: string) => {
        setPage(1);
        if (cat === "all") {
            router.push("/lessons");
        } else {
            router.push(`/lessons?category=${cat}`);
        }
    };

    const handleDeleteConfirm = async () => {
        if (!lessonToDelete) return;
        setIsDeleting(true);
        try {
            const res = await fetch(`/api/lessons/${lessonToDelete.id}`, {
                method: "DELETE",
            });
            if (!res.ok) throw new Error("Failed to delete lesson");
            toast.success(`Lesson #${lessonToDelete.number} deleted`);
            setDeleteModalOpen(false);
            setLessonToDelete(null);
            fetchLessons();
        } catch (err: any) {
            toast.error(err.message || "Failed to delete");
        } finally {
            setIsDeleting(false);
        }
    };

    const openAddLesson = () => {
        router.push("/workstation");
    };

    const openEditLesson = (lesson: Lesson) => {
        window.dispatchEvent(
            new CustomEvent("open-edit-lesson", { detail: lesson }),
        );
    };

    const [publishingId, setPublishingId] = React.useState<string | null>(null);

    const handlePublishLesson = async (lesson: Lesson) => {
        if (publishingId) return;
        setPublishingId(lesson.id);
        const toastId = toast.loading(
            `Converting Lesson #${lesson.number} to PDF and publishing…`,
        );
        try {
            const res = await fetch(`/api/lessons/${lesson.id}/publish`, {
                method: "POST",
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Failed to publish lesson");
            }
            if (data.lesson) {
                setLessons((prev) =>
                    prev.map((l) => (l.id === lesson.id ? data.lesson : l)),
                );
            }
            toast.success(`Lesson #${lesson.number} published as PDF`, {
                id: toastId,
            });
        } catch (err: any) {
            toast.error(err.message || "Failed to publish lesson", {
                id: toastId,
            });
        } finally {
            setPublishingId(null);
        }
    };

    const formatRelativeTime = (isoString: string) => {
        try {
            const diffDays = Math.round(
                (Date.now() - new Date(isoString).getTime()) /
                    (1000 * 60 * 60 * 24),
            );
            if (diffDays <= 0) return "Today";
            if (diffDays === 1) return "Yesterday";
            if (diffDays < 7) return `${diffDays} days ago`;
            if (diffDays < 14) return "1 week ago";
            if (diffDays < 30) return `${Math.round(diffDays / 7)} weeks ago`;
            return new Date(isoString).toLocaleDateString("en-US", {
                month: "short",
                year: "numeric",
            });
        } catch {
            return "Recently";
        }
    };

    const pageTitle =
        activeCategory === "new_believers"
            ? "New Believers"
            : activeCategory === "mentoring"
              ? "Mentoring"
              : activeCategory === "leadership"
                ? "Leadership"
                : "Lessons";

    return (
        <div className="space-y-6">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-[22px] font-semibold tracking-tight text-foreground">
                        {pageTitle}
                    </h1>
                    <p className="text-[13.5px] text-muted-foreground mt-0.5">
                        Every One Life lesson in the library. Upload a new one
                        to run it through the format engine.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={handleSync}
                        disabled={isSyncing}
                        className="h-9 gap-1.5 cursor-pointer"
                    >
                        <RefreshCw
                            className={`size-4 ${isSyncing ? "animate-spin" : ""}`}
                        />
                        <span>Sync Storage</span>
                    </Button>
                    <Button
                        onClick={openAddLesson}
                        size="sm"
                        className="h-9 gap-1.5 cursor-pointer"
                    >
                        <Plus className="size-4" />
                        <span>Add lesson</span>
                    </Button>
                </div>
            </div>

            {/* Stat Cards */}
            <div className={cn("grid gap-3.5", statGridCols)}>
                <Card
                    role="button"
                    tabIndex={0}
                    aria-pressed={activeCategory === "all"}
                    onClick={() => handleCategoryTab("all")}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleCategoryTab("all");
                        }
                    }}
                    className={cn(
                        "p-4 shadow-sm cursor-pointer transition-colors hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        activeCategory === "all" && "border-primary/50 ring-1 ring-primary/40 bg-accent/20"
                    )}
                >
                    <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                        <span>Total lessons</span>
                        <Library className="size-4 text-muted-foreground" />
                    </div>
                    <div className="text-[26px] font-semibold tracking-tight tabular-nums mt-1 text-foreground">
                        {stats.total}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                        {stats.total > 0 ? `${stats.total} total` : "No lessons yet"}
                    </div>
                </Card>

                {categories.map((c) => {
                    const count = stats.categoryCounts[c.slug] ?? c.count ?? 0;
                    const isSelected = activeCategory === c.slug;
                    return (
                        <Card
                            key={c.slug}
                            role="button"
                            tabIndex={0}
                            aria-pressed={isSelected}
                            onClick={() => handleCategoryTab(isSelected ? "all" : c.slug)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    handleCategoryTab(isSelected ? "all" : c.slug);
                                }
                            }}
                            className={cn(
                                "p-4 shadow-sm cursor-pointer transition-colors hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                isSelected && "border-primary/50 ring-1 ring-primary/40 bg-accent/20"
                            )}
                        >
                            <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                                <span className="truncate" title={c.name}>{c.name}</span>
                                <span
                                    className="size-2 rounded-full shrink-0 shadow-2xs"
                                    style={{ backgroundColor: c.color || "hsl(var(--primary))" }}
                                />
                            </div>
                            <div className="text-[26px] font-semibold tracking-tight tabular-nums mt-1 text-foreground">
                                {count}
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                                {count > 0 ? `${count} lesson${count === 1 ? "" : "s"}` : "No lessons"}
                            </div>
                        </Card>
                    );
                })}
            </div>

            {/* Main Card with Data Table */}
            <Card className="shadow-sm overflow-hidden border border-border">
                {/* Toolbar */}
                <div className="flex flex-wrap items-center gap-2.5 p-3.5 border-b border-border bg-card">
                    {/* Category Filter */}
                    <Select value={activeCategory} onValueChange={handleCategoryTab}>
                        <SelectTrigger className="h-8 text-xs w-[190px] bg-background">
                            <SelectValue placeholder="All categories" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">
                                <div className="flex items-center justify-between w-full gap-2">
                                    <span>All categories</span>
                                    <span className="text-[11px] text-muted-foreground tabular-nums">
                                        ({stats.total})
                                    </span>
                                </div>
                            </SelectItem>
                            {categories.map((cat) => (
                                <SelectItem key={cat.slug} value={cat.slug}>
                                    <div className="flex items-center justify-between w-full gap-2">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="size-2 rounded-full shrink-0 shadow-2xs"
                                                style={{ backgroundColor: cat.color }}
                                            />
                                            <span>{cat.name}</span>
                                        </div>
                                        <span className="text-[11px] text-muted-foreground tabular-nums">
                                            ({stats.categoryCounts[cat.slug] ?? cat.count ?? 0})
                                        </span>
                                    </div>
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    {/* Search Filter */}
                    <div className="w-64">
                        <Input
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Filter by title or series…"
                            className="h-8 text-xs"
                        />
                    </div>

                    {/* Status Faceted Filter */}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-8 text-xs gap-1.5 cursor-pointer"
                            >
                                <ListFilter className="size-3.5" />
                                <span>
                                    {statusFilter === "all"
                                        ? "Status"
                                        : statusFilter === "formatted"
                                          ? "Formatted"
                                          : statusFilter === "needs_transfer"
                                            ? "Needs transfer"
                                            : statusFilter === "draft"
                                              ? "Draft"
                                              : statusFilter === "ready"
                                                ? "Ready"
                                                : "Published"}
                                </span>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-40">
                            <DropdownMenuLabel className="text-xs">
                                Filter by status
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                onClick={() => setStatusFilter("all")}
                                className="text-xs cursor-pointer"
                            >
                                All statuses
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onClick={() => setStatusFilter("formatted")}
                                className="text-xs cursor-pointer"
                            >
                                Formatted
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onClick={() =>
                                    setStatusFilter("needs_transfer")
                                }
                                className="text-xs cursor-pointer"
                            >
                                Needs transfer
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onClick={() => setStatusFilter("draft")}
                                className="text-xs cursor-pointer"
                            >
                                Draft
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onClick={() => setStatusFilter("ready")}
                                className="text-xs cursor-pointer"
                            >
                                Ready
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onClick={() => setStatusFilter("published")}
                                className="text-xs cursor-pointer"
                            >
                                Published
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>

                    {/* View Columns Toggle */}
                    <div className="ml-auto">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs gap-1.5 cursor-pointer"
                                >
                                    <SlidersHorizontal className="size-3.5" />
                                    <span>View</span>
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40">
                                <DropdownMenuLabel className="text-xs">
                                    Toggle columns
                                </DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuCheckboxItem
                                    checked={columnVisibility.number}
                                    onCheckedChange={(c) =>
                                        setColumnVisibility((prev) => ({
                                            ...prev,
                                            number: Boolean(c),
                                        }))
                                    }
                                    className="text-xs"
                                >
                                    # (Number)
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuCheckboxItem
                                    checked={columnVisibility.title}
                                    onCheckedChange={(c) =>
                                        setColumnVisibility((prev) => ({
                                            ...prev,
                                            title: Boolean(c),
                                        }))
                                    }
                                    className="text-xs"
                                >
                                    Title
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuCheckboxItem
                                    checked={columnVisibility.category}
                                    onCheckedChange={(c) =>
                                        setColumnVisibility((prev) => ({
                                            ...prev,
                                            category: Boolean(c),
                                        }))
                                    }
                                    className="text-xs"
                                >
                                    Category
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuCheckboxItem
                                    checked={columnVisibility.format}
                                    onCheckedChange={(c) =>
                                        setColumnVisibility((prev) => ({
                                            ...prev,
                                            format: Boolean(c),
                                        }))
                                    }
                                    className="text-xs"
                                >
                                    Format
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuCheckboxItem
                                    checked={columnVisibility.status}
                                    onCheckedChange={(c) =>
                                        setColumnVisibility((prev) => ({
                                            ...prev,
                                            status: Boolean(c),
                                        }))
                                    }
                                    className="text-xs"
                                >
                                    Status
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuCheckboxItem
                                    checked={columnVisibility.updated}
                                    onCheckedChange={(c) =>
                                        setColumnVisibility((prev) => ({
                                            ...prev,
                                            updated: Boolean(c),
                                        }))
                                    }
                                    className="text-xs"
                                >
                                    Updated
                                </DropdownMenuCheckboxItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {/* Table Area */}
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13.5px] border-collapse">
                        <thead>
                            <tr className="border-b border-border text-[12.5px] text-muted-foreground h-11 bg-muted/20">
                                {columnVisibility.number && (
                                    <th className="w-16 px-3.5 py-2 font-medium">
                                        #
                                    </th>
                                )}
                                {columnVisibility.title && (
                                    <th className="px-3.5 py-2 font-medium">
                                        Title
                                    </th>
                                )}
                                {columnVisibility.category && (
                                    <th className="px-3.5 py-2 font-medium">
                                        Category
                                    </th>
                                )}
                                {columnVisibility.format && (
                                    <th className="px-3.5 py-2 font-medium">
                                        Format
                                    </th>
                                )}
                                {columnVisibility.status && (
                                    <th className="px-3.5 py-2 font-medium">
                                        Status
                                    </th>
                                )}
                                {columnVisibility.updated && (
                                    <th className="px-3.5 py-2 font-medium">
                                        Updated
                                    </th>
                                )}
                                <th className="w-12 px-3 py-2"></th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {loading ? (
                                Array.from({ length: 6 }).map((_, i) => (
                                    <tr key={i} className="h-12">
                                        {columnVisibility.number && (
                                            <td className="px-3.5 py-3">
                                                <Skeleton className="h-4 w-6" />
                                            </td>
                                        )}
                                        {columnVisibility.title && (
                                            <td className="px-3.5 py-3">
                                                <Skeleton className="h-4 w-48" />
                                            </td>
                                        )}
                                        {columnVisibility.category && (
                                            <td className="px-3.5 py-3">
                                                <Skeleton className="h-5 w-20 rounded-full" />
                                            </td>
                                        )}
                                        {columnVisibility.format && (
                                            <td className="px-3.5 py-3">
                                                <Skeleton className="h-4 w-16 rounded" />
                                            </td>
                                        )}
                                        {columnVisibility.status && (
                                            <td className="px-3.5 py-3">
                                                <Skeleton className="h-4 w-16 rounded" />
                                            </td>
                                        )}
                                        {columnVisibility.updated && (
                                            <td className="px-3.5 py-3">
                                                <Skeleton className="h-4 w-16" />
                                            </td>
                                        )}
                                        <td className="px-3 py-3">
                                            <Skeleton className="h-8 w-8 rounded-md" />
                                        </td>
                                    </tr>
                                ))
                            ) : paginatedLessons.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="h-48 text-center text-muted-foreground text-sm"
                                    >
                                        <p className="font-medium text-foreground">
                                            No lessons found
                                        </p>
                                        <p className="text-xs text-muted-foreground mt-1">
                                            {searchQuery
                                                ? "Try adjusting your search query or filters."
                                                : "Get started by adding your first lesson."}
                                        </p>
                                        <Button
                                            onClick={openAddLesson}
                                            variant="outline"
                                            size="sm"
                                            className="mt-4 gap-1.5"
                                        >
                                            <Plus className="size-4" />
                                            <span>Add lesson</span>
                                        </Button>
                                    </td>
                                </tr>
                            ) : (
                                paginatedLessons.map((lesson) => {
                                    return (
                                        <tr
                                            key={lesson.id}
                                            className="transition-colors hover:bg-muted/40"
                                        >
                                            {columnVisibility.number && (
                                                <td className="px-3.5 py-2.5 text-muted-foreground tabular-nums font-mono text-[13px]">
                                                    {lesson.number}
                                                </td>
                                            )}

                                            {columnVisibility.title && (
                                                <td className="px-3.5 py-2.5">
                                                    <div className="flex items-center gap-2 max-w-md">
                                                        <button
                                                            onClick={() =>
                                                                router.push(
                                                                    `/lessons/${lesson.id}/workstation`,
                                                                )
                                                            }
                                                            className="font-medium text-left hover:underline text-foreground cursor-pointer truncate"
                                                        >
                                                            {lesson.title}
                                                        </button>
                                                        {lesson.pdfUrl && (
                                                            <a
                                                                href={lesson.pdfUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                onClick={(e) =>
                                                                    e.stopPropagation()
                                                                }
                                                                className="inline-flex items-center gap-1 text-[11px] font-mono text-muted-foreground hover:text-foreground bg-muted/60 hover:bg-muted px-1.5 py-0.5 rounded border border-border/60 transition-colors shrink-0 cursor-pointer"
                                                                title="Open PDF"
                                                            >
                                                                <FileText className="size-3 text-red-500/80" />
                                                                <span>PDF</span>
                                                            </a>
                                                        )}
                                                    </div>
                                                </td>
                                            )}

                                            {columnVisibility.category && (
                                                <td className="px-3.5 py-2.5">
                                                    {(() => {
                                                        const catObj = categories.find((c) => c.slug === lesson.category);
                                                        const catColor = catObj?.color || "#6b7280";
                                                        const catLabel = catObj?.name || CATEGORY_LABELS[lesson.category] || lesson.category;
                                                        return (
                                                            <span
                                                                className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium text-white shadow-xs"
                                                                style={{ backgroundColor: catColor }}
                                                            >
                                                                {catLabel}
                                                            </span>
                                                        );
                                                    })()}
                                                </td>
                                            )}

                                            {columnVisibility.format && (
                                                <td className="px-3.5 py-2.5">
                                                    {lesson.formatStatus ===
                                                    "formatted" ? (
                                                        <Badge
                                                            variant="ok"
                                                            className="gap-1 font-medium"
                                                        >
                                                            Formatted
                                                        </Badge>
                                                    ) : (
                                                        <Badge
                                                            variant="warn"
                                                            className="gap-1 font-medium"
                                                        >
                                                            Needs transfer
                                                        </Badge>
                                                    )}
                                                </td>
                                            )}

                                            {columnVisibility.status && (
                                                <td className="px-3.5 py-2.5">
                                                    {lesson.status ===
                                                    "published" ? (
                                                        <Badge
                                                            variant="ok"
                                                            className="gap-1 font-medium"
                                                        >
                                                            Published
                                                        </Badge>
                                                    ) : lesson.status ===
                                                      "ready" ? (
                                                        <Badge
                                                            variant="warn"
                                                            className="gap-1 font-medium"
                                                        >
                                                            Ready
                                                        </Badge>
                                                    ) : (
                                                        <Badge
                                                            variant="secondary"
                                                            className="gap-1 font-medium"
                                                        >
                                                            Draft
                                                        </Badge>
                                                    )}
                                                </td>
                                            )}

                                            {columnVisibility.updated && (
                                                <td className="px-3.5 py-2.5 text-muted-foreground text-[13px]">
                                                    {formatRelativeTime(
                                                        lesson.updatedAt ||
                                                            lesson.createdAt,
                                                    )}
                                                </td>
                                            )}

                                            <td className="px-3 py-2.5 text-right">
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger
                                                        asChild
                                                    >
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            className="size-8 text-muted-foreground hover:text-foreground cursor-pointer"
                                                        >
                                                            <Ellipsis className="size-4" />
                                                            <span className="sr-only">
                                                                Row menu
                                                            </span>
                                                        </Button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent
                                                        align="end"
                                                        className="w-52"
                                                    >
                                                        {lesson.status !==
                                                            "published" && (
                                                            <>
                                                                <DropdownMenuItem
                                                                    disabled={
                                                                        lesson.formatStatus !==
                                                                            "formatted" ||
                                                                        publishingId ===
                                                                            lesson.id
                                                                    }
                                                                    onClick={() =>
                                                                        handlePublishLesson(
                                                                            lesson,
                                                                        )
                                                                    }
                                                                    className="cursor-pointer gap-2 font-medium text-[hsl(142_60%_30%)] dark:text-[hsl(142_70%_60%)] focus:text-[hsl(142_60%_30%)] dark:focus:text-[hsl(142_70%_60%)]"
                                                                >
                                                                    <Check className="size-3.5" />
                                                                    <span>
                                                                        {publishingId ===
                                                                        lesson.id
                                                                            ? "Publishing…"
                                                                            : "Publish Lesson"}
                                                                    </span>
                                                                </DropdownMenuItem>
                                                                <DropdownMenuSeparator />
                                                            </>
                                                        )}

                                                        <DropdownMenuItem
                                                            onClick={() =>
                                                                openEditLesson(
                                                                    lesson,
                                                                )
                                                            }
                                                            className="cursor-pointer gap-2"
                                                        >
                                                            <Pencil className="size-3.5 text-muted-foreground" />
                                                            <span>
                                                                Edit details
                                                            </span>
                                                        </DropdownMenuItem>

                                                        <DropdownMenuItem
                                                            onClick={() =>
                                                                router.push(
                                                                    `/lessons/${lesson.id}/report/${
                                                                        lesson.latestRunId ||
                                                                        "run-default-37"
                                                                    }`,
                                                                )
                                                            }
                                                            className="cursor-pointer gap-2"
                                                        >
                                                            <ClipboardCheck className="size-3.5 text-muted-foreground" />
                                                            <span>
                                                                View transfer
                                                                report
                                                            </span>
                                                        </DropdownMenuItem>

                                                        <DropdownMenuItem
                                                            onClick={() =>
                                                                router.push(
                                                                    `/lessons/${lesson.id}/workstation`,
                                                                )
                                                            }
                                                            className="cursor-pointer gap-2"
                                                        >
                                                            <FileCog className="size-3.5 text-muted-foreground" />
                                                            <span>
                                                                Re-run format
                                                                transfer
                                                            </span>
                                                        </DropdownMenuItem>

                                                        {lesson.pdfUrl && (
                                                            <DropdownMenuItem
                                                                onClick={() => {
                                                                    window.open(
                                                                        lesson.pdfUrl,
                                                                        "_blank",
                                                                    );
                                                                }}
                                                                className="cursor-pointer gap-2"
                                                            >
                                                                <FileText className="size-3.5 text-muted-foreground" />
                                                                <span>
                                                                    View / Download PDF
                                                                </span>
                                                            </DropdownMenuItem>
                                                        )}

                                                        {(lesson.formattedDocxUrl ||
                                                            lesson.originalDocxUrl) && (
                                                            <DropdownMenuItem
                                                                onClick={() => {
                                                                    const rawUrl =
                                                                        lesson.formattedDocxUrl ||
                                                                        lesson.originalDocxUrl;
                                                                    if (!rawUrl) return;
                                                                    const fileName = (
                                                                        lesson.originalFileName ||
                                                                        `lesson-${lesson.number}.docx`
                                                                    ).replace(/\.pdf$/i, ".docx");
                                                                    const docxUrl =
                                                                        /^https?:\/\//i.test(rawUrl) &&
                                                                        !rawUrl.includes("?")
                                                                            ? `${rawUrl}?download=${encodeURIComponent(fileName)}`
                                                                            : rawUrl;
                                                                    const a =
                                                                        document.createElement("a");
                                                                    a.href = docxUrl;
                                                                    a.download = fileName;
                                                                    document.body.appendChild(a);
                                                                    a.click();
                                                                    document.body.removeChild(a);
                                                                    toast.success(
                                                                        `Downloading ${fileName}`,
                                                                    );
                                                                }}
                                                                className="cursor-pointer gap-2"
                                                            >
                                                                <Download className="size-3.5 text-muted-foreground" />
                                                                <span>
                                                                    Download .docx
                                                                </span>
                                                            </DropdownMenuItem>
                                                        )}

                                                        <DropdownMenuSeparator />

                                                        <DropdownMenuItem
                                                            onClick={() => {
                                                                setLessonToDelete(
                                                                    lesson,
                                                                );
                                                                setDeleteModalOpen(
                                                                    true,
                                                                );
                                                            }}
                                                            className="text-destructive focus:text-destructive cursor-pointer gap-2"
                                                        >
                                                            <Trash2 className="size-3.5" />
                                                            <span>Delete</span>
                                                            <span className="ml-auto text-[10px] text-muted-foreground font-mono">
                                                                ⌫
                                                            </span>
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pager Footer */}
                <div className="flex items-center justify-between px-4 py-3 border-t border-border text-[13px] text-muted-foreground bg-card">
                    <div className="flex items-center gap-6">
                        <span>
                            {filteredLessons.length}{" "}
                            {filteredLessons.length === 1 ? "lesson" : "lessons"}
                        </span>
                        <span className="hidden sm:inline">
                            Rows per page{" "}
                            <b className="text-foreground font-medium">
                                {pageSize}
                            </b>
                        </span>
                        <span>
                            Page {page} of {totalPages}
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button
                            variant="outline"
                            size="icon"
                            className="size-8"
                            disabled={page <= 1}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                            <ChevronLeft className="size-4" />
                            <span className="sr-only">Previous page</span>
                        </Button>
                        <Button
                            variant="outline"
                            size="icon"
                            className="size-8"
                            disabled={page >= totalPages}
                            onClick={() =>
                                setPage((p) => Math.min(totalPages, p + 1))
                            }
                        >
                            <ChevronRight className="size-4" />
                            <span className="sr-only">Next page</span>
                        </Button>
                    </div>
                </div>
            </Card>

            {/* Delete Confirmation Alert Dialog */}
            <DeleteLessonDialog
                open={deleteModalOpen}
                onOpenChange={setDeleteModalOpen}
                lesson={lessonToDelete}
                onConfirm={handleDeleteConfirm}
                isDeleting={isDeleting}
            />
        </div>
    );
}
