import React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Star, CheckCircle, Clock, XCircle, BarChart2, Trash2, Globe, MoreHorizontal, ChevronDown } from "lucide-react";
import { PageLayout } from "@/shared/components/dashboard/PageLayout";
import { StatCardV2 } from "@/shared/components/dashboard/StatCardV2";
import { DataTableV2 } from "@/shared/components/dashboard/DataTableV2";
import { StatusBadge } from "@/shared/components/dashboard/StatusBadge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { engagementApi } from "@/features/engagement";
import { Button } from "@/shared/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/shared/components/ui/dropdown-menu";
import { useListQueryState } from "@/shared/hooks/useListQueryState";
import { useConfirmAction } from "@/shared/hooks/useConfirmAction";
import { useToast } from "@/shared/components/feedback/ToastProvider";
import { parseApiError } from "@/shared/utils/apiError";

const text = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);
const num = (value: unknown): number => (typeof value === "number" ? value : 0);

type Row = Readonly<{
  id: string;
  productName: string;
  customerName: string;
  rating: number;
  comment: string;
  status: string;
  type: string;
  isPublished: boolean;
}>;

const mapRows = (payload: unknown): ReadonlyArray<Row> => {
  const items = Array.isArray(payload) ? payload : ((payload as { data?: unknown[] } | undefined)?.data ?? []);
  return items.map((entry) => {
    const row = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    const s = text(row.status, "Pending");
    const isPub =
      row.isPublished === true ||
      String(row.isPublished).toLowerCase() === "true" ||
      s.toLowerCase() === "published";
    return {
      id: text(row.id, crypto.randomUUID()),
      productName: text(row.productName ?? row.productTitle ?? row.title, "Review"),
      customerName: text(row.customerName ?? row.reviewerName ?? row.fullname, "Anonymous"),
      rating: num(row.rating),
      comment: text(row.comment ?? row.message, "—"),
      status: isPub ? "Published" : s.toLowerCase().includes("reject") ? "Rejected" : "Pending",
      type: text(row.type, "Product").toLowerCase().includes("site") || Boolean(row.isSite) ? "Site" : "Product",
      isPublished: isPub,
    };
  });
};

const Stars: React.FC<{ rating: number }> = ({ rating }) => (
  <div className="flex items-center gap-0.5">
    {[1, 2, 3, 4, 5].map((i) => (
      <Star key={i} size={12} className={i <= rating ? "fill-amber-400 text-amber-400" : "text-gray-200"} />
    ))}
  </div>
);

