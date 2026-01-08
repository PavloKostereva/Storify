import axiosInstance from "./axios";
import type { AxiosInstance } from "axios";

export { default as api } from "./axios";

export function createAdminApi(adminToken: string): AxiosInstance {
  const adminAxios = axiosInstance.create({
    baseURL: "/api",
    timeout: 30000,
    headers: {
      "Content-Type": "application/json",
    },
  });

  adminAxios.interceptors.request.use(
    (config) => {
      if (config.headers) {
        config.headers["x-admin-token"] = adminToken;
        config.headers.Authorization = `Bearer ${adminToken}`;
      }
      return config;
    },
    (error) => {
      return Promise.reject(error);
    },
  );

  return adminAxios;
}

export interface ApiResponse<T = unknown> {
  ok?: boolean;
  data?: T;
  error?: string;
  [key: string]: unknown;
}
