import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
  },
  // Provide placeholder values so supabase-js can initialize during tests
  // without throwing "supabaseUrl is required"
  define: {
    'import.meta.env.VITE_SUPABASE_URL':      JSON.stringify('https://placeholder.supabase.co'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('placeholder-anon-key-for-tests'),
  },
});
