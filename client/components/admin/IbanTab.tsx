import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import IbanFilters from "./IbanFilters";

interface IbanSubmission {
  id: string;
  email?: string;
  iban?: string;
  submitted_at?: string;
  [key: string]: unknown;
}

interface IbanTabProps {
  token: string;
  ibanSubmissions: IbanSubmission[];
  ibanLoading: boolean;
  onLoadIbanSubmissions: () => void;
  ibanSearchTerm: string;
  setIbanSearchTerm: (value: string) => void;
  ibanSortBy: "email" | "iban" | "submitted_at";
  setIbanSortBy: (value: "email" | "iban" | "submitted_at") => void;
  ibanSortOrder: "asc" | "desc";
  setIbanSortOrder: (value: "asc" | "desc") => void;
  ibanDateRange: { from: string; to: string };
  setIbanDateRange: (value: { from: string; to: string }) => void;
  filteredAndSortedIbanData: IbanSubmission[];
}

export default function IbanTab({
  token: _token,
  ibanSubmissions,
  ibanLoading,
  onLoadIbanSubmissions,
  ibanSearchTerm,
  setIbanSearchTerm,
  ibanSortBy,
  setIbanSortBy,
  ibanSortOrder,
  setIbanSortOrder,
  ibanDateRange,
  setIbanDateRange,
  filteredAndSortedIbanData,
}: IbanTabProps) {
  const handleCopyIban = (iban: string) => {
    navigator.clipboard.writeText(iban);
    toast.success("IBAN copied to clipboard");
  };

  const handleContact = (email: string, iban: string) => {
    window.open(
      `mailto:${email}?subject=IBAN Verification&body=Hello, we need to verify your IBAN: ${iban}`,
      "_blank",
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">IBAN Submissions</h2>
        <Button
          variant="outline"
          size="sm"
          onClick={onLoadIbanSubmissions}
          disabled={ibanLoading}
          className="w-full sm:w-auto"
        >
          {ibanLoading ? "Loading..." : "Refresh"}
        </Button>
      </div>

      <IbanFilters
        searchTerm={ibanSearchTerm}
        setSearchTerm={setIbanSearchTerm}
        sortBy={ibanSortBy}
        setSortBy={setIbanSortBy}
        sortOrder={ibanSortOrder}
        setSortOrder={setIbanSortOrder}
        dateRange={ibanDateRange}
        setDateRange={setIbanDateRange}
        filteredCount={filteredAndSortedIbanData.length}
        totalCount={ibanSubmissions.length}
      />

      {ibanLoading ? (
        <div className="text-center py-8 text-muted-foreground">
          Loading IBAN submissions...
        </div>
      ) : filteredAndSortedIbanData.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          No IBAN submissions found
        </div>
      ) : (
        <>
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/30">
                  <th className="px-3 py-2 text-left">Email</th>
                  <th className="px-3 py-2 text-left">IBAN</th>
                  <th className="px-3 py-2 text-left">Submitted At</th>
                  <th className="px-3 py-2 text-left">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedIbanData.map((submission) => (
                  <tr key={submission.id} className="border-t">
                    <td className="px-3 py-2 font-medium">
                      {submission.email}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {submission.iban}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {submission.iban_submitted_at
                        ? new Date(
                            String(submission.iban_submitted_at),
                          ).toLocaleString()
                        : "N/A"}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyIban(submission.iban)}
                        >
                          Copy IBAN
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            handleContact(submission.email, submission.iban)
                          }
                        >
                          Contact
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lg:hidden space-y-3">
            {filteredAndSortedIbanData.map((submission) => (
              <div
                key={submission.id}
                className="border rounded-lg p-4 space-y-3"
              >
                <div className="space-y-2">
                  <div className="font-medium text-sm">{submission.email}</div>
                  <div className="font-mono text-xs bg-muted/30 p-2 rounded break-all">
                    {submission.iban}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Submitted:{" "}
                    {submission.iban_submitted_at
                      ? new Date(
                          String(submission.iban_submitted_at),
                        ).toLocaleString()
                      : "N/A"}
                  </div>
                </div>

                <div className="flex gap-2 pt-2 border-t">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyIban(submission.iban)}
                    className="text-xs flex-1"
                  >
                    Copy IBAN
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      handleContact(submission.email, submission.iban)
                    }
                    className="text-xs flex-1"
                  >
                    Contact
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
