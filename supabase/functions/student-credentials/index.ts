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

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getAesKey(): Promise<CryptoKey> {
  const rawSecret = Deno.env.get("PASSWORD_ENCRYPTION_KEY");
  if (!rawSecret || !rawSecret.trim()) {
    throw new Error("Server encryption secret PASSWORD_ENCRYPTION_KEY is not configured.");
  }
  const secretBytes = new TextEncoder().encode(rawSecret.trim());
  const keyDigest = await crypto.subtle.digest("SHA-256", secretBytes);
  return crypto.subtle.importKey("raw", keyDigest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptPasswordAesGcm(plaintext: string): Promise<string> {
  const key = await getAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return `v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

async function decryptPasswordAesGcm(payload: string): Promise<string> {
  if (!payload || !payload.startsWith("v1:")) {
    throw new Error("Unsupported ciphertext format.");
  }
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted credential.");
  }
  const iv = base64ToBytes(parts[1]);
  const cipherBytes = base64ToBytes(parts[2]);
  const key = await getAesKey();
  const plainBuffer = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipherBytes);
  return new TextDecoder().decode(plainBuffer);
}

function getVaultConfig(targetRole: unknown) {
  if (targetRole === "trainer") {
    return {
      role: "trainer",
      table: "trainer_credentials",
      idCol: "trainer_id",
      codeCol: "trainer_code",
    };
  }
  return {
    role: "student",
    table: "student_credentials",
    idCol: "student_id",
    codeCol: "student_code",
  };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: "Supabase environment credentials are missing." }, 500);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const action = typeof payload.action === "string" ? payload.action : "";
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const authorization = request.headers.get("Authorization");
  let callerUser: { id: string; email?: string } | null = null;
  let callerProfile: { id: string; email: string; role: string } | null = null;

  if (authorization?.startsWith("Bearer ")) {
    const token = authorization.slice(7).trim();
    if (token && token !== anonKey) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: userData } = await userClient.auth.getUser();
      if (userData?.user) {
        callerUser = { id: userData.user.id, email: userData.user.email || "" };
        const { data: prof } = await adminClient
          .from("profiles")
          .select("id, email, role")
          .eq("id", userData.user.id)
          .single();
        if (prof) callerProfile = prof;
      }
    }
  }

  // Action 1: Store encrypted password for logged-in or verified student/trainer
  if (action === "store_student_password" || action === "store_user_password") {
    const password = typeof payload.password === "string" ? payload.password : "";
    const emailInput = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!password || password.length < 1) {
      return jsonResponse({ error: "Password is required." }, 400);
    }

    let targetUserId = "";
    let targetEmail = "";
    let resolvedRole = "";

    if (callerProfile?.role === "student" || callerProfile?.role === "trainer") {
      targetUserId = callerProfile.id;
      targetEmail = callerProfile.email || emailInput;
      resolvedRole = callerProfile.role;
    } else if (emailInput) {
      const { data: verified, error: verifyErr } = await adminClient.rpc("verify_user_password_hash", {
        p_email: emailInput,
        p_password: password,
      });
      if (verifyErr) {
        return jsonResponse({ error: `Verification error: ${verifyErr.message}` }, 500);
      }
      const match = Array.isArray(verified) ? verified[0] : verified;
      if (!match?.user_id) {
        return jsonResponse({ error: "Invalid user credentials." }, 401);
      }
      targetUserId = match.user_id;
      targetEmail = match.email || emailInput;
      resolvedRole = match.role || "student";
    } else {
      return jsonResponse({ error: "User authentication is required." }, 401);
    }

    const vault = getVaultConfig(resolvedRole);
    try {
      const encryptedPassword = await encryptPasswordAesGcm(password);
      const { error: upsertErr } = await adminClient
        .from(vault.table)
        .upsert(
          {
            [vault.idCol]: targetUserId,
            email: targetEmail,
            encrypted_password: encryptedPassword,
            updated_by: targetUserId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: vault.idCol }
        );
      if (upsertErr) {
        return jsonResponse({ error: `Could not save credential: ${upsertErr.message}` }, 500);
      }
      return jsonResponse({ success: true, stored: true, role: vault.role });
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  }

  // Remaining actions strictly require Admin ('superuser' or 'admin') JWT
  if (!callerUser || !callerProfile) {
    return jsonResponse({ error: "Sign in as an administrator." }, 401);
  }
  if (callerProfile.role !== "superuser" && callerProfile.role !== "admin") {
    return jsonResponse({ error: "Administrator access is required." }, 403);
  }

  const vault = getVaultConfig(payload.targetRole);

  // Action 2: List credential metadata
  if (action === "list_metadata") {
    const { data: credRows, error: credErr } = await adminClient
      .from(vault.table)
      .select(`${vault.idCol}, ${vault.codeCol}, email, encrypted_password, updated_at`);

    if (credErr) {
      return jsonResponse({ error: `Failed to fetch credential metadata: ${credErr.message}` }, 500);
    }

    const metadata: Record<string, { code: string | null; hasPassword: boolean; updatedAt: string | null }> = {};
    for (const row of credRows || []) {
      const uid = row[vault.idCol];
      if (!uid) continue;
      metadata[uid] = {
        code: row[vault.codeCol] || null,
        hasPassword: Boolean(row.encrypted_password && row.encrypted_password.startsWith("v1:")),
        updatedAt: row.updated_at || null,
      };
    }

    return jsonResponse({ success: true, role: vault.role, metadata });
  }

  // Action 3: Reveal single user's password
  if (action === "reveal_password") {
    const targetId =
      typeof payload.userId === "string"
        ? payload.userId.trim()
        : typeof payload.studentId === "string"
        ? payload.studentId.trim()
        : "";
    if (!targetId) return jsonResponse({ error: "userId is required." }, 400);

    const { data: cred, error: credErr } = await adminClient
      .from(vault.table)
      .select(`${vault.idCol}, encrypted_password`)
      .eq(vault.idCol, targetId)
      .maybeSingle();

    if (credErr) return jsonResponse({ error: credErr.message }, 500);
    if (!cred || !cred.encrypted_password) {
      return jsonResponse({ error: `No stored password for this ${vault.role} yet.` }, 404);
    }

    try {
      const plain = await decryptPasswordAesGcm(cred.encrypted_password);
      return jsonResponse({ success: true, userId: targetId, studentId: targetId, password: plain });
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : "Failed to decrypt password." }, 500);
    }
  }

  // Action 4: Bulk decrypt for Show All / Export
  if (action === "reveal_bulk") {
    const rawIds = Array.isArray(payload.userIds)
      ? payload.userIds
      : Array.isArray(payload.studentIds)
      ? payload.studentIds
      : [];
    const requestedIds = rawIds.filter((id) => typeof id === "string" && id.trim());

    let q = adminClient
      .from(vault.table)
      .select(`${vault.idCol}, encrypted_password`);
    if (requestedIds.length > 0) {
      q = q.in(vault.idCol, requestedIds);
    }

    const { data: rows, error: rowsErr } = await q;
    if (rowsErr) return jsonResponse({ error: rowsErr.message }, 500);

    const passwords: Record<string, string> = {};
    for (const row of rows || []) {
      const uid = row[vault.idCol];
      if (!uid) continue;
      try {
        if (row.encrypted_password?.startsWith("v1:")) {
          passwords[uid] = await decryptPasswordAesGcm(row.encrypted_password);
        }
      } catch {
        // Skip invalid rows
      }
    }

    return jsonResponse({ success: true, passwords });
  }

  // Action 5: Admin Set / Reset User Password
  if (action === "set_student_password" || action === "set_user_password") {
    const targetId =
      typeof payload.userId === "string"
        ? payload.userId.trim()
        : typeof payload.studentId === "string"
        ? payload.studentId.trim()
        : "";
    const password = typeof payload.password === "string" ? payload.password : "";
    const code =
      typeof payload.code === "string"
        ? payload.code.trim()
        : typeof payload.studentCode === "string"
        ? payload.studentCode.trim()
        : "";

    if (!targetId) return jsonResponse({ error: "userId is required." }, 400);
    if (!password || password.length < 6) {
      return jsonResponse({ error: "Password must be at least 6 characters long." }, 400);
    }

    const { data: targetProfile, error: profErr } = await adminClient
      .from("profiles")
      .select("id, email, role")
      .eq("id", targetId)
      .single();
    if (profErr || !targetProfile) return jsonResponse({ error: "Account not found." }, 404);
    if (targetProfile.role !== vault.role) {
      return jsonResponse({ error: `Account is not a ${vault.role}.` }, 403);
    }

    const { error: authErr } = await adminClient.auth.admin.updateUserById(targetId, {
      password,
      email_confirm: true,
    });
    if (authErr) {
      return jsonResponse({ error: `Could not update Supabase Auth password: ${authErr.message}` }, 400);
    }

    try {
      const encryptedPassword = await encryptPasswordAesGcm(password);
      const { error: upsertErr } = await adminClient
        .from(vault.table)
        .upsert(
          {
            [vault.idCol]: targetId,
            email: targetProfile.email || "",
            [vault.codeCol]: code || null,
            encrypted_password: encryptedPassword,
            updated_by: callerProfile.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: vault.idCol }
        );
      if (upsertErr) return jsonResponse({ error: upsertErr.message }, 500);
      return jsonResponse({ success: true, userId: targetId, studentId: targetId, hasPassword: true });
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  }

  // Action 6: Admin Bulk Set Passwords
  if (action === "bulk_set_passwords") {
    const entries = Array.isArray(payload.entries) ? payload.entries : [];
    if (!entries.length || entries.length > 100) {
      return jsonResponse({ error: "Provide between 1 and 100 credential entries." }, 400);
    }

    const updatedIds: string[] = [];
    const failed: Array<{ userId: string; error: string }> = [];

    for (const entry of entries) {
      const targetId =
        typeof entry?.userId === "string"
          ? entry.userId.trim()
          : typeof entry?.studentId === "string"
          ? entry.studentId.trim()
          : "";
      const password = typeof entry?.password === "string" ? entry.password : "";
      const code =
        typeof entry?.code === "string"
          ? entry.code.trim()
          : typeof entry?.studentCode === "string"
          ? entry.studentCode.trim()
          : "";
      if (!targetId || password.length < 6) {
        failed.push({ userId: targetId, error: "Invalid userId or password length < 6." });
        continue;
      }

      const { data: targetProfile } = await adminClient
        .from("profiles")
        .select("id, email, role")
        .eq("id", targetId)
        .maybeSingle();
      if (!targetProfile || targetProfile.role !== vault.role) {
        failed.push({ userId: targetId, error: `Not a ${vault.role} account.` });
        continue;
      }

      const { error: authErr } = await adminClient.auth.admin.updateUserById(targetId, {
        password,
        email_confirm: true,
      });
      if (authErr) {
        failed.push({ userId: targetId, error: authErr.message });
        continue;
      }

      try {
        const encryptedPassword = await encryptPasswordAesGcm(password);
        const { error: upsertErr } = await adminClient
          .from(vault.table)
          .upsert(
            {
              [vault.idCol]: targetId,
              email: targetProfile.email || "",
              [vault.codeCol]: code || null,
              encrypted_password: encryptedPassword,
              updated_by: callerProfile.id,
              updated_at: new Date().toISOString(),
            },
            { onConflict: vault.idCol }
          );
        if (upsertErr) {
          failed.push({ userId: targetId, error: upsertErr.message });
        } else {
          updatedIds.push(targetId);
        }
      } catch (err) {
        failed.push({ userId: targetId, error: err instanceof Error ? err.message : String(err) });
      }
    }

    return jsonResponse({ success: failed.length === 0, updatedIds, failed });
  }

  // Action 7: Remove stored credential entry
  if (action === "clear_password") {
    const targetId =
      typeof payload.userId === "string"
        ? payload.userId.trim()
        : typeof payload.studentId === "string"
        ? payload.studentId.trim()
        : "";
    if (!targetId) return jsonResponse({ error: "userId is required." }, 400);

    const { error: delErr } = await adminClient
      .from(vault.table)
      .delete()
      .eq(vault.idCol, targetId);
    if (delErr) return jsonResponse({ error: delErr.message }, 500);
    return jsonResponse({ success: true, userId: targetId, cleared: true });
  }

  return jsonResponse({ error: "Unsupported credentials action." }, 400);
});
