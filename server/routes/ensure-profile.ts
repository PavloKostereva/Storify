import type { RequestHandler } from "express";
import { getSupabase, getSupabaseService } from "../lib/supabase";

export const handleEnsureProfile: RequestHandler = async (req, res) => {
  try {
    // Use regular Supabase client to verify user token
    const supa = getSupabase();
    if (!supa) {
      return res.status(500).json({
        ok: false,
        error: "Supabase not configured",
      });
    }

    // Get user from auth token
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({
        ok: false,
        error: "No auth token provided",
      });
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
      return res.status(401).json({
        ok: false,
        error: "No auth token provided",
      });
    }

    const {
      data: { user },
      error: authError,
    } = await supa.auth.getUser(token);

    if (authError) {
      return res.status(401).json({
        ok: false,
        error: "Invalid auth token",
        details: authError.message,
      });
    }

    if (!user) {
      return res.status(401).json({
        ok: false,
        error: "Invalid auth token - no user",
      });
    }

    // Use service client for database operations (bypasses RLS)
    const supaService = getSupabaseService();
    if (!supaService) {
      return res.status(500).json({
        ok: false,
        error: "Service not configured",
      });
    }

    // Check if profile exists
    const { data: existingProfile } = await supaService
      .from("profiles")
      .select("id, referred_by")
      .eq("id", user.id)
      .maybeSingle();

    // Get referral code from user metadata
    // This is automatically set during registration when user comes from ?ref=CODE link
    let referredBy: string | null = null;
    if (user.user_metadata?.referred_by) {
      referredBy = String(user.user_metadata.referred_by).toUpperCase().trim();
      if (referredBy === "" || referredBy === "NULL") {
        referredBy = null;
      }
    }

    // If profile exists and referred_by is not set, try to update it
    if (existingProfile) {
      // If user has referred_by in metadata but not in profile, update it
      if (referredBy && !existingProfile.referred_by) {
        // Validate that referred_by code exists in profiles if provided
        const { data: referrerProfile } = await supaService
          .from("profiles")
          .select("affiliate_code")
          .eq("affiliate_code", referredBy)
          .maybeSingle();

        if (referrerProfile) {
          // Update existing profile with referred_by
          const { error: updateError, data: updatedProfile } = await supaService
            .from("profiles")
            .update({ referred_by: referredBy })
            .eq("id", user.id)
            .select()
            .single();

          if (updateError) {
            console.error("❌ Error updating referred_by:", updateError);
          } else {
            console.log(
              `✅ Updated referred_by for existing user: ${referredBy}`,
              updatedProfile,
            );
          }
        } else {
          console.warn(
            `⚠️ Referral code ${referredBy} not found in profiles, but saving anyway for tracking`,
          );
          // Still update the profile even if code doesn't exist (for tracking)
          const { error: updateError, data: updatedProfile } = await supaService
            .from("profiles")
            .update({ referred_by: referredBy })
            .eq("id", user.id)
            .select()
            .single();

          if (updateError) {
            console.error(
              "❌ Error updating referred_by (invalid code):",
              updateError,
            );
          } else {
            console.log(
              `✅ Updated referred_by (invalid code) for tracking: ${referredBy}`,
              updatedProfile,
            );
          }
        }

        // Return updated profile
        const { data: finalProfile } = await supaService
          .from("profiles")
          .select("*")
          .eq("id", user.id)
          .single();

        return res.json({
          ok: true,
          message: "Profile updated with referred_by",
          profile: finalProfile,
        });
      }

      return res.json({
        ok: true,
        message: "Profile already exists",
        profile: existingProfile,
      });
    }

    // Create profile
    const fullName =
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      user.user_metadata?.display_name ||
      "";

    // Validate that referred_by code exists in profiles if provided
    if (referredBy) {
      const { data: referrerProfile } = await supaService
        .from("profiles")
        .select("affiliate_code")
        .eq("affiliate_code", referredBy)
        .maybeSingle();

      if (!referrerProfile) {
        console.warn(
          `⚠️ Referral code ${referredBy} not found in profiles, but saving anyway for tracking`,
        );
        // Don't set to null - save it anyway for tracking purposes
        // referredBy stays as is
      } else {
        console.log(`✅ Valid referral code found: ${referredBy}`);
      }
    }

    // Generate unique affiliate code for the user
    const userIdPrefix = user.id.substring(0, 8).toUpperCase();
    const randomSuffix = Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase();
    const affiliateCode = `${userIdPrefix}${randomSuffix}`;

    console.log("🔍 Creating profile for user:", {
      id: user.id,
      email: user.email,
      fullName: fullName.trim(),
      referredBy,
      affiliateCode,
      metadata: user.user_metadata,
      hasReferredByInMetadata: !!user.user_metadata?.referred_by,
    });

    interface ProfileData {
      id: string;
      email?: string;
      [key: string]: unknown;
    }
    const profileData: ProfileData = {
      id: user.id,
      email: user.email,
      full_name: fullName.trim() || null,
      role: "customer",
      affiliate_code: affiliateCode,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Only add referred_by if it exists
    if (referredBy) {
      profileData.referred_by = referredBy;
    }

    console.log("🔍 Profile data to insert:", {
      id: profileData.id,
      email: profileData.email,
      referred_by: profileData.referred_by,
      affiliate_code: profileData.affiliate_code,
    });

    const { data: newProfile, error: insertError } = await supaService
      .from("profiles")
      .insert(profileData)
      .select()
      .single();

    if (insertError) {
      console.error("Error creating profile:", insertError);
      console.error("Profile data that failed:", profileData);
      return res.status(500).json({
        ok: false,
        error: "Failed to create profile",
        details: insertError.message,
      });
    }

    console.log("✅ Profile created for user:", user.email, {
      referred_by: newProfile?.referred_by,
      affiliate_code: newProfile?.affiliate_code,
    });

    res.json({
      ok: true,
      message: "Profile created successfully",
      profile: newProfile,
    });
  } catch (error: unknown) {
    console.error("Error in ensure-profile:", error);
    res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : "Internal server error",
    });
  }
};
