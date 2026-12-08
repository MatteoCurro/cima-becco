// One-shot migration completed and verified. Keep the receiver closed.
Deno.serve(()=>new Response('Transfer closed',{status:410}));
