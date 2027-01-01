import { fileURLToPath } from "url";
import { createRequire } from "module";
import path from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

// Languages (docs/features/languages): when UI_LANGUAGES offers a language besides English,
// a loader marks English text for translation just before the normal compile. Unset, which
// is the default, nothing of the feature is loaded and the build is as it was.
const i18nMarker =
  process.env.UI_LANGUAGES && require("@firstline/shared/i18n-tools/setting").markerOn(process.env.UI_LANGUAGES)
    ? require.resolve("@firstline/shared/i18n-tools/automark-loader")
    : null;
const i18nTurbopackRule = i18nMarker
  ? { condition: { not: "foreign" }, loaders: [{ loader: i18nMarker, options: {} }] }
  : null;

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // The repository root, where pnpm-lock.yaml and the installed packages are. Set rather than
  // inferred so a local build and the image (apps/web/Dockerfile) trace the same way: the
  // standalone output keeps the monorepo layout (.next/standalone/apps/web/server.js).
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // `next dev` would otherwise write an AGENTS.md into this folder.
  agentRules: false,
  transpilePackages: ["@firstline/shared"],
  // Answers do not name the framework. The browser protection headers are not set here but
  // in proxy.ts (lib/browserProtection/responseHeaders.ts), which knows how a request arrived.
  poweredByHeader: false,
  reactStrictMode: false, // Disabled to prevent excessive reloads when switching tabs
  skipTrailingSlashRedirect: true,
  skipProxyUrlNormalize: true,

  // Memory optimizations for low-end servers
  productionBrowserSourceMaps: false, // Disable source maps to save memory during build

  // TypeScript checking - skip during build to save memory (do this in CI instead)
  typescript: {
    ignoreBuildErrors: true, // Only if you have TypeScript checks in CI/CD
  },

  // Server external packages - exclude Node.js-only packages from bundling
  serverExternalPackages: [
    "jsonwebtoken",
    "bcryptjs",
    // HEIC decoder (lib/fhir/import/heic.ts): a large Emscripten build with its WebAssembly
    // inlined; loaded from node_modules at run time instead of being bundled.
    "libheif-js",
  ],

  // Experimental webpack memory optimizations
  experimental: {
    // Same reason as agentRules above: no upgrade notes written into AGENTS.md.
    agentUpgrade: false,
    webpackMemoryOptimizations: true, // Reduces max memory usage with slight time increase
    serverSourceMaps: false, // Disable server source maps
    // FHIR import uploads (up to 200 MB, lib/fhir/jobs/api.ts) pass through proxy.ts, which
    // otherwise cuts request bodies at 10 MB.
    proxyClientMaxBodySize: "201mb",
  },

  images: {
    unoptimized: true, // Bypass Next.js image optimization
    // Stored files come through this server's own file links (lib/storage/fileLinks.ts).
    remotePatterns: [
      {
        protocol: "http",
        hostname: "localhost",
        pathname: "/**",
      },
    ],
  },
  turbopack: {
    resolveExtensions: [".mdx", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".json"],
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
      ...(i18nMarker ? { "*.tsx": i18nTurbopackRule, "*.ts": i18nTurbopackRule } : {}),
    },
    // @ffmpeg/ffmpeg accepts an optional worker address at run time (`classWorkerURL`, which
    // this app never passes). Next 16.5 stops the build on an address it cannot resolve.
    ignoreIssue: [
      { path: /@ffmpeg\/ffmpeg\/dist\/esm\/classes\.js$/, title: /Module not found/ },
    ],
  },

  async headers() {
    return [
      {
        source: "/:path*.(ttf|woff|woff2|eot|otf)",
        headers: [
          {
            key: "Access-Control-Allow-Origin",
            value: "*",
          },
          {
            key: "Access-Control-Allow-Methods",
            value: "GET, OPTIONS",
          },
          {
            key: "Access-Control-Allow-Headers",
            value: "Content-Type",
          },
        ],
      },
      {
        source: "/:path*.ogg",
        headers: [
          {
            key: "Access-Control-Allow-Origin",
            value: "*",
          },
          {
            key: "Access-Control-Allow-Methods",
            value: "GET, OPTIONS",
          },
          {
            key: "Access-Control-Allow-Headers",
            value: "Content-Type",
          },
        ],
      },
      {
        source: "/api/telegram-thread/get-media",
        headers: [
          {
            key: "Access-Control-Allow-Origin",
            value: "*",
          },
          {
            key: "Access-Control-Allow-Methods",
            value: "GET, OPTIONS",
          },
          {
            key: "Access-Control-Allow-Headers",
            value: "Content-Type",
          },
        ],
      },
    ];
  },
  webpack(config, { isServer }) {
    config.experiments = {
      ...config.experiments,
      topLevelAwait: true,
    };

    config.module.rules.push({
      test: /\.ttf$/,
      use: [
        {
          loader: "file-loader",
          options: {
            publicPath: "/_next/static/chunks",
            outputPath: "static/fonts",
            name: "[name].[hash].[ext]",
            emitFile: false,
          },
        },
      ],
    });

    if (i18nMarker) {
      config.module.rules.push({
        test: /\.tsx?$/,
        exclude: /node_modules/,
        enforce: "pre",
        use: [{ loader: i18nMarker, options: {} }],
      });
    }

    return config;
  },
};

export default nextConfig;
