/**
 * Shared code between client and server
 * Useful to share types between client and server
 * and/or small pure JS functions that can be used on both client and server
 */

/**
 * Example response type for /api/demo
 */
export interface DemoResponse {
  message: string;
}

/**
 * Request type for /api/save-iban
 */
export interface SaveIbanRequest {
  iban: string;
}

/**
 * Response type for /api/save-iban
 */
export interface SaveIbanResponse {
  ok: boolean;
  message?: string;
  error?: string;
}

/**
 * Ghost Listing Types
 */
export interface GhostListing {
  id: number;
  title: string;
  description: string;
  originalPrice: string;
  size?: string;
  location: string;
  originalImageUrl?: string;
  sellerEmail?: string;
  sourcePlatform?: string;
  status: "pending_claim" | "claimed" | "expired";
  expiresAt: string;
  claimToken: string;
}

export interface GhostListingResponse {
  id: number;
  title: string;
  description: string;
  originalPrice: string;
  size?: string;
  location: string;
  originalImageUrl?: string;
  sellerEmail?: string;
  sourcePlatform?: string;
  status: "pending_claim" | "claimed" | "expired";
  expiresAt: string;
}

export interface ClaimGhostListingRequest {
  customerPrice: string;
  customerImage: File;
  customerEmail?: string;
}

export interface ClaimGhostListingResponse {
  success: boolean;
  message: string;
  claimId?: number;
  error?: string;
  code?: string;
  details?: string;
}

/**
 * Request to create a ghost listing from scraped data
 */
export interface CreateGhostListingRequest {
  title: string;
  description?: string;
  originalPrice?: string;
  size?: string;
  location: string;
  originalImageUrl?: string;
  sellerEmail: string;
  sellerName?: string;
  sourcePlatform: "gumtree" | "ebay" | "facebook" | string;
  expiresInDays?: number;
}

/**
 * Response after creating a ghost listing
 */
export interface CreateGhostListingResponse {
  ok: boolean;
  message: string;
  ghostListing?: {
    id: number;
    claimToken: string;
    claimUrl: string;
    expiresAt: string;
  };
  error?: string;
  details?: string;
}
