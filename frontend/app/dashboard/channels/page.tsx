import { ConnectChannelsPanel } from "@/components/dashboard/composer/ConnectChannelsPanel";
import { ProfileCommentsPanel } from "@/components/dashboard/ProfileCommentsPanel";

export default function ChannelsPage() {
  return (
    <section className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Publishing settings</p>
        <h1 className="mt-2 font-heading text-3xl font-semibold tracking-tight">Channels</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Connect profiles, check their health, and manage where your posts are published.
        </p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <ConnectChannelsPanel />
      </div>
      <ProfileCommentsPanel />
    </section>
  );
}
