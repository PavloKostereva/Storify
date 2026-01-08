import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { geocodeAddress } from "@/lib/geocode";
import { formatCurrency } from "@/lib/currency";
import { fetchApi } from "@/hooks/useAdminData";
import { Upload, ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

interface BulkImportProps {
  token: string;
  onImported: () => void;
}

export default function BulkImport({ token, onImported }: BulkImportProps) {
  const [busy, setBusy] = React.useState(false);
  const [files, setFiles] = React.useState<File[]>([]);
  interface ImportRow {
    title?: string;
    subtitle?: string;
    monthly?: number;
    image?: string;
    address?: string;
    latitude?: number;
    longitude?: number;
    sqm?: number | string;
    category?: string;
    [key: string]: unknown;
  }
  const [rows, setRows] = React.useState<ImportRow[] | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [progress, setProgress] = React.useState<{
    done: number;
    total: number;
  }>({ done: 0, total: 0 });
  const [fileStatus, setFileStatus] = React.useState<
    Record<string, "pending" | "processing" | "completed" | "error">
  >({});
  const [fileRowCounts, setFileRowCounts] = React.useState<
    Record<string, number>
  >({});
  const [isOpen, setIsOpen] = React.useState(false);

  const onFiles = React.useCallback(async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const newFiles = Array.from(fileList);
    setFiles(newFiles);
    setBusy(true);

    // Initialize file status
    const initialStatus: Record<
      string,
      "pending" | "processing" | "completed" | "error"
    > = {};
    newFiles.forEach((file) => {
      initialStatus[file.name] = "pending";
    });
    setFileStatus(initialStatus);

    let allRows: ImportRow[] = [];
    let processedCount = 0;

    try {
      for (const file of newFiles) {
        setFileStatus((prev) => ({ ...prev, [file.name]: "processing" }));

        try {
          const reader = new FileReader();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            reader.onerror = () => reject(new Error("Failed to read file"));
            reader.onload = () => resolve(String(reader.result));
            reader.readAsDataURL(file);
          });

          const resp = await fetchApi("/api/import-listings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data: dataUrl }),
          });

          const js = await resp.json();
          if (!resp.ok || !js || js.ok === false)
            throw new Error(js?.error || resp.statusText);

          const fileRows = js.listings || [];
          allRows = [...allRows, ...fileRows];
          processedCount++;

          setFileStatus((prev) => ({ ...prev, [file.name]: "completed" }));
          setFileRowCounts((prev) => ({
            ...prev,
            [file.name]: fileRows.length,
          }));
          toast.success(`Parsed ${fileRows.length} rows from ${file.name}`);
        } catch (e: unknown) {
          setFileStatus((prev) => ({ ...prev, [file.name]: "error" }));
          toast.error(
            `Failed to parse ${file.name}: ${e instanceof Error ? e.message : String(e)}`,
          );
        }
      }

      setRows(allRows);
      if (processedCount > 0) {
        toast.success(
          `Successfully parsed ${allRows.length} total rows from ${processedCount} files`,
        );
      }
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      toast.error(errorMessage);
      setRows(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const startImport = React.useCallback(async () => {
    if (!rows || !rows.length) return;
    const hash = (s: string) => {
      let h = 5381;
      for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
      return (h >>> 0).toString(16);
    };
    const makeId = (r: ImportRow, index: number) => {
      const normTitle = String(r.title || "")
        .trim()
        .toLowerCase();
      const normAddr = String(r.address || "")
        .trim()
        .toLowerCase();
      const normSqm =
        r.sqm != null && r.sqm !== "" ? Math.round(Number(r.sqm)) : 0;
      const normCat = String(r.category || "self-storage").toLowerCase();
      // Add index to make each ID unique, even for duplicate data
      return `imp_${hash(`${normTitle}|${normAddr}|${normSqm}|${normCat}|${index}`)}`;
    };

    // Check for duplicates for informational purposes only
    const idCounts = new Map<string, number>();
    const duplicates: string[] = [];

    rows.forEach((r, index) => {
      const baseId = `imp_${hash(
        `${String(r.title || "")
          .trim()
          .toLowerCase()}|${String(r.address || "")
          .trim()
          .toLowerCase()}|${r.sqm != null && r.sqm !== "" ? Math.round(Number(r.sqm)) : 0}|${String(r.category || "self-storage").toLowerCase()}`,
      )}`;
      const count = idCounts.get(baseId) || 0;
      idCounts.set(baseId, count + 1);

      if (count > 0) {
        duplicates.push(
          `Row ${index + 1}: ${r.title} - ${r.address} (${r.sqm}m²)`,
        );
      }
    });

    const uniqueCount = idCounts.size;
    const duplicateCount = rows.length - uniqueCount;

    if (duplicateCount > 0) {
      // eslint-disable-next-line no-console
      console.log(
        `Found ${duplicateCount} duplicate entries out of ${rows.length} total:`,
      );
      // eslint-disable-next-line no-console
      console.log(duplicates.slice(0, 10)); // Show first 10 duplicates
      toast.info(
        `Found ${duplicateCount} duplicate entries. All ${rows.length} entries will be imported with unique IDs.`,
      );
    }

    setImporting(true);
    setProgress({ done: 0, total: rows.length });
    let done = 0;
    let success = 0;
    for (const [index, r] of rows.entries()) {
      try {
        let latitude: number | undefined = r.latitude;
        let longitude: number | undefined = r.longitude;
        if ((!latitude || !longitude) && r.address) {
          try {
            const g = await geocodeAddress(r.address);
            if (g) {
              latitude = g.latitude;
              longitude = g.longitude;
            }
          } catch {}
        }
        const body = {
          id: makeId(r, index),
          title: r.title || "Storage Unit",
          subtitle: r.subtitle || "Self-storage",
          priceperday: Math.round((Number(r.monthly || 0) / 30) * 100) / 100,
          image: r.image || "",
          address: r.address || null,
          latitude: latitude ?? null,
          longitude: longitude ?? null,
          sqm: r.sqm == null || r.sqm === "" ? null : Math.round(Number(r.sqm)),
          type: (r.category || "self-storage") as string,
        };
        const resp = await fetchApi("/api/admin/listings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-admin-token": token,
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        });
        const js = await resp.json();
        if (!resp.ok || js.ok === false)
          throw new Error(js?.error || resp.statusText);
        success++;
      } catch {
        // continue on error
      } finally {
        done++;
        setProgress({ done, total: rows.length });
      }
    }
    setImporting(false);
    onImported();

    toast.success(`Imported ${success}/${rows.length} listings`);
  }, [rows, token, onImported]);

  const clearFiles = React.useCallback(() => {
    setFiles([]);
    setRows(null);
    setFileStatus({});
    setFileRowCounts({});
  }, []);

  return (
    <Card className="overflow-hidden">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <CardHeader className="bg-secondary/30 p-4 sm:p-6 border-b cursor-pointer hover:bg-secondary/40 transition-colors min-h-[60px] flex items-center">
            <CardTitle className="text-lg flex items-center justify-between w-full">
              <div className="flex items-center gap-3">
                <Upload className="h-5 w-5 flex-shrink-0" />
                <span className="flex items-center">
                  Bulk Import (Excel .xlsx or .csv)
                </span>
              </div>
              <ChevronDown
                className={`h-5 w-5 flex-shrink-0 transition-transform duration-200 ${
                  isOpen ? "transform rotate-180" : ""
                }`}
              />
            </CardTitle>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 flex-wrap">
              <input
                type="file"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                multiple
                onChange={(e) => onFiles(e.target.files)}
                disabled={busy}
              />
              {files.length > 0 && (
                <div className="text-xs text-muted-foreground">
                  {files.length} file{files.length > 1 ? "s" : ""} selected
                </div>
              )}
              {rows && rows.length > 0 && (
                <Button size="sm" onClick={startImport} disabled={importing}>
                  {importing
                    ? `Importing ${progress.done}/${progress.total}…`
                    : `Import ${rows.length} listings`}
                </Button>
              )}
              {files.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={clearFiles}
                  disabled={busy || importing}
                >
                  Clear Files
                </Button>
              )}
            </div>

            {/* File status display */}
            {files.length > 0 && (
              <div className="mt-3 space-y-2">
                <div className="text-xs font-medium text-muted-foreground">
                  File Status:
                </div>
                {files.map((file) => (
                  <div
                    key={file.name}
                    className="flex items-center gap-2 text-xs"
                  >
                    <div
                      className={`w-2 h-2 rounded-full ${
                        fileStatus[file.name] === "completed"
                          ? "bg-green-500"
                          : fileStatus[file.name] === "error"
                            ? "bg-red-500"
                            : fileStatus[file.name] === "processing"
                              ? "bg-yellow-500"
                              : "bg-gray-400"
                      }`}
                    />
                    <span className="truncate max-w-[200px]">{file.name}</span>
                    <span className="text-muted-foreground">
                      {fileStatus[file.name] === "completed"
                        ? "✓"
                        : fileStatus[file.name] === "error"
                          ? "✗"
                          : fileStatus[file.name] === "processing"
                            ? "⏳"
                            : "⏸"}
                    </span>
                    {fileStatus[file.name] === "completed" &&
                      fileRowCounts[file.name] && (
                        <span className="text-muted-foreground">
                          ({fileRowCounts[file.name]} rows)
                        </span>
                      )}
                  </div>
                ))}
              </div>
            )}
            {rows && rows.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="text-xs w-full">
                  <thead>
                    <tr className="bg-muted/30">
                      <th className="px-2 py-1 text-left">Title</th>
                      <th className="px-2 py-1 text-left">Monthly</th>
                      <th className="px-2 py-1 text-left">m²</th>
                      <th className="px-2 py-1 text-left">Address</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 10).map((r, i) => (
                      <tr key={i} className="border-t">
                        <td className="px-2 py-1 truncate max-w-[260px]">
                          {r.title}
                        </td>
                        <td className="px-2 py-1">
                          {formatCurrency(Number(r.monthly || 0))}
                        </td>
                        <td className="px-2 py-1">{r.sqm ?? "-"}</td>
                        <td className="px-2 py-1 truncate max-w-[260px]">
                          {r.address ?? "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 10 && (
                  <div className="mt-1 text-xs text-muted-foreground">
                    …and {rows.length - 10} more
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
