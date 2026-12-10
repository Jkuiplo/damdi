import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { photos, uploadToStorage, uploadUrl } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { ErrorBox } from "../../components/ui";

/**
 * Delivery proof. The file goes straight from the phone to object storage via a
 * presigned URL; our services never handle the bytes. The storage event then
 * triggers the AI check, and we poll until the verdict arrives.
 */
export function PhotoUpload({ orderId }: { orderId: string }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["photos", orderId],
    queryFn: () => photos(orderId),
    refetchInterval: (q) => (q.state.data?.some((p) => p.status === "PENDING") ? 1_500 : false),
  });
  const latest = list.data?.[0];

  if (latest?.status === "VERIFIED") {
    // the order turns DELIVERED server-side; refresh the order lists
    queryClient.invalidateQueries({ queryKey: ["courier-orders"] });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const target = await uploadUrl(orderId, file.type || "image/jpeg");
      await uploadToStorage(target, file);
      await list.refetch();
    } catch (err) {
      setError(err instanceof Error && !("status" in err) ? err.message : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const checking = busy || latest?.status === "PENDING";
  return (
    <div className="space-y-2">
      {latest?.status === "REJECTED" && (
        <div className="flex items-start gap-2 rounded-[var(--radius-field)] bg-danger-tint px-4 py-3 text-sm font-medium text-danger-hover">
          <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden /> Photo rejected: {latest.reason}. Please take another one.
        </div>
      )}
      {latest?.status === "VERIFIED" && (
        <div className="flex items-center gap-2 rounded-[var(--radius-field)] bg-action-tint px-4 py-3 text-sm font-medium">
          <CircleCheck className="size-4 text-action" aria-hidden /> Photo verified, order delivered.
        </div>
      )}
      {checking && (
        <div className="flex items-center gap-2 text-sm text-muted" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> {busy ? "Uploading…" : "Checking the photo…"}
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {latest?.status !== "VERIFIED" && !checking && (
        <label className="block">
          <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="peer sr-only"
            onChange={(e) => onFile(e.target.files?.[0])} />
          <span className="btn btn-primary btn-lg w-full cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-action">
            <Camera className="size-5" aria-hidden /> Take delivery photo
          </span>
        </label>
      )}
    </div>
  );
}
