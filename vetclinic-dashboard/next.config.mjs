/** @type {import('next').NextConfig} */
const nextConfig = {
  // Sortie "standalone" uniquement pour l'image Docker (voir Dockerfile).
  // Vercel et le build local gardent le comportement Next.js standard.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" } : {}),
};
export default nextConfig;
