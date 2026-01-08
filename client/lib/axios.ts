import axios, {
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from "axios";
import { getSupabase } from "./supabase";

const axiosInstance: AxiosInstance = axios.create({
  baseURL: "/api",
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

axiosInstance.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const protectedEndpoints = ["/favorites", "/ensure-profile"];
    const isProtected = protectedEndpoints.some((endpoint) =>
      config.url?.includes(endpoint),
    );

    try {
      const supa = getSupabase();
      if (supa) {
        const { data } = await supa.auth.getSession();
        const token = data.session?.access_token;

        if (token && config.headers) {
          config.headers.Authorization = `Bearer ${token}`;
          // Debug logging for protected endpoints
          if (isProtected) {
            console.log("🔑 axios: Adding token to request", {
              url: config.url,
              tokenLength: token.length,
              tokenPrefix: token.substring(0, 20),
            });
          }
        } else if (isProtected && !token) {
          console.warn("⚠️ axios: Protected endpoint without token", {
            url: config.url,
            hasSession: !!data.session,
            hasUser: !!data.session?.user,
          });
          // For protected endpoints without token, cancel the request
          // This prevents 401 errors from being logged
          const cancelError = new Error(
            "Request cancelled: authentication required",
          );
          cancelError.name = "CancelledError";
          return Promise.reject(cancelError);
        }
      } else if (isProtected) {
        // No Supabase client and endpoint is protected - cancel request
        const cancelError = new Error(
          "Request cancelled: authentication required",
        );
        cancelError.name = "CancelledError";
        return Promise.reject(cancelError);
      }
    } catch (error) {
      // If error getting session and endpoint is protected, cancel request
      if (isProtected) {
        const cancelError = new Error(
          "Request cancelled: authentication required",
        );
        cancelError.name = "CancelledError";
        return Promise.reject(cancelError);
      }
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

axiosInstance.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    if (error.response?.status === 401) {
      const hadToken = error.config?.headers?.Authorization;
      const url = error.config?.url;

      // Log 401 errors for debugging
      console.warn("⚠️ axios: 401 error received", {
        url,
        hadToken: !!hadToken,
        tokenPrefix: hadToken?.substring(0, 20),
      });

      // Only try to refresh token if we had one before
      if (hadToken) {
        try {
          const supa = getSupabase();
          if (supa) {
            // Get current session - getSession() automatically refreshes if needed
            const { data, error: sessionError } = await supa.auth.getSession();

            if (sessionError) {
              console.error("❌ axios: Failed to get session", {
                error: sessionError.message,
                url,
              });
            } else if (data.session?.access_token && error.config) {
              // Check if we got a new token (different from the one that failed)
              const oldToken = hadToken.replace("Bearer ", "");
              const newToken = data.session.access_token;

              if (oldToken !== newToken) {
                console.log("✅ axios: Got refreshed token, retrying request", {
                  url,
                  newTokenPrefix: newToken.substring(0, 20),
                });
                error.config.headers.Authorization = `Bearer ${newToken}`;
                return axiosInstance.request(error.config);
              } else {
                console.warn(
                  "⚠️ axios: Token unchanged after refresh, request will fail",
                  {
                    url,
                  },
                );
              }
            }
          }
        } catch (refreshError) {
          console.error("❌ axios: Error getting session", {
            error:
              refreshError instanceof Error
                ? refreshError.message
                : String(refreshError),
            url,
          });
        }
      }

      // For 401 errors without a token, silently reject (expected behavior)
      // Note: Browser will still log 401 errors in console, but we prevent retries
      // The query should not execute if enabled: false is set properly
      return Promise.reject(error);
    }

    return Promise.reject(error);
  },
);

export default axiosInstance;
