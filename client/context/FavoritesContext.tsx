import { createContext, useContext, useCallback, useMemo } from "react";
import { Listing } from "./ListingsContext";
import { useAuth } from "./AuthContext";
import { useApiQuery, useApiMutation } from "@/hooks/useApiQuery";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import api from "@/lib/axios";
import type { AxiosError } from "axios";

export type FavoritesContextType = {
  favorites: Listing[];
  addToFavorites: (listing: Listing) => Promise<void>;
  removeFromFavorites: (listingId: string) => Promise<void>;
  isFavorite: (listingId: string) => boolean;
  clearFavorites: () => Promise<void>;
  favoritesCount: number;
  loading: boolean;
  error: string | null;
};

const FavoritesContext = createContext<FavoritesContextType | undefined>(
  undefined,
);

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const { user, session } = useAuth();
  const queryClient = useQueryClient();

  // Load favorites with React Query
  const isAuthenticated = !!user && !!session?.access_token;
  const {
    data: favoritesData,
    isLoading: loading,
    error: queryError,
  } = useApiQuery<Listing[]>(["favorites"], "/favorites", {
    enabled: isAuthenticated,
    retry: false, // Don't retry - if auth fails, user needs to log in
  });

  const favorites: Listing[] = Array.isArray(favoritesData)
    ? favoritesData
    : [];

  const error = useMemo(() => {
    if (!queryError) return null;
    // AxiosError extends Error, so this will work
    if (queryError instanceof Error) {
      return queryError.message;
    }
    // Fallback for unknown error types
    return "Failed to load favorites";
  }, [queryError]);

  // Add to favorites mutation
  const addMutation = useApiMutation<{ ok: boolean }, { listingId: string }>(
    "/favorites",
    "POST",
    {
      onSuccess: (_, variables) => {
        // Only invalidate if user is authenticated
        if (isAuthenticated) {
          queryClient.invalidateQueries({ queryKey: ["favorites"] });
        }
      },
    },
  );

  const addToFavorites = useCallback(
    async (listing: Listing) => {
      if (!session?.access_token) {
        throw new Error("You must be logged in to add favorites");
      }
      // Optimistically update cache
      queryClient.setQueryData<Listing[]>(["favorites"], (old = []) => {
        if (old.some((fav) => fav.id === listing.id)) return old;
        return [...old, listing];
      });
      await addMutation.mutateAsync({ listingId: listing.id });
    },
    [session?.access_token, addMutation, queryClient],
  );

  // Remove from favorites mutation
  const removeMutation = useMutation<{ ok: boolean }, AxiosError, string>({
    mutationFn: async (listingId: string) => {
      const response = await api.delete(`/favorites/${listingId}`);
      return response.data;
    },
    onSuccess: () => {
      // Only invalidate if user is authenticated
      if (isAuthenticated) {
        queryClient.invalidateQueries({ queryKey: ["favorites"] });
      }
    },
  });

  const removeFromFavorites = useCallback(
    async (listingId: string) => {
      if (!session?.access_token) {
        throw new Error("You must be logged in to remove favorites");
      }
      // Optimistically update cache
      queryClient.setQueryData<Listing[]>(["favorites"], (old = []) =>
        old.filter((fav) => fav.id !== listingId),
      );
      try {
        await removeMutation.mutateAsync(listingId);
      } catch (err) {
        // Revert optimistic update on error
        // Only invalidate if user is authenticated
        if (isAuthenticated) {
          queryClient.invalidateQueries({ queryKey: ["favorites"] });
        }
        throw err;
      }
    },
    [session?.access_token, removeMutation, queryClient],
  );

  const isFavorite = useCallback(
    (listingId: string) => {
      return favorites.some((fav) => fav.id === listingId);
    },
    [favorites],
  );

  const clearFavorites = useCallback(async () => {
    if (!session?.access_token) {
      throw new Error("You must be logged in to clear favorites");
    }

    for (const favorite of favorites) {
      await removeFromFavorites(favorite.id);
    }
  }, [favorites, removeFromFavorites, session?.access_token]);

  const favoritesCount = favorites.length;

  const value = {
    favorites,
    addToFavorites,
    removeFromFavorites,
    isFavorite,
    clearFavorites,
    favoritesCount,
    loading,
    error,
  };

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFavorites() {
  const context = useContext(FavoritesContext);
  if (context === undefined) {
    throw new Error("useFavorites must be used within a FavoritesProvider");
  }
  return context;
}
