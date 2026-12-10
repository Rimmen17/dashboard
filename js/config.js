// Connection to Krarim's Supabase project, which holds every app shown here.
// The publishable key is public by design; access is enforced by public.app_activity(),
// which refuses every account except Christian's (supabase/activity.sql).
// While supabaseUrl is empty the page runs in demo mode on built-in sample data.
export const config = {
  supabaseUrl: 'https://rdabjsryzearizqbafpu.supabase.co',
  supabaseAnonKey: 'sb_publishable_WUhWksp7U4qkCj6kh3yZUg_B6AED-Ee',
  storageKey: 'dashboard-auth',
  // Christian signs in with his Rimbak login (name + password); Supabase needs an email.
  loginDomain: 'familiekalender.example',
  refreshSeconds: 60,
  // Zwei Drinks Quiz lives in its own project. Its zwei_activity(p_key) answers only with the key
  // that Krarim's zwei_key() hands to Christian's accounts (supabase/zwei-key.sql, zwei-activity.sql).
  zwei: { url: 'https://jvflejeapjixlmvlefgt.supabase.co', anonKey: 'sb_publishable_-Y40aAHMiZd3xOrKGAwdjQ_KGKu98xN' },
};

// Display info per app key returned by app_activity(), plus apps with no database.
export const APPS = {
  rimbak:    { name: 'Rimbak',      url: 'https://rimmen17.github.io/rimbak/' },
  krarim:    { name: 'Krarim',      url: 'https://rimmen17.github.io/krarim/' },
  kririm:    { name: 'Kririm',      url: 'https://rimmen17.github.io/kririm/' },
  rimmens:   { name: 'The Rimmens', url: 'https://rimmen17.github.io/rimmens/' },
  amr:       { name: 'AMR Jobs',    url: 'https://rimmen17.github.io/amr/' },
  automater: { name: 'Automater',   url: 'https://rimmen17.github.io/automater/' },
  ntraening: { name: 'N-træning',   url: 'https://rimmen17.github.io/n-traening/' },
  zwei:      { name: 'Zwei Drinks Quiz', url: 'https://rimmen17.github.io/zwei-drinks-quiz/' },
};

export const UNCONNECTED = [
  { name: 'Træning',          url: 'https://rimmen17.github.io/traening/',         why: 'Ingen database, ingen aktivitet at måle' },
  { name: 'Café Nør',         url: 'https://rimmen17.github.io/cafe-noer/',        why: 'Ingen database, ingen aktivitet at måle' },
];
