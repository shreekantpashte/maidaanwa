import { readdirSync, statSync } from 'fs';
// For cloudflare/worker.js. The address and the key are public: every page already contains them. Cloudflare does not tell the size of a video.
const videos = Object.fromEntries(readdirSync('public/videos').map((f) => ['/videos/' + f, statSync('public/videos/' + f).size]));
export const GET = () => Response.json({ url: import.meta.env.PUBLIC_SUPABASE_URL ?? '', key: import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '', videos });
