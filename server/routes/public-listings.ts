import type { RequestHandler } from "express";
import { createClient } from "@supabase/supabase-js";
import { seedListings } from "../../shared/seed-listings";

interface Listing {
  id: string;
  title?: string;
  subtitle?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  owner_email?: string;
  owner_name?: string;
  sqm?: number;
  features?: string;
  priceperday?: number;
  status?: string;
  photos?: string | unknown;
  created_at?: string;
  [key: string]: unknown;
}

interface SupabaseQueryBuilder {
  range: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: Listing[] | null;
    error: { message: string } | null;
  }>;
}

// Helper function to calculate booking end date
function calculateEndDate(startDate: Date, durationDays: number): Date {
  const end = new Date(startDate);
  end.setDate(end.getDate() + Math.max(1, durationDays));
  return end;
}

// Helper function to check if a booking is active (covers current or future period)
function isBookingActive(
  cycle: string | null,
  duration: string | null,
  createdAt?: string | null,
): boolean {
  if (!duration) return false;

  try {
    const days = Number(duration) || 0;
    if (days <= 0) return false;

    let start: Date;

    // Try to parse cycle as a date (start_date of booking)
    if (cycle) {
      const cycleDate = new Date(cycle);
      if (!isNaN(cycleDate.getTime())) {
        start = cycleDate;
      } else {
        // cycle is not a valid date (e.g., "monthly", "quarterly")
        // Fall back to created_at or current date
        if (createdAt) {
          const createdDate = new Date(createdAt);
          start = !isNaN(createdDate.getTime()) ? createdDate : new Date();
        } else {
          start = new Date();
        }
      }
    } else {
      // No cycle provided, use created_at or current date
      if (createdAt) {
        const createdDate = new Date(createdAt);
        start = !isNaN(createdDate.getTime()) ? createdDate : new Date();
      } else {
        start = new Date();
      }
    }

    const end = calculateEndDate(start, days);
    const now = new Date();

    // Booking is active if:
    // 1. End date is in the future (booking hasn't expired yet)
    // 2. OR start date is in the future (future booking that will cover this period)
    // This ensures listings disappear for the entire booking period, even if booked in advance
    return end > now;
  } catch {
    return false;
  }
}

