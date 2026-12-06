import { createClient } from '@supabase/supabase-js';

// The project URL and publishable key are public by design: every row is protected by
// row-level security, so a signed-in person reads and writes only their own data.
// They can be overridden with VITE_SUPABASE_URL / VITE_SUPABASE_KEY in .env.local.
const URL = import.meta.env.VITE_SUPABASE_URL || 'https://loyqmhrzecftqrysjaai.supabase.co';
const KEY = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_qlYStF3YdSVONGJ8k-yhCw_WpLSf8DS';

export const supabase = createClient(URL, KEY);
