import { createClient } from '@supabase/supabase-js';

// Without .env this talks to the practice database on your own computer (npm run mock).
export const sb = createClient(import.meta.env.PUBLIC_SUPABASE_URL || 'http://localhost:54321', import.meta.env.PUBLIC_SUPABASE_ANON_KEY || 'local');

// Practice database only: its "Google" button signs in a test organiser. Never part of the real website.
export const demoSignIn = import.meta.env.DEV && !import.meta.env.PUBLIC_SUPABASE_URL ? () => {
  localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ access_token: 'tok-00000000-0000-0000-0000-000000000001', refresh_token: 'x', token_type: 'bearer', expires_at: 4102444800, user: { id: '00000000-0000-0000-0000-000000000001', email: 'demo@example.com', created_at: '2026-12-25T00:00:00Z', user_metadata: { full_name: 'Demo Organiser' } } }));
  location.reload();
} : null;

const FRIENDLY: [string, string][] = [
  ['teams_name', 'Two teams cannot have the same name'],
  ['players_name', 'A player with this name is already in the list. Add a surname or flat number'],
  ['sides_name', 'Two teams cannot have the same name'],
  ['tournament_dates', 'The last day cannot be before the first day'],
  ['helpers_user', 'You already help with this tournament'],
  ['news_body', 'An announcement has 2 to 500 letters'],
  ['ball_', 'This ball is not possible. Check the runs and the wicket'],
  ['balls_', 'This player is in a scorecard, so the name must stay'],
  ['two_sides', 'Choose two different teams'],
  ['purse_check', 'Each team can have ₹10 Lakh to ₹1 Cr (100 lakh)'],
  ['squad_check', 'Each team can have 6 to 15 players'],
  ['base_prices', 'Money kept for each empty place cannot be more than the lowest base price'],
  ['max_bid_range', 'The most for one player must be between the highest base price and the money per team'],
  ['Could not find the function', 'This part is not open yet. Please try again later'],
  ['upi_check', 'This UPI ID is not right. Example: name@bank'],
  ['utr_check', 'The UPI reference number has 12 digits'],
  ['orders_utr', 'This reference number was already sent'],
  ['pay_settings_payee', 'Enter the name that your UPI app shows'],
  ['_phone', 'The mobile number has 10 digits'],
  ['partner_map', 'Paste the link from the Share button in Google Maps'],
  ['partner_address', 'The address has 5 to 200 letters'],
  ['check constraint', 'One of the values is not allowed. Check the numbers and names'],
  ['not-null', 'Fill in every box'],
  ['Failed to fetch', 'No connection. Check your internet'],
];

export async function call<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await sb.rpc(fn, args);
  if (error) throw Object.assign(new Error(FRIENDLY.find(([k]) => error.message.includes(k))?.[1] ?? error.message), { status });
  return data as T;
}
