import type { RequestHandler } from "express";
import { getSupabaseService } from "../lib/supabase";

export const handleValidateReferralCode: RequestHandler = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({
        ok: false,
        error: "Missing or invalid authorization header",
      });
    }

    const token = authHeader.substring(7);

    // Use service role to verify user token (needed to get user info)
    const supabaseService = getSupabaseService();
    if (!supabaseService) {
      return res.status(500).json({
        ok: false,
        error: "Service not configured",
      });
    }

    // Verify user token
    const {
      data: { user },
      error: authError,
    } = await supabaseService.auth.getUser(token);

    if (authError || !user) {
      return res.status(401).json({
        ok: false,
        error: "Invalid token",
      });
    }

    const { code } = req.body;
    if (!code || typeof code !== "string") {
      return res.status(400).json({
        ok: false,
        error: "Code is required",
      });
    }

    const codeUpper = code.trim().toUpperCase();
    if (!codeUpper) {
      return res.status(400).json({
        ok: false,
        error: "Code cannot be empty",
      });
    }

    console.log(
      "Validating referral code:",
      codeUpper,
      "type:",
      typeof codeUpper,
      "length:",
      codeUpper.length,
    );

    // Debug: Check what codes exist in the database
    const { data: debugProfiles, error: debugError } = await supabaseService
      .from("profiles")
      .select("id, affiliate_code, referred_by")
      .not("affiliate_code", "is", null)
      .limit(20);

    if (!debugError && debugProfiles) {
      console.log(
        `Debug: Found ${debugProfiles.length} profiles with affiliate codes`,
      );
      const matchingByAffiliate = debugProfiles.filter(
        (p) =>
          String(p.affiliate_code || "")
            .trim()
            .toUpperCase() === codeUpper,
      );
      const matchingByReferred = debugProfiles.filter(
        (p) =>
          String(p.referred_by || "")
            .trim()
            .toUpperCase() === codeUpper,
      );
      console.log(
        `Debug: Profiles with affiliate_code="${codeUpper}":`,
        matchingByAffiliate.length,
      );
      console.log(
        `Debug: Profiles with referred_by="${codeUpper}":`,
        matchingByReferred.length,
      );

      if (matchingByAffiliate.length === 0 && matchingByReferred.length > 0) {
        console.log(
          "⚠️ WARNING: Code found in referred_by but not in affiliate_code!",
        );
        console.log(
          "This means the code was used by someone, but it's not a valid influencer code.",
        );
      }
    }

    // Check if the code exists as affiliate_code in profiles (service role bypasses RLS)
    // affiliate_code is the code that influencers share with others
    // First try exact match
    const result = await supabaseService
      .from("profiles")
      .select("id, affiliate_code")
      .eq("affiliate_code", codeUpper)
      .maybeSingle();
    let profile = result.data;
    const profileError = result.error;

    // If not found, try case-insensitive search using ILIKE (PostgreSQL case-insensitive)
    if (!profile && !profileError) {
      console.log(
        "Exact match not found, trying case-insensitive search with ILIKE...",
      );
      const { data: profileCaseInsensitive, error: caseError } =
        await supabaseService
          .from("profiles")
          .select("id, affiliate_code")
          .ilike("affiliate_code", codeUpper)
          .maybeSingle();

      if (!caseError && profileCaseInsensitive) {
        profile = profileCaseInsensitive;
        console.log(
          "Found profile with case-insensitive match (ILIKE):",
          profile.id,
        );
      }
    }

    // If still not found, get all profiles and search manually
    if (!profile && !profileError) {
      console.log(
        "Still not found, trying manual search through all profiles...",
      );
      const { data: allProfiles, error: allError } = await supabaseService
        .from("profiles")
        .select("id, affiliate_code")
        .not("affiliate_code", "is", null);

      if (!allError && allProfiles) {
        console.log(
          `Debug: Checking ${allProfiles.length} profiles with affiliate codes`,
        );
        // Try to find exact match
        profile =
          allProfiles.find((p) => {
            const code = String(p.affiliate_code || "")
              .trim()
              .toUpperCase();
            const matches = code === codeUpper;
            if (matches) {
              console.log(
                "Found match! Profile ID:",
                p.id,
                "Code:",
                p.affiliate_code,
              );
            }
            return matches;
          }) || null;

        if (!profile) {
          // Debug: show codes that are close matches
          const closeMatches = allProfiles
            .filter((p) => {
              const code = String(p.affiliate_code || "")
                .trim()
                .toUpperCase();
              return code.length === codeUpper.length;
            })
            .slice(0, 10)
            .map((p) => ({
              id: p.id?.substring(0, 8),
              code: p.affiliate_code,
              codeNormalized: String(p.affiliate_code || "")
                .trim()
                .toUpperCase(),
              length: String(p.affiliate_code || "").length,
              searchLength: codeUpper.length,
            }));
          console.log("Debug: Sample codes with same length:", closeMatches);
          console.log(
            "Debug: Looking for:",
            codeUpper,
            "length:",
            codeUpper.length,
          );
        }
      }
    }

    if (profileError) {
      console.error("Error checking referral code:", profileError);
      return res.status(500).json({
        ok: false,
        error: "Failed to validate code",
      });
    }

    console.log(
      "Profile found for code:",
      codeUpper,
      profile ? `exists (id: ${profile.id?.substring(0, 8)}...)` : "not found",
    );

    if (!profile) {
      console.log("Referral code not found:", codeUpper);
      // Return more helpful error message
      return res.json({
        ok: false,
        valid: false,
        error: `Invalid referral code. Code "${codeUpper}" not found in database.`,
      });
    }

    // Check if user is trying to use their own code
    if (profile.id === user.id) {
      console.log("User trying to use own code:", user.id);
      return res.json({
        ok: false,
        valid: false,
        error: "You cannot use your own referral code",
      });
    }

    console.log("Referral code is valid:", codeUpper, "for user:", user.id);
    return res.json({
      ok: true,
      valid: true,
    });
  } catch (error: unknown) {
    console.error("Error validating referral code:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Internal server error";
    return res.status(500).json({
      ok: false,
      error: errorMessage,
    });
  }
};
