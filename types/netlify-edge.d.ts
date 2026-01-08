declare module "https://edge.netlify.com" {
  export interface Context {
    geo?: {
      city?: string;
      country?: {
        code?: string;
        name?: string;
      };
      subdivision?: {
        code?: string;
        name?: string;
      };
      timezone?: string;
      latitude?: number;
      longitude?: number;
    };
    ip?: string;
    requestId?: string;
    site?: {
      id?: string;
      name?: string;
    };
  }
}
