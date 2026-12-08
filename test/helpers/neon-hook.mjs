// Pengganti @neondatabase/serverless khusus uji: tidak ada koneksi ke database. Uji mengganti sql.query dengan basis data tiruan.
export async function resolve(spec, ctx, next) {
  if (spec === '@neondatabase/serverless') return { url: new URL('./neon-stub.mjs', import.meta.url).href, shortCircuit: true };
  return next(spec, ctx);
}
