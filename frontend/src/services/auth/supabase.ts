import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const AUTH_MODE: 'local' | 'supabase' =
  import.meta.env.VITE_AUTH_MODE === 'supabase' && supabaseUrl && supabaseAnonKey
    ? 'supabase'
    : 'local'

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null
