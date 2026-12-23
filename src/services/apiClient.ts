// src/services/apiClient.ts
import axios, { type AxiosRequestConfig } from "axios";
import { withRetries } from "../util/retry";

const WORDPRESS_TIMEOUT = 30000;

const apiClient = axios.create({
  baseURL: import.meta.env.PUBLIC_WORDPRESS_API_URL
    ? import.meta.env.PUBLIC_WORDPRESS_API_URL.replace("?rest_route=/wp/v2/posts", "")
    : "",
  timeout: WORDPRESS_TIMEOUT,
  headers: {
    "Content-Type": "application/json",
  },
});

// Interceptor opcional (puedes agregar logs, tokens, etc.)
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error("❌ Error en API:", error.message);
    throw error;
  }
);

export async function get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  // WordPress sometimes takes longer than expected at build time: retry before failing the build.
  const response = await withRetries(() => apiClient.get<T>(url, config));
  return response.data;
}

/** fetch() against WordPress with the same timeout and retries as the axios client. */
export function fetchWordpress(url: string, init?: RequestInit): Promise<Response> {
  return withRetries(() =>
    fetch(url, { ...init, signal: AbortSignal.timeout(WORDPRESS_TIMEOUT) })
  );
}

export async function post<T, D = unknown>(
  url: string,
  data?: D,
  config?: AxiosRequestConfig
): Promise<T> {
  const response = await apiClient.post<T>(url, data, config);
  return response.data;
}

export async function put<T, D = unknown>(
  url: string,
  data?: D,
  config?: AxiosRequestConfig
): Promise<T> {
  const response = await apiClient.put<T>(url, data, config);
  return response.data;
}

export async function del<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await apiClient.delete<T>(url, config);
  return response.data;
}

export default apiClient;
