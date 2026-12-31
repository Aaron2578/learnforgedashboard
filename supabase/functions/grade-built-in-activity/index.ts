// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Canonical answer keys stay server-side so students cannot inspect correct indices in client JS
const BUILT_IN_ANSWERS: Record<string, number[]> = {
  "transaction-codes": [0, 1, 2, 1, 0, 2, 1, 1],
  "process-flow": [0, 1, 0, 1, 1, 2, 2, 2],
  "data-detective": [1, 1, 1, 2, 1, 2, 0, 1],
  "abap-logic": [0, 1, 1, 2, 1, 1, 2, 2],
  "module-match": [0, 1, 2, 0, 1, 2, 2, 1],
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return jsonResponse({ error: "Authentication required to grade activity." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) {
    return jsonResponse({ error: "Supabase credentials missing." }, 500);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: authError } = await userClient.auth.getUser();
  if (authError || !userData.user) {
    return jsonResponse({ error: "Invalid or expired session." }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON payload." }, 400);
  }

  const activityId = String(payload?.activityId || "").trim();
  const keyList = BUILT_IN_ANSWERS[activityId];
  if (!keyList) {
    return jsonResponse({ error: `Unknown built-in activity: ${activityId}` }, 404);
  }

  if (Array.isArray(payload?.answers)) {
    const submitted = payload.answers;
    const results = keyList.map((correctIndex, idx) => {
      const selected = Number(submitted[idx]);
      const validSelection = Number.isInteger(selected) && selected >= 0;
      const correct = validSelection && selected === correctIndex;
      return { questionIndex: idx, correct, correctIndex };
    });
    const score = results.filter((r) => r.correct).length;
    const total = keyList.length;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
    return jsonResponse({ activityId, score, total, percentage, results });
  }

  const questionIndex = Number(payload?.questionIndex);
  const selectedIndex = Number(payload?.selectedIndex);
  if (
    !Number.isInteger(questionIndex) ||
    questionIndex < 0 ||
    questionIndex >= keyList.length ||
    !Number.isInteger(selectedIndex) ||
    selectedIndex < 0
  ) {
    return jsonResponse({ error: "Invalid questionIndex or selectedIndex." }, 400);
  }

  const correctIndex = keyList[questionIndex];
  return jsonResponse({
    activityId,
    questionIndex,
    correct: selectedIndex === correctIndex,
    correctIndex,
  });
});
