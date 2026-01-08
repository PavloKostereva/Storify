// Support runtime override for development: window.__MAPBOX_TOKEN_OVERRIDE__ or localStorage key 'dev_mapbox_token'
interface WindowWithMapboxToken extends Window {
  __MAPBOX_TOKEN_OVERRIDE__?: string;
  __MAPBOX_TOKEN_TRANSPORT_OVERRIDE__?: string;
}

const runtimeToken =
  typeof window !== "undefined"
    ? (window as unknown as WindowWithMapboxToken).__MAPBOX_TOKEN_OVERRIDE__ ||
      localStorage.getItem("dev_mapbox_token")
    : null;
export const MAPBOX_TOKEN =
  (runtimeToken as string) ||
  (import.meta.env.VITE_MAPBOX_TOKEN as string) ||
  "";

// Separate token for Transport if provided: window.__MAPBOX_TOKEN_TRANSPORT_OVERRIDE__ or localStorage 'dev_mapbox_token_transport'
const runtimeTransport =
  typeof window !== "undefined"
    ? (window as unknown as WindowWithMapboxToken)
        .__MAPBOX_TOKEN_TRANSPORT_OVERRIDE__ ||
      localStorage.getItem("dev_mapbox_token_transport")
    : null;
export const MAPBOX_TOKEN_TRANSPORT =
  (runtimeTransport as string) ||
  (import.meta.env.VITE_MAPBOX_TOKEN_TRANSPORT as string) ||
  MAPBOX_TOKEN;
