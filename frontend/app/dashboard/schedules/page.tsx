"use client";

import { Button } from "@/components/ui/button";
import { CHANNELS_BY_ID } from "@/lib/channels";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { FileText, Plus, Trash2 } from "lucide-react";

export default function SchedulesPage() {
  const posts = useWorkspaceStore((state) => state.posts);
  const deletePost = useWorkspaceStore((state) => state.deletePost);
  const openComposer = useUiStore((state) => state.openComposer);

  const drafts = posts.filter((post) => post.status === "draft");

  return (
    <section className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Drafts</h1>
          <p className="text-sm text-muted-foreground">
            Review content saved in this browser. Scheduling and publishing aren’t available yet.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => openComposer("generate_post")}
          className="gap-2"
        >
          <Plus className="size-4" />
          Create draft
        </Button>
      </div>

      {drafts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/60 px-6 py-16 text-center">
          <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
            <FileText className="size-6" />
          </div>
          <h2 className="font-heading text-lg font-medium">
            No drafts yet
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Generate or write a post, then save it as a draft to keep it here on this browser.
          </p>
          <Button
            type="button"
            onClick={() => openComposer("generate_post")}
            className="mt-6 gap-2"
          >
            <Plus className="size-4" />
            Create your first draft
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {drafts.map((post) => {
            const meta = CHANNELS_BY_ID[post.channel];
            const Icon = meta?.icon;

            return (
              <div
                key={post.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-3">
                  {meta && Icon && (
                    <span
                      className={cn(
                        "mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl",
                        meta.iconBackground,
                        meta.iconForeground,
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">
                        {post.label}
                      </span>
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                        Draft
                      </span>
                    </div>
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {post.content}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete draft"
                    onClick={() => deletePost(post.id)}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
