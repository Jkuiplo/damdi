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
        <div className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          <CircleX className="mt-0.5 size-4 shrink-0" /> Photo rejected: {latest.reason}. Please take another one.
        </div>
      )}
      {latest?.status === "VERIFIED" && (
        <div className="flex items-center gap-2 rounded-xl bg-primary-soft px-3 py-2 text-sm">
          <CircleCheck className="size-4 text-primary-dark" /> Photo verified, order delivered.
        </div>
      )}
      {checking && (
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <LoaderCircle className="size-4 animate-spin" /> {busy ? "Uploading…" : "Checking the photo…"}
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {latest?.status !== "VERIFIED" && !checking && (
        <label className="block">
          <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only"
            onChange={(e) => onFile(e.target.files?.[0])} />
          <span className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-ink shadow-sm hover:brightness-95">
            <Camera className="size-4" /> Take delivery photo
          </span>
        </label>
      )}
    </div>
  );
}
