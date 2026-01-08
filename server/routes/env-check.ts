import type { RequestHandler } from "express";

export const handleEnvCheck: RequestHandler = async (_req, res) => {
  try {
    const SUPA_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE;
    const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
    const ADMIN_TOKEN = process.env.SUPABASE_ADMIN_TOKEN;

    res.json({
      ok: true,
      env: {
        SUPABASE_URL_present: !!SUPA_URL,
        SUPABASE_SERVICE_ROLE_present: !!SERVICE_ROLE,
        SUPABASE_SERVICE_KEY_present: !!SERVICE_KEY,
        SUPABASE_ADMIN_TOKEN_present: !!ADMIN_TOKEN,
        // small hints without leaking secrets
        SUPABASE_URL: SUPA_URL || null,
        SERVICE_key_hint:
          SERVICE_ROLE?.slice(0, 8) || SERVICE_KEY?.slice(0, 8) || null,
      },
    });
  } catch (e: unknown) {
    res
      .status(500)
      .json({ ok: false, error: e instanceof Error ? e.message : "env-check failed" });
  }
};
