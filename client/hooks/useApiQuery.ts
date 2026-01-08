import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryOptions,
  type UseMutationOptions,
} from "@tanstack/react-query";
import api from "@/lib/axios";
import type { AxiosError, AxiosResponse } from "axios";
import { getSupabase } from "@/lib/supabase";

// Helper hook for GET requests with React Query
export function useApiQuery<T = unknown>(
  key: string[],
  url: string,
  options?: Omit<UseQueryOptions<T, AxiosError>, "queryKey" | "queryFn">,
) {
  // Protected endpoints that require authentication
  const protectedEndpoints = ["/favorites", "/ensure-profile"];
  const isProtected = url
    ? protectedEndpoints.some((endpoint) => url.includes(endpoint))
    : false;

  const shouldEnable = options?.enabled !== false;

  const mergedOptions = {
    ...options,
    enabled: shouldEnable,
    retry: (failureCount: number, error: AxiosError) => {
      if (error?.response?.status === 401 || error?.name === "CancelledError") {
        return false;
      }
      if (options?.retry !== undefined) {
        if (typeof options.retry === "function") {
          return options.retry(failureCount, error);
        }
        if (typeof options.retry === "number") {
          return options.retry > failureCount;
        }
        return options.retry; // boolean case
      }
      return failureCount < 3;
    },
    // Suppress error logging for 401 errors - they're expected when user is not authenticated
    onError: (error: AxiosError) => {
      // Don't log 401 errors or cancelled errors - they're expected when user is not authenticated
      if (error?.response?.status !== 401 && error?.name !== "CancelledError") {
        // Only call custom onError if provided and it's not a 401
        const customOnError = (
          options as { onError?: (error: AxiosError) => void }
        )?.onError;
        if (customOnError) {
          customOnError(error);
        }
      }
    },
  };

  return useQuery<T, AxiosError>({
    queryKey: key,
    queryFn: async () => {
      // Double-check enabled state before making request
      // React Query should not call queryFn when enabled is false, but we check anyway
      if (!shouldEnable) {
        const cancelError = new Error("Query is disabled") as AxiosError;
        cancelError.name = "CancelledError";
        throw cancelError;
      }

      // For protected endpoints, verify we have a token before making request
      if (isProtected) {
        try {
          const supa = getSupabase();
          if (supa) {
            const { data } = await supa.auth.getSession();
            if (!data.session?.access_token) {
              const cancelError = new Error(
                "Authentication required",
              ) as AxiosError;
              cancelError.name = "CancelledError";
              throw cancelError;
            }
          } else {
            const cancelError = new Error(
              "Authentication required",
            ) as AxiosError;
            cancelError.name = "CancelledError";
            throw cancelError;
          }
        } catch (error) {
          const cancelError = new Error(
            "Authentication required",
          ) as AxiosError;
          cancelError.name = "CancelledError";
          throw cancelError;
        }
      }

      const response: AxiosResponse<T> = await api.get(url);
      return response.data;
    },
    ...mergedOptions,
  });
}

// Helper hook for POST/PUT/DELETE mutations with React Query
export function useApiMutation<TData = unknown, TVariables = unknown>(
  url: string,
  method: "POST" | "PUT" | "DELETE" | "PATCH" = "POST",
  options?: Omit<
    UseMutationOptions<TData, AxiosError, TVariables>,
    "mutationFn"
  >,
) {
  const queryClient = useQueryClient();

  return useMutation<TData, AxiosError, TVariables>({
    mutationFn: async (data: TVariables) => {
      const response: AxiosResponse<TData> = await api.request({
        url,
        method,
        data,
      });
      return response.data;
    },
    onSuccess: () => {
      // Invalidate relevant queries after mutation
      queryClient.invalidateQueries();
    },
    ...options,
  });
}
