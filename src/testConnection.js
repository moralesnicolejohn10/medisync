import { supabase } from './lib/supabase'

export async function testSupabaseConnection() {
  const { error } = await supabase
    .from('doctors')
    .select('id')
    .limit(1)

  if (error) {
    console.error('Supabase connection error:', error.message)
    return
  }

  console.log('Supabase connection successful!')
}