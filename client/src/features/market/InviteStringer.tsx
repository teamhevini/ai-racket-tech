import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Copy, MessageCircle, MessageSquare, Send } from "lucide-react";
import { Link, useLocation } from "wouter";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { api, ApiError } from "@/lib/api";

interface InviteResponse {
  code: string;
  url: string;
  message: string;
  stringerName: string;
  phone: string | null;
  /** False when a signed-out visitor sent it: nobody to tell when they join. */
  tracked?: boolean;
}

/** Who is being invited: a stringer in "My stringers", or a result straight from the nearby list. */
export type InviteTarget = { savedStringerId: number } | { place: { placeId: string; name: string; address?: string | null } };

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

// Signed-out visitors' invites are remembered on this device so the list still says "Invited".
const LOCAL_KEY = "10is.invitedPlaces";
export function locallyInvited(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function rememberInvited(placeId: string) {
  try {
    const s = locallyInvited();
    s.add(placeId);
    localStorage.setItem(LOCAL_KEY, JSON.stringify([...s].slice(-200)));
  } catch {
    /* private mode */
  }
}

/**
 * "Invite {stringer} to 10IS": the player sends a link from their own phone.
 * 10IS never messages the stringer itself.
 */
export function InviteStringerButton({
  savedStringerId,
  name,
  children,
  ...buttonProps
}: { savedStringerId: number; name: string; children?: React.ReactNode } & Omit<ButtonProps, "onClick" | "asChild">) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button {...buttonProps} onClick={() => setOpen(true)}>
        {children ?? (
          <>
            <Send /> Invite {firstName(name)} to 10IS
          </>
        )}
      </Button>
      <InviteStringerSheet open={open} onOpenChange={setOpen} target={{ savedStringerId }} name={name} />
    </>
  );
}

export function InviteStringerSheet({
  open,
  onOpenChange,
  target,
  savedStringerId,
  name,
  title,
  description,
  extra,
  onInvited,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  target?: InviteTarget;
  /** Older call sites: same as target={{ savedStringerId }}. */
  savedStringerId?: number;
  name: string;
  title?: string;
  description?: string;
  /** Rendered under the message, e.g. a way to book someone else instead. */
  extra?: React.ReactNode;
  /** Called once the link exists, so the list can show "Invited". */
  onInvited?: () => void;
}) {
  const [copied, setCopied] = React.useState(false);
  const [, navigate] = useLocation();
  const who: InviteTarget = target ?? { savedStringerId: savedStringerId! };
  const isPlace = "place" in who;
  const invite = useMutation({
    mutationFn: () =>
      "place" in who
        ? api<InviteResponse>("POST", "/api/stringers/invites", who.place)
        : api<InviteResponse>("POST", `/api/stringers/saved/${who.savedStringerId}/invite`),
    onSuccess: () => {
      if ("place" in who) rememberInvited(who.place.placeId);
      onInvited?.();
    },
    onError: (e) => {
      // They've joined since the list loaded: no invite needed, go and book them.
      if (e instanceof ApiError && e.status === 409) {
        toast.success(e.message, { description: e.slug ? "Opening their page so you can book." : undefined });
        onOpenChange(false);
        if (e.slug) navigate(`/shops/${e.slug}?book=1`);
        return;
      }
      toast.error(e instanceof ApiError ? e.message : "Couldn't create the invite. Try again.");
      onOpenChange(false);
    },
  });

  React.useEffect(() => {
    if (open && !invite.data && !invite.isPending) invite.mutate();
    if (!open) setCopied(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const data = invite.data;
  const short = isPlace ? name : firstName(name);
  const canShare = typeof navigator !== "undefined" && !!navigator.share;
  const smsHref = data ? `sms:${data.phone ? data.phone.replace(/[^\d+]/g, "") : ""}?&body=${encodeURIComponent(data.message)}` : null;
  const waHref = data ? `https://wa.me/?text=${encodeURIComponent(data.message)}` : null;
  const sentNote = data?.tracked === false ? "Log in next time and we'll tell you when they join." : "We'll tell you when they open their shop.";

  async function share() {
    if (!data) return;
    try {
      await navigator.share({ text: data.message });
      toast.success("Invite sent", { description: sentNote });
      onOpenChange(false);
    } catch {
      /* share sheet dismissed */
    }
  }

  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.message);
      setCopied(true);
      toast.success("Copied", { description: "Paste it into a text, WhatsApp or DM to the shop." });
    } catch {
      toast.error("Couldn't copy. Select the message and copy it yourself.");
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title ?? `Invite ${short} to 10IS`}
      description={description ?? "Send it from your phone. 10IS never messages the stringer."}
      footer={
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          {smsHref && (
            <Button asChild variant="outline" size="lg" className={!data ? "pointer-events-none opacity-50" : undefined}>
              <a href={smsHref} onClick={() => toast.success("Opening Messages", { description: sentNote })}>
                <MessageSquare /> Text
              </a>
            </Button>
          )}
          {waHref && (
            <Button asChild variant="outline" size="lg">
              <a href={waHref} target="_blank" rel="noopener noreferrer">
                <MessageCircle /> WhatsApp
              </a>
            </Button>
          )}
          {canShare ? (
            <Button size="lg" onClick={share} disabled={!data} loading={invite.isPending} className="col-span-2 sm:col-span-1">
              <Send /> Share invite
            </Button>
          ) : (
            <Button size="lg" onClick={copy} disabled={!data} loading={invite.isPending} className="col-span-2 sm:col-span-1">
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy message"}
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <ol className="space-y-2 text-sm leading-relaxed text-muted">
          <li>
            <span className="font-semibold text-ink">1.</span> {short} gets a free shop on 10IS: online bookings and a job queue.
          </li>
          <li>
            <span className="font-semibold text-ink">2.</span> Your link opens their sign-up with {isPlace ? "the shop's name and address" : "their name"} already filled in.
          </li>
          <li>
            <span className="font-semibold text-ink">3.</span> When they join, {data?.tracked === false ? "they show up with a Book button" : "we tell you, and they're in your stringers with a Book button"}.
          </li>
        </ol>
        <div className="rounded-2xl bg-surface-2/70 p-4">
          <p className="eyebrow mb-2">Your message</p>
          {data ? (
            <p className="select-all whitespace-pre-line break-words text-[0.9375rem] leading-relaxed">{data.message}</p>
          ) : (
            <div className="space-y-2" aria-busy="true">
              <div className="skeleton h-4 w-full" />
              <div className="skeleton h-4 w-5/6" />
              <div className="skeleton h-4 w-2/3" />
            </div>
          )}
        </div>
        {canShare && data && (
          <button type="button" onClick={copy} className="text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
            {copied ? "Copied" : "Or copy the message"}
          </button>
        )}
        {data?.tracked === false && (
          <p className="rounded-2xl bg-surface-2/70 px-4 py-3 text-sm text-muted">
            Want to know when they join?{" "}
            <Link href="/signup" className="font-semibold text-ink underline underline-offset-4">
              Join free
            </Link>{" "}
            and invite from your account.
          </p>
        )}
        {extra}
      </div>
    </Sheet>
  );
}
