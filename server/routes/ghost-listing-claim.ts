import { RequestHandler } from "express";
import multer from "multer";
import { getSupabaseService } from "../lib/supabase";
import { ClaimGhostListingResponse } from "@shared/api";

// Configure multer for memory storage
// Remove file count limit - let multer handle any number of files
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max per file
    // Don't set files limit - let it accept all files
  },
  fileFilter: (req, file, cb) => {
    // Accept only image files
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

export const handleClaimGhostListing: RequestHandler = async (req, res) => {
  try {
    const { token } = req.params;

    if (!token) {
      return res.status(400).json({
        success: false,
        error: "Token is required",
        code: "MISSING_TOKEN",
      } as ClaimGhostListingResponse);
    }

    // Use multer to parse multipart/form-data (multiple files)
    // Use fields() to explicitly define which fields are files
    // This allows both file fields and text fields
    const contentType = req.headers["content-type"] || "";
    console.log("📤 Claim request received:", {
      token,
      contentType,
      contentLength: req.headers["content-length"],
      hasContentType: !!contentType,
      includesMultipart: contentType.includes("multipart/form-data"),
    });

    // Use fields() - allows multiple files with same fieldname and text fields
    // Text fields (customerPrice, customerEmail) are automatically parsed by multer into req.body
    upload.fields([{ name: "customerImages", maxCount: 10 }])(
      req,
      res,
      async (err) => {
        if (err) {
          console.error("❌ Multer error:", err);
          console.error("Error details:", {
            message: err.message,
            field: (err as { field?: string }).field,
            code: (err as { code?: string }).code,
          });
          return res.status(400).json({
            success: false,
            error: err.message || "File upload error",
            code: "UPLOAD_ERROR",
            message: err.message || "File upload error",
          } as ClaimGhostListingResponse);
        }

        // Extract files from fields
        const filesObj = req.files as
          | { [fieldname: string]: Express.Multer.File[] }
          | undefined;
        const files = filesObj?.["customerImages"] || [];
        const customerPrice = req.body.customerPrice;
        const customerEmail = req.body.customerEmail;

        console.log("🔍 Ghost listing claim - Received data:", {
          filesCount: files.length,
          hasCustomerPrice: !!customerPrice,
          hasCustomerEmail: !!customerEmail,
          fileFieldnames: files.map((f) => f.fieldname),
          allFields: filesObj ? Object.keys(filesObj) : [],
        });

        // Validation
        if (
          !customerPrice ||
          typeof customerPrice !== "string" ||
          customerPrice.trim() === ""
        ) {
          return res.status(400).json({
            success: false,
            error: "Price is required",
            code: "MISSING_PRICE",
          } as ClaimGhostListingResponse);
        }

        if (!files || files.length === 0) {
          return res.status(400).json({
            success: false,
            error: "At least one photo is required",
            code: "MISSING_PHOTO",
          } as ClaimGhostListingResponse);
        }

        // Validate price format (basic validation - can be enhanced)
        const pricePattern = /^£?\d+([.,]\d{2})?(\/(pw|week|month|day))?$/i;
        if (!pricePattern.test(customerPrice.trim())) {
          return res.status(400).json({
            success: false,
            error:
              "Invalid price format. Use format like: £50pw, £100/month, or £1200",
            code: "INVALID_PRICE_FORMAT",
          } as ClaimGhostListingResponse);
        }

        const supabaseService = getSupabaseService();
        if (!supabaseService) {
          return res.status(500).json({
            success: false,
            error: "Service not configured",
            code: "SERVICE_ERROR",
          } as ClaimGhostListingResponse);
        }

        // First, verify the ghost listing exists and is claimable
        const { data: ghostListing, error: ghostListingError } =
          await supabaseService
            .from("ghost_listings")
            .select("*")
            .eq("claim_token", token)
            .maybeSingle();

        if (ghostListingError || !ghostListing) {
          return res.status(404).json({
            success: false,
            error: "Listing not found or invalid token",
            message: "Listing not found or invalid token",
            code: "NOT_FOUND",
          } as ClaimGhostListingResponse);
        }

        // Check if expired
        const expiresAt = ghostListing.expires_at
          ? new Date(ghostListing.expires_at)
          : null;
        if (expiresAt && new Date() > expiresAt) {
          return res.status(410).json({
            success: false,
            error: "This claim link has expired",
            code: "EXPIRED",
          } as ClaimGhostListingResponse);
        }

        // Check if already claimed
        // BUT: Allow re-claiming if there's no pending listing for this ghost listing
        // This handles cases where listing creation failed but ghost listing was marked as claimed
        if (ghostListing.status === "claimed") {
          // Check if there's already a pending listing for this ghost listing
          const ownerEmail = customerEmail || ghostListing.seller_email || null;
          if (ownerEmail) {
            try {
              const { data: existingListings } = await supabaseService
                .from("listings")
                .select("id, status, owner_email, created_at")
                .eq("owner_email", ownerEmail.toLowerCase())
                .eq("status", "pending")
                .order("created_at", { ascending: false })
                .limit(1);

              // If there's already a pending listing created recently (within last hour), reject
              if (existingListings && existingListings.length > 0) {
                const recentListing = existingListings[0];
                const listingCreatedAt = new Date(recentListing.created_at);
                const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

                if (listingCreatedAt > oneHourAgo) {
                  console.log(
                    "⚠️ Ghost listing already claimed and has pending listing:",
                    {
                      ghostListingId: ghostListing.id,
                      existingListingId: recentListing.id,
                    },
                  );
                  return res.status(409).json({
                    success: false,
                    error: "This listing has already been claimed",
                    code: "ALREADY_CLAIMED",
                  } as ClaimGhostListingResponse);
                }
              }

              // If no recent pending listing, allow re-claiming (listing creation might have failed)
              console.log(
                "⚠️ Ghost listing marked as claimed but no pending listing found - allowing re-claim",
              );
            } catch (e) {
              console.error("Error checking for existing listings:", e);
              // If check fails, reject to be safe
              return res.status(409).json({
                success: false,
                error: "This listing has already been claimed",
                code: "ALREADY_CLAIMED",
              } as ClaimGhostListingResponse);
            }
          } else {
            // No email provided, can't check - reject to be safe
            return res.status(409).json({
              success: false,
              error: "This listing has already been claimed",
              code: "ALREADY_CLAIMED",
            } as ClaimGhostListingResponse);
          }
        }

        // Upload the customer image to Supabase storage
        const SUPA_URL =
          process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
        const SERVICE_KEY =
          process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY;

        if (!SUPA_URL || !SERVICE_KEY) {
          return res.status(500).json({
            success: false,
            error: "Supabase not configured",
            code: "CONFIG_ERROR",
          } as ClaimGhostListingResponse);
        }

        const { createClient } = await import("@supabase/supabase-js");
        const supa = createClient(SUPA_URL, SERVICE_KEY, {
          auth: { persistSession: false },
        });

        const bucket = "listing-photos-private";

        // Ensure bucket exists
        try {
          interface SupabaseStorage {
            getBucket: (name: string) => Promise<{ data: unknown }>;
            createBucket: (
              name: string,
              options: { public: boolean; fileSizeLimit: string },
            ) => Promise<unknown>;
          }
          const { data: bucketData } = await (
            supa.storage as unknown as SupabaseStorage
          ).getBucket(bucket);
          if (!bucketData) {
            await (supa.storage as unknown as SupabaseStorage).createBucket(
              bucket,
              {
                public: false,
                fileSizeLimit: `${6 * 1024 * 1024}`,
              },
            );
          }
        } catch {
          // Bucket might already exist, continue
        }

        // Upload all images
        const imagePaths: string[] = [];
        const uploadedPaths: string[] = [];

        for (const file of files) {
          const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
          const timestamp = Date.now();
          const random = Math.random().toString(36).substring(2, 8);
          const imagePath = `ghost-claims/${timestamp}_${random}_${safeName}`;

          try {
            // Upload file
            const { data: _uploadData, error: uploadError } = await supa.storage
              .from(bucket)
              .upload(imagePath, file.buffer, {
                contentType: file.mimetype,
                upsert: false,
              });

            if (uploadError) {
              console.error(
                `Supabase upload error for ${file.originalname}:`,
                uploadError,
              );
              // Continue with other files, but note the error
              continue;
            }

            imagePaths.push(imagePath);
            uploadedPaths.push(imagePath);
          } catch (err: unknown) {
            console.error(`Error uploading ${file.originalname}:`, err);
            // Continue with other files
          }
        }

        // Check if at least one image was uploaded successfully
        if (imagePaths.length === 0) {
          return res.status(500).json({
            success: false,
            error: "Failed to upload images. Please try again.",
            code: "UPLOAD_FAILED",
          } as ClaimGhostListingResponse);
        }

        // Store image paths as JSON array (or comma-separated if needed)
        const _imagePathsJson = JSON.stringify(imagePaths);
        // Also store as comma-separated for backward compatibility
        const _imagePathsString = imagePaths.join(",");

        // Helper function to parse price text to price per day
        const parsePriceToPricePerDay = (priceText: string): number => {
          if (!priceText) return 0;
          // Remove currency symbols and whitespace
          const cleaned = priceText.replace(/[£$€,\s]/g, "").toLowerCase();
          // Try to extract number
          const match = cleaned.match(/(\d+\.?\d*)/);
          if (!match) return 0;
          const amount = parseFloat(match[1]);
          if (isNaN(amount) || amount <= 0) return 0;
          // Determine period
          if (
            cleaned.includes("pw") ||
            cleaned.includes("perweek") ||
            cleaned.includes("/week")
          ) {
            // Per week: divide by 7 to get per day
            return Math.round((amount / 7) * 100) / 100;
          } else if (
            cleaned.includes("pm") ||
            cleaned.includes("permonth") ||
            cleaned.includes("/month") ||
            cleaned.includes("pcm")
          ) {
            // Per month: divide by 30 to get per day
            return Math.round((amount / 30) * 100) / 100;
          } else if (
            cleaned.includes("pd") ||
            cleaned.includes("perday") ||
            cleaned.includes("/day")
          ) {
            // Already per day
            return amount;
          } else {
            // Default: assume per week if contains "w", otherwise per month
            if (cleaned.includes("w")) {
              return Math.round((amount / 7) * 100) / 100;
            } else {
              return Math.round((amount / 30) * 100) / 100;
            }
          }
        };

        // Parse customer price to price per day
        const pricePerDay = parsePriceToPricePerDay(customerPrice.trim());
        if (pricePerDay <= 0) {
          // Try to delete uploaded images on error
          try {
            if (uploadedPaths.length > 0) {
              await supa.storage.from(bucket).remove(uploadedPaths);
            }
          } catch {
            // Ignore cleanup errors
          }
          return res.status(400).json({
            success: false,
            error: "Invalid price format. Please check the price.",
            code: "INVALID_PRICE",
          } as ClaimGhostListingResponse);
        }

        // Extract sqm from size field if available
        let sqm: number | null = null;
        if (ghostListing.size) {
          const sizeMatch = ghostListing.size.match(
            /(\d+)\s*(?:ft|ft\.|feet|m|m²|sqm|sq\s*m)/i,
          );
          if (sizeMatch) {
            const sizeValue = parseFloat(sizeMatch[1]);
            // If in feet, convert to sqm (approximate)
            if (ghostListing.size.toLowerCase().includes("ft")) {
              sqm = Math.round(sizeValue * 0.1); // Approximate conversion
            } else {
              sqm = Math.round(sizeValue);
            }
          }
        }

        // Try to find user by email to set owner_id
        let ownerId: string | null = null;
        const ownerEmail = customerEmail || ghostListing.seller_email || null;

        if (ownerEmail) {
          try {
            // Try to find user by email using Supabase Admin API
            const { data: usersData, error: userError } =
              await supabaseService.auth.admin.listUsers({
                page: 1,
                perPage: 1000, // Limit to first 1000 users
              });

            if (!userError && usersData && usersData.users) {
              const user = usersData.users.find(
                (u: { email?: string }) =>
                  u.email?.toLowerCase() === ownerEmail.toLowerCase(),
              );
              if (user) {
                ownerId = user.id;
                console.log("✅ Found user by email, setting owner_id:", {
                  email: ownerEmail,
                  userId: ownerId,
                });
              }
            }
          } catch (e) {
            console.error("Error finding user by email:", e);
            // Continue without owner_id - listing will still work with owner_email
          }
        }

        // Create listing ID
        const crypto = await import("crypto");
        const listingId = crypto.randomUUID();

        // Store photos as JSON array (first image is main image, rest are in photos array)
        const mainImagePath = imagePaths[0];
        const photosPaths = imagePaths.slice(1);
        const photosJson =
          photosPaths.length > 0 ? JSON.stringify(photosPaths) : null;

        // Geocode address to get latitude/longitude for map display
        let latitude: number | null = null;
        let longitude: number | null = null;
        const address = ghostListing.location || null;

        if (address) {
          try {
            // Try Mapbox geocoding first
            const mapboxToken =
              process.env.MAPBOX_SECRET || process.env.VITE_MAPBOX_TOKEN;
            let geocoded = false;

            if (mapboxToken) {
              try {
                const geocodeUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(address)}.json?limit=1&access_token=${mapboxToken}`;
                const geocodeResp = await fetch(geocodeUrl);
                if (geocodeResp.ok) {
                  const geocodeData = await geocodeResp.json();
                  if (
                    geocodeData &&
                    geocodeData.features &&
                    geocodeData.features[0] &&
                    geocodeData.features[0].center &&
                    geocodeData.features[0].center.length >= 2
                  ) {
                    const [lng, lat] = geocodeData.features[0].center;
                    if (Number.isFinite(lat) && Number.isFinite(lng)) {
                      latitude = Number(lat);
                      longitude = Number(lng);
                      geocoded = true;
                      console.log("✅ Geocoded address with Mapbox:", {
                        address,
                        latitude,
                        longitude,
                      });
                    }
                  }
                }
              } catch (e) {
                console.error("Error geocoding with Mapbox:", e);
              }
            }

            // Fallback to OpenStreetMap Nominatim if Mapbox failed
            if (!geocoded) {
              try {
                const osmUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`;
                const osmResp = await fetch(osmUrl, {
                  headers: {
                    Accept: "application/json",
                    "User-Agent": "appboxbox/1.0",
                  },
                });
                if (osmResp.ok) {
                  const osmData = await osmResp.json();
                  if (Array.isArray(osmData) && osmData[0]) {
                    const lat = Number(osmData[0].lat);
                    const lng = Number(osmData[0].lon);
                    if (Number.isFinite(lat) && Number.isFinite(lng)) {
                      latitude = lat;
                      longitude = lng;
                      console.log("✅ Geocoded address with OpenStreetMap:", {
                        address,
                        latitude,
                        longitude,
                      });
                    }
                  }
                }
              } catch (e) {
                console.error("Error geocoding with OpenStreetMap:", e);
              }
            }

            if (!latitude || !longitude) {
              console.log("⚠️ Could not geocode address:", address);
            }
          } catch (e) {
            console.error("Error during geocoding:", e);
          }
        }

        // Create listing in listings table with status "pending"
        // Note: Only priceperday column exists, not price_per_day
        // Note: owner_id column doesn't exist in listings table, only owner_email
        // Extract short subtitle from location only (not description)
        const fullDescription = ghostListing.description || "";
        // Use address as subtitle, or category if no address - keep it short
        const shortSubtitle = address || "Private storage";

        interface ListingRow {
          id: string;
          title: string;
          subtitle?: string;
          [key: string]: unknown;
        }
        const listingRow: ListingRow = {
          id: listingId,
          title: ghostListing.title || "",
          subtitle: shortSubtitle, // Short subtitle (only location, not description)
          priceperday: pricePerDay, // Only this column exists, not price_per_day
          // price_per_day: removed - column doesn't exist in listings table
          image: mainImagePath, // Store path, not signed URL (frontend will get signed URL via /api/listing-photo)
          photos: photosJson, // Store paths as JSON array
          rating: 4.8, // Default rating
          reviews: 0, // No reviews yet
          badge: null,
          sqm: sqm,
          features: ghostListing.size || null,
          description: fullDescription, // Full description goes here (will be shown in "About this space" section)
          latitude: latitude, // Geocoded coordinates for map display
          longitude: longitude,
          address: address,
          owner_email: ownerEmail,
          // owner_id: removed - column doesn't exist in listings table
          type: "private", // Ghost claims are from private sellers
          category: "private",
          status: "pending", // Set to pending - admin will approve later
          created_at: new Date().toISOString(),
          // deleted_at and was_approved_before: removed - will try without them first
        };

        // Insert listing first
        console.log("📝 Creating listing with data:", {
          id: listingId,
          title: listingRow.title,
          status: listingRow.status,
          owner_email: listingRow.owner_email,
          priceperday: listingRow.priceperday,
          hasImage: !!listingRow.image,
          hasPhotos: !!listingRow.photos,
        });

        // Try to insert listing, handling potential column errors
        interface ListingData {
          id: string;
          [key: string]: unknown;
        }
        interface SupabaseError {
          message?: string;
          code?: string;
          details?: string;
          hint?: string;
        }
        let listingData: ListingData | null = null;
        let listingError: SupabaseError | null = null;

        try {
          const insertResult = await supabaseService
            .from("listings")
            .insert(listingRow)
            .select()
            .single();

          listingData = insertResult.data;
          listingError = insertResult.error;
        } catch (e) {
          const errorObj = e instanceof Error ? e : new Error(String(e));
          listingError = {
            message: errorObj.message,
            code: (e as { code?: string })?.code,
            details: (e as { details?: string })?.details,
            hint: (e as { hint?: string })?.hint,
          };
          console.error("❌ Exception during listing insert:", e);
        }

        if (listingError) {
          console.error("❌ Error creating listing:", listingError);
          console.error("Error details:", {
            message: listingError.message,
            code: listingError.code,
            details: listingError.details,
            hint: listingError.hint,
          });
          console.error(
            "Listing row that failed:",
            JSON.stringify(listingRow, null, 2),
          );

          // Try to insert without price_per_day if that's the issue
          if (
            listingError &&
            listingError.message &&
            /price_per_day/i.test(listingError.message)
          ) {
            console.log("⚠️ Retrying without price_per_day field...");
            const listingRowWithoutPricePerDay = { ...listingRow };
            delete listingRowWithoutPricePerDay.price_per_day;

            try {
              const retryResult = await supabaseService
                .from("listings")
                .insert(listingRowWithoutPricePerDay)
                .select()
                .single();

              if (!retryResult.error) {
                listingData = retryResult.data;
                listingError = null;
                console.log(
                  "✅ Successfully created listing without price_per_day field",
                );
              } else {
                listingError = retryResult.error;
              }
            } catch (retryError: unknown) {
              listingError =
                retryError instanceof Error
                  ? retryError
                  : { message: String(retryError) };
            }
          }

          // Try to insert without owner_id if that's the issue
          if (
            listingError &&
            listingError.message &&
            /owner_id/i.test(listingError.message)
          ) {
            console.log("⚠️ Retrying without owner_id field...");
            const listingRowWithoutOwnerId = { ...listingRow };
            delete listingRowWithoutOwnerId.owner_id;

            try {
              const retryResult = await supabaseService
                .from("listings")
                .insert(listingRowWithoutOwnerId)
                .select()
                .single();

              if (!retryResult.error) {
                listingData = retryResult.data;
                listingError = null;
                console.log(
                  "✅ Successfully created listing without owner_id field",
                );
              } else {
                listingError = retryResult.error;
              }
            } catch (retryError: unknown) {
              listingError =
                retryError instanceof Error
                  ? retryError
                  : { message: String(retryError) };
            }
          }

          // Try to insert without was_approved_before if that's the issue
          if (
            listingError &&
            listingError.message &&
            /was_approved_before/i.test(listingError.message)
          ) {
            console.log("⚠️ Retrying without was_approved_before field...");
            const listingRowWithoutFlag = { ...listingRow };
            delete listingRowWithoutFlag.was_approved_before;

            try {
              const retryResult = await supabaseService
                .from("listings")
                .insert(listingRowWithoutFlag)
                .select()
                .single();

              if (!retryResult.error) {
                listingData = retryResult.data;
                listingError = null;
                console.log(
                  "✅ Successfully created listing without was_approved_before field",
                );
              } else {
                listingError = retryResult.error;
              }
            } catch (retryError: unknown) {
              listingError =
                retryError instanceof Error
                  ? retryError
                  : { message: String(retryError) };
            }
          }

          // If still error, try without deleted_at
          if (
            listingError &&
            listingError.message &&
            /deleted_at/i.test(listingError.message)
          ) {
            console.log("⚠️ Retrying without deleted_at field...");
            const listingRowWithoutDeleted = { ...listingRow };
            delete listingRowWithoutDeleted.deleted_at;
            delete listingRowWithoutDeleted.was_approved_before;

            try {
              const retryResult = await supabaseService
                .from("listings")
                .insert(listingRowWithoutDeleted)
                .select()
                .single();

              if (!retryResult.error) {
                listingData = retryResult.data;
                listingError = null;
                console.log(
                  "✅ Successfully created listing without deleted_at field",
                );
              } else {
                listingError = retryResult.error;
              }
            } catch (retryError: unknown) {
              listingError =
                retryError instanceof Error
                  ? retryError
                  : { message: String(retryError) };
            }
          }

          if (listingError) {
            // Try to delete uploaded images on error
            try {
              if (uploadedPaths.length > 0) {
                await supa.storage.from(bucket).remove(uploadedPaths);
              }
            } catch {
              // Ignore cleanup errors
            }
            return res.status(500).json({
              success: false,
              error: "Failed to create listing",
              message: "Failed to create listing",
              code: "LISTING_ERROR",
              details: listingError.message,
            } as ClaimGhostListingResponse);
          }
        }

        // Verify listing was created correctly by fetching it back
        try {
          const verifyListing = await supabaseService
            .from("listings")
            .select("id, title, status, owner_email, created_at, deleted_at")
            .eq("id", listingId)
            .single();
          if (verifyListing.data) {
            console.log("✅ Verified listing exists in database:", {
              id: verifyListing.data.id,
              status: verifyListing.data.status,
              deleted_at: verifyListing.data.deleted_at,
            });
          } else {
            console.error("❌ Listing not found after creation!");
          }
        } catch (verifyError) {
          console.error("❌ Error verifying listing:", verifyError);
        }

        // NOTE: We no longer create a record in ghost_listing_claims table
        // All data is stored in the listings table with status="pending"
        // Admin panel fetches pending listings directly from the listings table

        // Update ghost listing status to "claimed" ONLY after listing is successfully created
        // This ensures that if listing creation fails, the ghost listing can still be claimed again
        const { error: updateGhostStatusError } = await supabaseService
          .from("ghost_listings")
          .update({ status: "claimed" })
          .eq("id", ghostListing.id);

        if (updateGhostStatusError) {
          console.error(
            "⚠️ Error updating ghost listing status (non-critical):",
            updateGhostStatusError,
          );
          // Don't fail the request - listing was created successfully
        } else {
          console.log("Updated ghost listing status to 'claimed'");
        }

        const response: ClaimGhostListingResponse = {
          success: true,
          message: "Listing submitted for approval",
          claimId: listingData?.id ? Number(listingData.id) : undefined, // Return listing ID as number
        };

        res.json(response);
      },
    );
  } catch (error: unknown) {
    console.error("Error in handleClaimGhostListing:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Internal server error";
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: "Internal server error",
      code: "INTERNAL_ERROR",
      details: errorMessage,
    } as ClaimGhostListingResponse);
  }
};
