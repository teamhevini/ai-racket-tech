import * as React from "react";
import { toast } from "sonner";
import { Sheet } from "@/components/ui/sheet";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { useSaveStringer } from "@/hooks/use-bag";
import type { SavedStringerJson } from "@/lib/types";
import { useTranslation } from "react-i18next";

type Values = {
  stringerName: string;
  stringerAddress: string;
  phone: string;
  email: string;
  website: string;
  notes: string;
  stringerPlaceId?: string | null;
};

const empty: Values = { stringerName: "", stringerAddress: "", phone: "", email: "", website: "", notes: "" };

/** Add or edit one of "my stringers". */
export function StringerForm({
  open,
  onOpenChange,
  stringer,
  initial,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  stringer?: SavedStringerJson | null;
  /** Prefill for a new stringer, e.g. from a search result. */
  initial?: Partial<Values>;
  onSaved?: (s: SavedStringerJson) => void;
}) {
  const [values, setValues] = React.useState<Values>(empty);
  const [error, setError] = React.useState<{ field?: string; message: string } | null>(null);
  const save = useSaveStringer();
  const { t } = useTranslation("market");

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setValues(
      stringer
        ? {
            stringerName: stringer.stringerName,
            stringerAddress: stringer.stringerAddress ?? "",
            phone: stringer.phone ?? "",
            email: stringer.email ?? "",
            website: stringer.website ?? "",
            notes: stringer.notes ?? "",
          }
        : { ...empty, ...initial },
    );
  }, [open, stringer, initial]);

  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const saved = await save.mutateAsync({ id: stringer?.id, data: values });
      toast.success(stringer ? t("form.updated") : "alreadySaved" in saved && saved.alreadySaved ? t("form.already") : t("form.saved"));
      onSaved?.(saved);
      onOpenChange(false);
    } catch (err) {
      setError({ field: err instanceof ApiError ? err.field : undefined, message: err instanceof Error ? err.message : t("form.saveError") });
    }
  }

  const fieldError = (f: string) => (error?.field === f ? error.message : null);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={stringer ? t("form.editTitle") : t("form.addTitle")}
      description={t("form.sub")}
      footer={
        <Button form="stringer-form" type="submit" className="w-full" size="lg" loading={save.isPending}>
          {stringer ? t("form.saveChanges") : t("form.save")}
        </Button>
      }
    >
      <form id="stringer-form" onSubmit={submit} className="space-y-4">
        <Field label={t("form.name")} error={fieldError("stringerName")}>
          <Input value={values.stringerName} onChange={set("stringerName")} placeholder={t("form.namePlaceholder")} autoComplete="organization" required />
        </Field>
        <Field label={t("form.address")} optional error={fieldError("stringerAddress")}>
          <Input value={values.stringerAddress} onChange={set("stringerAddress")} placeholder={t("form.addressPlaceholder")} autoComplete="street-address" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("form.phone")} optional error={fieldError("phone")}>
            <Input value={values.phone} onChange={set("phone")} type="tel" inputMode="tel" placeholder="+1 555 0100" autoComplete="tel" />
          </Field>
          <Field label={t("form.email")} optional error={fieldError("email")}>
            <Input value={values.email} onChange={set("email")} type="email" inputMode="email" placeholder="shop@example.com" autoComplete="email" />
          </Field>
        </div>
        <Field label={t("form.website")} optional error={fieldError("website")}>
          <Input value={values.website} onChange={set("website")} type="url" inputMode="url" placeholder="https://" />
        </Field>
        <Field label={t("form.notes")} optional hint={t("form.notesHint")}>
          <Textarea value={values.notes} onChange={set("notes")} placeholder={t("form.notesPlaceholder")} />
        </Field>
        {error && !error.field && (
          <p className="reveal text-sm text-danger" role="alert">
            {error.message}
          </p>
        )}
      </form>
    </Sheet>
  );
}
