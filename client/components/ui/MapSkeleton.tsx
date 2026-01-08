import { Skeleton } from "./skeleton";

export function MapSkeleton() {
  return (
    <div className="relative w-full h-full bg-muted/20 rounded-lg overflow-hidden">
      {/* Map container skeleton */}
      <div className="absolute inset-0">
        <Skeleton className="w-full h-full" />

        {/* Map controls skeleton */}
        <div className="absolute top-4 right-4 space-y-2">
          <Skeleton className="h-8 w-8 rounded" />
          <Skeleton className="h-8 w-8 rounded" />
        </div>

        {/* Map attribution skeleton */}
        <div className="absolute bottom-2 left-2">
          <Skeleton className="h-3 w-16" />
        </div>

        {/* Map markers skeleton */}
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
          <div className="flex space-x-2">
            <Skeleton className="h-3 w-3 rounded-full" />
            <Skeleton className="h-3 w-3 rounded-full" />
            <Skeleton className="h-3 w-3 rounded-full" />
          </div>
        </div>
      </div>

      {/* Loading overlay */}
      <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent mx-auto mb-2" />
          <Skeleton className="h-4 w-24 mx-auto" />
        </div>
      </div>
    </div>
  );
}
