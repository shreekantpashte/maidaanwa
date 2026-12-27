// For cloudflare/worker.js. Both values are public: every page already contains them.
export const GET = () => Response.json({ url: import.meta.env.PUBLIC_SUPABASE_URL ?? '', key: import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '' });
