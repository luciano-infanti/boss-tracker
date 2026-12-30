const old = ['/world/:path*', '/stats', '/most-wanted', '/never-killed', '/about', '/feedback', '/admin/:path*'];

/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  // endereços da versão antiga
  redirects: async () => [
    { source: '/dimensian', destination: '/', permanent: true },
    { source: '/dimensian/:slug', destination: '/boss/:slug', permanent: true },
    ...old.map((source) => ({ source, destination: '/', permanent: false })),
  ],
};