export const ReviewsPage: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();

  const [activeTab, setActiveTab] = React.useState("all");
  const [selectedIds, setSelectedIds] = React.useState<ReadonlyArray<string>>([]);
  const [statusUpdatingId, setStatusUpdatingId] = React.useState<string | null>(null);
  const { state, setState, debouncedSearch } = useListQueryState({ page: 1, limit: 20, search: "" });
  const confirm = useConfirmAction();

  const query = engagementApi.reviews.crud.hooks.useList({
    page: state.page,
    limit: state.limit,
    search: debouncedSearch || undefined,
  });
  const softDelete = engagementApi.reviews.crud.hooks.useDestroy();
  const siteQuery = useQuery({
    queryKey: ["reviews", "site", state.page, state.limit],
    queryFn: () => engagementApi.reviews.site({ page: state.page, limit: state.limit }),
    enabled: activeTab === "site",
  });

  const sourceData = activeTab === "site" ? siteQuery.data : query.data;
  const rows = React.useMemo(() => mapRows(sourceData), [sourceData]);
  const totalPages = (sourceData as { totalPages?: number } | undefined)?.totalPages ?? 1;
  const total = (sourceData as { total?: number } | undefined)?.total ?? rows.length;

  const tabFiltered = React.useMemo(() =>
    activeTab === "all" || activeTab === "site" ? rows : rows.filter((r) => r.status.toLowerCase() === activeTab),
  [rows, activeTab]);
  const visibleIds = React.useMemo(() => tabFiltered.map((r) => r.id), [tabFiltered]);
  const isAllSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const toggleOne = (id: string, checked: boolean) =>
    setSelectedIds((prev) => checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id));
  const toggleAll = (checked: boolean) =>
    setSelectedIds((prev) => checked ? Array.from(new Set([...prev, ...visibleIds])) : prev.filter((id) => !visibleIds.includes(id)));

  const stats = React.useMemo(() => ({
    total,
    published: rows.filter((r) => r.isPublished).length,
    pending: rows.filter((r) => !r.isPublished && r.status !== "Rejected").length,
    rejected: rows.filter((r) => r.status === "Rejected").length,
    avgRating: rows.length ? (rows.reduce((s, r) => s + r.rating, 0) / rows.length).toFixed(1) : "0.0",
  }), [rows, total]);

  const handleStatusToggle = async (id: string, isPublished: boolean) => {
    setStatusUpdatingId(id);
    try {
      await engagementApi.reviews.crud.service.update(id, { isPublished } as never);
      await query.refetch();
      if (activeTab === "site") {
        await siteQuery.refetch();
      }
      toast.success(isPublished ? "Review published successfully." : "Review moved to pending.");
    } catch (error) {
      toast.error(parseApiError(error).message);
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const handleBulkPublish = async (isPublished: boolean) => {
    if (!selectedIds.length) return;
    try {
      await Promise.all(
        selectedIds.map((id) =>
          engagementApi.reviews.crud.service.update(id, { isPublished } as never)
        )
      );
      await query.refetch();
      if (activeTab === "site") {
        await siteQuery.refetch();
      }
      toast.success(
        `${selectedIds.length} review${selectedIds.length > 1 ? "s" : ""} ${
          isPublished ? "published" : "moved to pending"
        }.`
      );
      setSelectedIds([]);
    } catch (error) {
      toast.error(parseApiError(error).message);
    }
  };

  const handleConfirm = async () => {
    const { ids } = confirm;
    if (!ids.length) return;
    try {
      await softDelete.mutateAsync(ids.join(","));
      await query.refetch();
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
      toast.success("Deleted.");
    } catch (error) {
      toast.error(parseApiError(error).message);
    } finally {
      confirm.dismiss();
    }
  };

  const isLoading = activeTab === "site" ? siteQuery.isLoading : query.isLoading;
  const tabs = [{ key: "all", label: "All" }, { key: "published", label: "Published" }, { key: "pending", label: "Pending" }, { key: "rejected", label: "Rejected" }, { key: "site", label: "Site Reviews" }];

  const columns = [
    {
      key: "select",
      label: <input type="checkbox" checked={isAllSelected} onChange={(e) => toggleAll(e.target.checked)} aria-label="Select all reviews" />,
      render: (r: Row) => (
        <input type="checkbox" checked={selectedIds.includes(r.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => toggleOne(r.id, e.target.checked)} aria-label={`Select ${r.id}`} />
      ),
      width: "44px",
    },
    {
      key: "review", label: "Review",
      sortValue: (r: Row) => r.productName,
      render: (r: Row) => (
        <div>
          <div className="font-medium text-gray-900">{r.productName}</div>
          <div className="text-xs text-gray-400">{r.customerName} · <span className="line-clamp-1">{r.comment}</span></div>
        </div>
      ),
    },
    { key: "rating", label: "Rating", sortValue: (r: Row) => r.rating, render: (r: Row) => <Stars rating={r.rating} /> },
    { key: "type", label: "Type", sortValue: (r: Row) => r.type, render: (r: Row) => <span className="text-gray-600">{r.type}</span> },
    {
      key: "status",
      label: "Status",
      sortValue: (r: Row) => r.status,
      render: (r: Row) => (
        <div className="relative inline-flex items-center" onClick={(e) => e.stopPropagation()}>
          <select
            value={r.isPublished ? "PUBLISHED" : "PENDING"}
            disabled={statusUpdatingId === r.id}
            onChange={(e) => void handleStatusToggle(r.id, e.target.value === "PUBLISHED")}
            className={`cursor-pointer appearance-none rounded-full py-1 pl-2.5 pr-6 text-[11px] font-semibold outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              r.isPublished
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                : "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
            }`}
          >
            <option value="PENDING">Pending</option>
            <option value="PUBLISHED">Published</option>
          </select>
          <ChevronDown size={11} strokeWidth={2.5} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 opacity-60" />
        </div>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (r: Row) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          {r.isPublished ? (
            <button
              type="button"
              disabled={statusUpdatingId === r.id}
              onClick={() => void handleStatusToggle(r.id, false)}
              className="flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50 transition-colors"
            >
              <Clock size={12} />
              {statusUpdatingId === r.id ? "Updating…" : "Unpublish"}
            </button>
          ) : (
            <button
              type="button"
              disabled={statusUpdatingId === r.id}
              onClick={() => void handleStatusToggle(r.id, true)}
              className="flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
            >
              <CheckCircle size={12} />
              {statusUpdatingId === r.id ? "Publishing…" : "Publish"}
            </button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full">
                <MoreHorizontal size={15} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {r.isPublished ? (
                <DropdownMenuItem onClick={() => void handleStatusToggle(r.id, false)}>
                  <Clock className="mr-2 h-4 w-4 text-amber-600" /> Move to Pending
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onClick={() => void handleStatusToggle(r.id, true)}>
                  <CheckCircle className="mr-2 h-4 w-4 text-emerald-600" /> Publish Review
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => navigate(`/dashboard/seo-metadata/create?entityType=REVIEW&entityId=${encodeURIComponent(r.id)}`)}>
                <Globe className="mr-2 h-4 w-4" /> SEO
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-red-600 focus:text-red-600" onClick={() => confirm.prompt("delete", [r.id])}>
                <Trash2 className="mr-2 h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  return (
    <PageLayout
      title="Reviews"
      subtitle="Moderate product and site reviews."
      searchValue={state.search}
      onSearchChange={(v) => setState((p) => ({ ...p, page: 1, search: v }))}
      searchPlaceholder="Search reviews..."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCardV2 label="Total" value={stats.total} icon={Star} colorVariant="blue" />
        <StatCardV2 label="Published" value={stats.published} icon={CheckCircle} colorVariant="emerald" />
        <StatCardV2 label="Pending" value={stats.pending} icon={Clock} colorVariant="amber" />
        <StatCardV2 label="Rejected" value={stats.rejected} icon={XCircle} colorVariant="red" />
        <StatCardV2 label="Avg Rating" value={stats.avgRating} icon={BarChart2} colorVariant="blue" />
      </div>

      <DataTableV2
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={(tab) => { setActiveTab(tab); setState((p) => ({ ...p, page: 1 })); }}
        columns={columns}
        data={tabFiltered}
        actions={
          selectedIds.length > 0 ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleBulkPublish(true)}
                className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <CheckCircle size={12} /> Publish ({selectedIds.length})
              </button>
              <button
                type="button"
                onClick={() => void handleBulkPublish(false)}
                className="flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100"
              >
                <Clock size={12} /> Move to Pending ({selectedIds.length})
              </button>
              <button
                type="button"
                onClick={() => confirm.prompt("delete", selectedIds)}
                className="flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100"
              >
                <Trash2 size={12} /> Delete ({selectedIds.length})
              </button>
            </div>
          ) : undefined
        }
        searchValue={state.search}
        emptyMessage={isLoading ? "Loading reviews..." : "No reviews found."}
        showPagination
        currentPage={state.page}
        totalPages={totalPages}
        onPageChange={(p) => setState((prev) => ({ ...prev, page: p }))}
        pageSize={state.limit}
        onPageSizeChange={(size) => setState((prev) => ({ ...prev, page: 1, limit: size }))}
      />

      <AlertDialog open={confirm.open} onOpenChange={(o) => !o && confirm.dismiss()}>
        <AlertDialogContent className="bg-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete review?</AlertDialogTitle>
            <AlertDialogDescription>This will delete the selected review(s).</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full" onClick={confirm.dismiss}>Cancel</AlertDialogCancel>
            <AlertDialogAction className="rounded-full bg-red-600 text-white hover:bg-red-700" onClick={() => void handleConfirm()}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
  );
};
