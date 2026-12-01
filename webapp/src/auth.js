import { createClient } from "@supabase/supabase-js";

let client;

export function publicConfig() {
  return window.__ONEURA__ || {};
}

export function isConfigured() {
  const config = publicConfig();
  return Boolean(config.supabaseUrl && config.supabaseAnonKey);
}

export function previewEnabled() {
  return publicConfig().preview === true;
}

export function getSupabase() {
  const config = publicConfig();
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    throw new Error("Sign-in is not configured on this server.");
  }
  if (!client) {
    client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    });
  }
  return client;
}
