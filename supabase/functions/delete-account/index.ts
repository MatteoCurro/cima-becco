import { withSupabase } from 'npm:@supabase/server@1';

const CONFIRMATION = 'ELIMINA IL MIO ACCOUNT';
const allowedOrigins = new Set([
  'https://www.cimabecco.it',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function headers(req: Request): HeadersInit {
  const origin = req.headers.get('origin');
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': origin && allowedOrigins.has(origin) ? origin : 'https://www.cimabecco.it',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };
}

function answer(req: Request, payload: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(payload), { status, headers: headers(req) });
}

// Auth is verified by withSupabase *server side*. A publishable API key or a
// user-supplied user_id in the request body can never grant deletion rights.
const verifiedHandler = withSupabase({ auth: 'user' }, async (req, ctx) => {
  if (req.method !== 'POST') return answer(req, { error: 'Method not allowed' }, 405);

  let json: { confirmation?: unknown };
  try {
    json = await req.json();
  } catch {
    return answer(req, { error: 'Invalid request' }, 400);
  }
  if (json.confirmation !== CONFIRMATION) {
    return answer(req, { error: 'Confirm deletion' }, 400);
  }

  const userId = ctx.userClaims?.id;
  if (!userId || typeof userId !== 'string') {
    return answer(req, { error: 'Authentication required' }, 401);
  }

  // The RLS-scoped user client confirms the session still exists.
  const { data: verified, error: authError } = await ctx.supabase.auth.getUser();
  if (authError || verified.user?.id !== userId) {
    return answer(req, { error: 'Session expired' }, 401);
  }

  // Supabase Auth refuses hard deletion of a user owning Storage objects.
  // Backward compatible before the optional profile-cover bucket exists.
  // Enumerate buckets server-side; never trust a bucket name supplied by the user.
  const {data:buckets,error:bucketError}=await ctx.supabaseAdmin.storage.listBuckets();
  if(bucketError)return answer(req,{error:'Could not inspect account media'},503);
  const ownedBuckets=['avatars','profile-covers','community-tracks','community-track-photos','community-climbing-photos'].filter(name=>buckets?.some(bucket=>bucket.id===name));
  for(const name of ownedBuckets){
    const storage=ctx.supabaseAdmin.storage.from(name);
    // Cap iteration prevents an abusive account from monopolizing the worker.
    for (let round = 0; round < 20; round += 1) {
    const { data: entries, error: listError } = await storage.list(userId, { limit: 100, offset: 0 });
    if (listError) return answer(req, { error: 'Could not remove account media' }, 503);
    const paths = (entries ?? []).filter((file) => file.name && !file.id?.startsWith('folder_'))
      .map((file) => userId + '/' + file.name);
    if (!paths.length) break;
    const { error: removeError } = await storage.remove(paths);
    if (removeError) return answer(req, { error: 'Could not remove account media' }, 503);
      if (round === 19) return answer(req, { error: 'Too many account media; contact support' }, 409);
    }
  }

  const { error: deletionError } = await ctx.supabaseAdmin.auth.admin.deleteUser(userId);
  if (deletionError) {
    console.error('Cima Becco delete-account: Auth deletion failed');
    return answer(req, { error: 'Account deletion failed; contact support' }, 503);
  }
  return answer(req, { ok: true }, 200);
});

Deno.serve((req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: headers(req) });
  }
  return verifiedHandler(req);
});
