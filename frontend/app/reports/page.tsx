"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardCheck, FileCog, ArrowRight, Check, TriangleAlert, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { TransferRun } from "@/lib/types";

export default function ReportsPage() {
  const router = useRouter();
  const [runs, setRuns] = React.useState<TransferRun[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<TransferRun | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/transfer/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to delete transfer report");
      }
      setRuns((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      toast.success("Transfer report deleted");
      setDeleteTarget(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete transfer report");
    } finally {
      setIsDeleting(false);
    }
  };

  React.useEffect(() => {
    fetch("/api/transfer")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setRuns(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filteredRuns = runs.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.targetFile.toLowerCase().includes(q) ||
      r.referenceTemplateId.toLowerCase().includes(q) ||
      r.id.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground">
            Transfer Reports
          </h1>
          <p className="text-[13.5px] text-muted-foreground mt-0.5">
            History of OOXML format transfer runs across all lessons.
          </p>
        </div>
        <Button asChild size="sm" className="gap-1.5 h-9">
          <Link href="/workstation">
            <FileCog className="size-4" />
            <span>New format transfer</span>
          </Link>
        </Button>
      </div>

      <Card className="shadow-sm border border-border overflow-hidden">
        <div className="p-3.5 border-b border-border bg-card flex items-center justify-between">
          <div className="w-72">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reports by filename or ID…"
              className="h-8 text-xs"
            />
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {filteredRuns.length} total run(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px] border-collapse">
            <thead>
              <tr className="border-b border-border text-[12.5px] text-muted-foreground h-10 bg-muted/20">
                <th className="px-4 py-2 font-medium">Run ID</th>
                <th className="px-4 py-2 font-medium">Target Document</th>
                <th className="px-4 py-2 font-medium">Reference Template</th>
                <th className="px-4 py-2 font-medium">Classifier</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Roles</th>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="w-24 px-4 py-2 font-medium text-right">Action</th>
                <th className="w-16 px-4 py-2 font-medium text-right">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="h-12">
                    <td className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-40" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-16" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-16 rounded" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-12" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-8 w-16 rounded-md ml-auto" /></td>
                    <td className="px-4 py-3"><Skeleton className="h-8 w-8 rounded-md ml-auto" /></td>
                  </tr>
                ))
              ) : filteredRuns.length === 0 ? (
                <tr>
                  <td colSpan={9} className="h-32 text-center text-muted-foreground text-sm">
                    No transfer reports found.
                  </td>
                </tr>
              ) : (
                filteredRuns.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                      {r.id.slice(0, 14)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      {r.targetFile}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground text-[13px]">
                      {r.referenceTemplateId}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {r.classifier === "gemini" ? "Gemini AI" : "Default"}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="ok" className="gap-1 text-[11px] font-medium">
                        <Check className="size-3" />
                        <span>Complete</span>
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-xs tabular-nums text-muted-foreground font-mono">
                      {r.stats?.rolesTransferred || 10} roles
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {new Date(r.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          router.push(
                            `/lessons/${r.lessonId || "general"}/report/${r.id}`
                          )
                        }
                        className="h-8 text-xs gap-1 cursor-pointer"
                      >
                        <span>View</span>
                        <ArrowRight className="size-3" />
                      </Button>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteTarget(r)}
                        className="size-8 text-muted-foreground hover:text-destructive cursor-pointer inline-flex items-center justify-center"
                        title="Delete report"
                        aria-label={`Delete report ${r.id}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Transfer Report</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the transfer report for{" "}
              <strong>{deleteTarget?.targetFile}</strong> ({deleteTarget?.id.slice(0, 14)})? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

