/** @type {import('next').NextConfig} */
const nextConfig = {
  // Sitio 100% estático: listo para GitHub Pages, Capacitor o cualquier CDN.
  output: 'export',
  // GitHub Pages no optimiza imágenes: servimos los PNG tal cual.
  images: { unoptimized: true },
  reactStrictMode: true,
  trailingSlash: true,
};

export default nextConfig;
