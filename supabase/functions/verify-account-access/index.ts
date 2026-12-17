import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function requiredEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing Edge Function environment variable: ${name}`);
  return value;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return Response.json(
      { error: "Method not allowed." },
      { status: 405, headers: corsHeaders },
    );
  }

  try {
    const token = request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) {
      return Response.json(
        { error: "Sign in to verify your account." },
        { status: 401, headers: corsHeaders },
      );
    }

    const supabase = createClient(
      requiredEnv("SUPABASE_URL"),
      requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) {
      return Response.json(
        { error: "Your session is invalid. Please sign in again." },
        { status: 401, headers: corsHeaders },
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, staff_approval_status")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (profileError) {
      throw new Error("Could not verify the account profile.");
    }
    if (!profile || !["patient", "staff", "admin"].includes(profile.role)) {
      return Response.json(
        { error: "This account does not have a supported application role." },
        { status: 403, headers: corsHeaders },
      );
    }

    return Response.json(
      {
        role: profile.role,
        staff_approval_status: profile.staff_approval_status,
        login_allowed:
          profile.role !== "staff" || profile.staff_approval_status === "approved",
      },
      { headers: corsHeaders },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected verification error.";
    console.error("Account access verification failed:", message);
    return Response.json(
      { error: "Account access could not be verified. Please try again." },
      { status: 500, headers: corsHeaders },
    );
  }
});
