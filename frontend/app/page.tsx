import { BrandMark } from "@/components/dashboard/BrandMark";
import { ModeToggle } from "@/components/ModeToggle";
import { ArrowRight, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border/70">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <Image
              src="/app_logo_icon_dark.svg"
              alt="Hepfol"
              width={28}
              height={28}
            />
            <BrandMark className="text-lg" />
          </Link>

          <div className="flex items-center gap-3">
            <ModeToggle />
            <Link
              href="/auth/signin"
              className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Sign in
            </Link>
            <Link
              href="/auth/signup"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          <Sparkles className="size-3.5" />
          Repurpose once, publish everywhere
        </span>

        <h1 className="mt-6 font-heading text-4xl font-semibold tracking-tight sm:text-6xl">
          Turn one recording into platform-native social posts.
        </h1>

        <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          Upload your audio, video, images, or PDF once. Hepfol transcribes and
          rewrites tailored posts for LinkedIn, X, Instagram, TikTok, Facebook,
          and Threads in seconds.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/dashboard/home"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90"
          >
            Open workspace
            <ArrowRight className="size-4" />
          </Link>
          <Link
            href="/auth/signin"
            className="inline-flex items-center rounded-xl border border-border bg-card px-6 py-3 text-sm font-medium transition-colors hover:bg-muted"
          >
            Sign in to account
          </Link>
        </div>
      </main>
    </div>
  );
}