export const handlePublicListings: RequestHandler = async (req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_KEY =
      process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;
    const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;

    let approvedListings: Listing[] = [];
    let userListings: Listing[] = [];
    let userEmail: string | null = null;
    const bookedListingIds = new Set<string>(); // Track listings with active bookings

    try {
      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith("Bearer ") && ANON_KEY && SUPA_URL) {
        const token = authHeader.substring(7);
        const userClient = createClient(SUPA_URL, ANON_KEY);
        const {
          data: { user },
          error: authError,
        } = await userClient.auth.getUser(token);
        if (!authError && user?.email) {
          userEmail = user.email.toLowerCase();
        }
      }
    } catch {
      // Ignore auth errors
    }

    if (SUPA_URL && SERVICE_KEY) {
      try {
        const supa = createClient(SUPA_URL, SERVICE_KEY, {
          auth: { persistSession: false },
        });

        const fetchAllRecords = async (
          queryBuilder: () => SupabaseQueryBuilder,
        ) => {
          const PAGE_SIZE = 1000;
          let allRecords: Listing[] = [];
          let page = 0;
          let hasMore = true;

          while (hasMore) {
            const from = page * PAGE_SIZE;
            const to = from + PAGE_SIZE - 1;

            // Create fresh query for each page
            const { data, error } = await queryBuilder().range(from, to);

            if (error) {
              console.error(`Error fetching page ${page}:`, error);
              break;
            }

            if (data && data.length > 0) {
              allRecords = allRecords.concat(data);
              hasMore = data.length === PAGE_SIZE;
              page++;
            } else {
              hasMore = false;
            }
          }

          return allRecords;
        };

        const approvedData = await fetchAllRecords(() =>
          supa
            .from("listings")
            .select("*, photos")
            .eq("status", "approved")
            .is("deleted_at", null)
            .order("created_at", { ascending: false }),
        );

        const approvedError = null;

        // Fetch all user's listings (all statuses) if user is authenticated
        if (userEmail) {
          try {
            // Try ilike first (case-insensitive, works with PostgreSQL)
            const userData = await fetchAllRecords(() =>
              supa
                .from("listings")
                .select("*, photos")
                .ilike("owner_email", userEmail)
                .is("deleted_at", null)
                .order("created_at", { ascending: false }),
            );

            if (userData && userData.length > 0) {
              userListings = userData;
            }
          } catch (userError) {
            // Fallback: fetch all listings and filter case-insensitively
            console.warn(
              "ilike failed, trying case-insensitive filter:",
              userError,
            );
            try {
              const allListingsData = await fetchAllRecords(() =>
                supa
                  .from("listings")
                  .select("*, photos")
                  .is("deleted_at", null)
                  .order("created_at", { ascending: false }),
              );

              if (allListingsData) {
                userListings = allListingsData.filter((listing: Listing) => {
                  const listingEmail = (listing.owner_email || "")
                    .toString()
                    .toLowerCase();
                  return listingEmail === userEmail;
                });
              }
            } catch (e) {
              console.warn("Failed to fetch user listings:", e);
            }
          }
        }

        const allFetchedListings = [...(approvedData || []), ...userListings];
        // Remove duplicates (user's approved listings might be in both)
        const uniqueListings = new Map<string, Listing>();
        allFetchedListings.forEach((listing: Listing) => {
          if (!uniqueListings.has(listing.id)) {
            uniqueListings.set(listing.id, listing);
          } else {
            // Prefer user listing if it exists (might have different status)
            if (userListings.some((ul: Listing) => ul.id === listing.id)) {
              uniqueListings.set(listing.id, listing);
            }
          }
        });

        const allListingsArray = Array.from(uniqueListings.values());

        // Get all active bookings to filter out booked listings
        // This will be used for both approved listings and seed listings
        try {
          const { data: allBookings, error: bookingsError } = await supa
            .from("checkout_bookings")
            .select("listing_id, cycle, duration, created_at");

          if (!bookingsError && allBookings) {
            for (const booking of allBookings) {
              if (!booking.listing_id) {
                continue;
              }

              const isActive = isBookingActive(
                booking.cycle,
                booking.duration,
                booking.created_at,
              );

              // Calculate booking period for logging (both active and inactive)
              let startDate: Date;
              if (booking.cycle) {
                const cycleDate = new Date(booking.cycle);
                startDate = !isNaN(cycleDate.getTime())
                  ? cycleDate
                  : new Date(booking.created_at || new Date());
              } else {
                startDate = new Date(booking.created_at || new Date());
              }
              const _endDate = calculateEndDate(
                startDate,
                Number(booking.duration) || 0,
              );
              const _now = new Date();

              if (isActive) {
                bookedListingIds.add(String(booking.listing_id));
              }
            }
          }
        } catch (bookingsErr) {
          console.warn("Failed to fetch bookings for filtering:", bookingsErr);
          // Continue without filtering if bookings query fails
        }

        if (approvedError && !userEmail) {
          console.warn(
            "Failed to fetch approved listings from database:",
            approvedError.message,
          );
        } else {
          approvedListings = allListingsArray
            // Filter out listings with active bookings
            .filter((listing: Listing) => {
              const listingId = String(listing.id);
              const isBooked = bookedListingIds.has(listingId);
              return !isBooked;
            })
            .filter((listing: Listing) => {
              const lat = Number(listing.latitude);
              const lng = Number(listing.longitude);
              return (
                Number.isFinite(lat) &&
                Number.isFinite(lng) &&
                lat >= -90 &&
                lat <= 90 &&
                lng >= -180 &&
                lng <= 180
              );
            })
            .map((listing: Listing) => {
              let photos = undefined;
              if (listing.photos) {
                if (typeof listing.photos === "string") {
                  try {
                    // First parse
                    const firstParse = JSON.parse(listing.photos);
                    // If it's still a string, parse again (double JSON)
                    if (typeof firstParse === "string") {
                      photos = JSON.parse(firstParse);
                    } else {
                      photos = firstParse;
                    }
                  } catch (e) {
                    console.error("Failed to parse photos JSON:", e);
                    photos = undefined;
                  }
                } else {
                  photos = listing.photos;
                }
              }
              return {
                ...listing,
                photos,
                status: listing.status || "pending", // Ensure status is included
              };
            });
        }
      } catch (e) {
        console.warn(
          "Database connection failed, using seed listings only:",
          e,
        );
      }
    }

    const includeSeed =
      process.env.INCLUDE_SEED_LISTINGS === "1" ||
      process.env.INCLUDE_SEED_LISTINGS === "true";

    // Get booked listing IDs for seed listings if we didn't get them above
    // (This handles the case where seed listings are included but we're not using database)
    let bookedListingIdsForSeed = bookedListingIds;
    if (includeSeed && bookedListingIds.size === 0 && SUPA_URL && SERVICE_KEY) {
      try {
        const supa = createClient(SUPA_URL, SERVICE_KEY, {
          auth: { persistSession: false },
        });
        const { data: allBookings, error: bookingsError } = await supa
          .from("checkout_bookings")
          .select("listing_id, cycle, duration, created_at");

        if (!bookingsError && allBookings) {
          bookedListingIdsForSeed = new Set<string>();
          for (const booking of allBookings) {
            if (
              booking.listing_id &&
              isBookingActive(
                booking.cycle,
                booking.duration,
                booking.created_at,
              )
            ) {
              bookedListingIdsForSeed.add(String(booking.listing_id));
            }
          }
        }
      } catch {
        // Ignore errors for seed listings filtering
        bookedListingIdsForSeed = new Set<string>();
      }
    }

    const seedListingsToInclude = includeSeed
      ? seedListings.filter((listing: Listing) => {
          const lat = Number(listing.latitude);
          const lng = Number(listing.longitude);
          const isValid =
            Number.isFinite(lat) &&
            Number.isFinite(lng) &&
            lat >= -90 &&
            lat <= 90 &&
            lng >= -180 &&
            lng <= 180;
          // Also filter out seed listings that are booked
          const isNotBooked = !bookedListingIdsForSeed.has(String(listing.id));
          return isValid && isNotBooked;
        })
      : [];

    const allListings = [...approvedListings, ...seedListingsToInclude];

    return res.json({ ok: true, listings: allListings });
  } catch (e) {
    console.error("Public listings error", e);
    return res
      .status(500)
      .json({ ok: false, error: "Failed to retrieve public listings" });
  }
};
