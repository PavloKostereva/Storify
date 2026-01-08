import { Skeleton } from "./skeleton";
import { ListingCardSkeletonList } from "./ListingCardSkeleton";
import { MapSkeleton } from "./MapSkeleton";
import { ControlsSkeleton, StatsSkeleton } from "./ControlsSkeleton";

export function HomePageSkeleton() {
  return (
    <div className="bg-background text-foreground overflow-x-hidden">
      {/* Top banner skeleton */}
      <section className="border-b bg-[radial-gradient(600px_200px_at_20%_-20%,rgba(59,130,246,0.25),transparent),radial-gradient(600px_200px_at_80%_-20%,rgba(99,102,241,0.25),transparent)] overflow-hidden">
        <div className="container py-8 md:py-10">
          <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <Skeleton className="h-8 w-64 mb-2" />
              <Skeleton className="h-4 w-96 mb-4" />
              <div className="rounded-xl border bg-card/60 p-3 shadow-xl backdrop-blur overflow-hidden">
                <div className="flex gap-2 mb-2">
                  <Skeleton className="h-8 w-24 rounded-full" />
                  <Skeleton className="h-8 w-20 rounded-full" />
                </div>
                <Skeleton className="h-4 w-48" />
              </div>
            </div>
            <div className="hidden md:block">
              <Skeleton className="h-32 w-48 rounded-lg" />
            </div>
          </div>
        </div>
      </section>

      {/* Main content skeleton */}
      <div className="container py-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
          {/* Map section skeleton */}
          <div className="space-y-4">
            <div className="h-[500px] lg:h-[600px]">
              <MapSkeleton />
            </div>

            {/* Map controls skeleton */}
            <div className="flex justify-between items-center">
              <StatsSkeleton />
              <div className="flex gap-2">
                <Skeleton className="h-8 w-16 rounded" />
                <Skeleton className="h-8 w-16 rounded" />
              </div>
            </div>
          </div>

          {/* Sidebar skeleton */}
          <div className="space-y-4">
            {/* Controls skeleton */}
            <div className="p-4 border rounded-lg">
              <ControlsSkeleton />
            </div>

            {/* Listings skeleton */}
            <div className="p-4 border rounded-lg">
              <div className="mb-4">
                <Skeleton className="h-6 w-32 mb-2" />
                <Skeleton className="h-4 w-48" />
              </div>
              <ListingCardSkeletonList count={4} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HomePageSkeletonCompact() {
  return (
    <div className="bg-background text-foreground overflow-x-hidden">
      {/* Compact banner skeleton */}
      <section className="border-b bg-muted/20">
        <div className="container py-4">
          <div className="flex items-center justify-between">
            <div>
              <Skeleton className="h-6 w-48 mb-1" />
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="h-8 w-24 rounded-full" />
          </div>
        </div>
      </section>

      {/* Main content skeleton */}
      <div className="container py-4">
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          {/* Map section skeleton */}
          <div className="h-[400px]">
            <MapSkeleton />
          </div>

          {/* Sidebar skeleton */}
          <div className="space-y-3">
            <div className="p-3 border rounded-lg">
              <ControlsSkeleton />
            </div>
            <div className="p-3 border rounded-lg">
              <ListingCardSkeletonList count={3} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
