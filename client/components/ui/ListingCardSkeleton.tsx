import { Skeleton } from "./skeleton";

export function ListingCardSkeleton() {
  return (
    <div className="group flex w-full items-center gap-2 sm:gap-3 rounded-lg border p-2">
      {/* Image skeleton */}
      <Skeleton className="h-12 w-16 sm:h-14 sm:w-20 flex-shrink-0 rounded-md" />

      {/* Content skeleton */}
      <div className="min-w-0 flex-1 overflow-hidden">
        <Skeleton className="h-4 w-3/4 mb-1" />
        <Skeleton className="h-3 w-1/2 mb-2" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-12" />
        </div>
      </div>

      {/* Price skeleton */}
      <div className="flex-shrink-0 text-right">
        <Skeleton className="h-4 w-20" />
      </div>
    </div>
  );
}

export function ListingCardSkeletonList({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, i) => (
        <ListingCardSkeleton key={i} />
      ))}
    </div>
  );
}

export function ListingCardSkeletonGrid() {
  return (
    <div className="rounded-lg border bg-background p-2 sm:p-3">
      {/* Image skeleton */}
      <div className="relative overflow-hidden rounded-md">
        <Skeleton className="h-32 sm:h-40 w-full" />
      </div>

      {/* Title and price skeleton */}
      <div className="mt-2 sm:mt-3 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <Skeleton className="h-4 w-3/4 mb-1" />
          <Skeleton className="h-3 w-1/2" />
        </div>
        <div className="text-right">
          <Skeleton className="h-4 w-16" />
        </div>
      </div>

      {/* Rating and buttons skeleton */}
      <div className="mt-2 sm:mt-3 flex items-center justify-between gap-1 sm:gap-2">
        <Skeleton className="h-3 w-20" />
        <div className="flex items-center gap-1 sm:gap-2">
          <Skeleton className="h-7 w-16" />
          <Skeleton className="h-7 w-20" />
        </div>
      </div>
    </div>
  );
}

export function ListingCardSkeletonGridList({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <ListingCardSkeletonGrid key={i} />
      ))}
    </div>
  );
}
