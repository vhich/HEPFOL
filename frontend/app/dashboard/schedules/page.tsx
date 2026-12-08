import { PublishingPostList } from "@/components/dashboard/PublishingPostList";

export default function SchedulesPage() {
  return (
    <section className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PublishingPostList view="schedules" />
    </section>
  );
}
