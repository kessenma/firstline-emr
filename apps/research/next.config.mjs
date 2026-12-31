import createMDX from '@next/mdx';

/** @type {import('next').NextConfig} */
const config = {
  // Fully static: `next build` writes plain HTML/CSS to `out/`, served by nginx (same as apps/site).
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  // Articles are MDX files in content/ (see README.md).
  pageExtensions: ['ts', 'tsx', 'mdx'],
  // `next dev` would otherwise write an AGENTS.md into this folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

// Plugins are named as strings so Turbopack can pass them to the MDX loader.
// remark-gfm gives MDX the Markdown tables the articles use.
const withMDX = createMDX({
  options: {
    remarkPlugins: [['remark-gfm', {}]],
  },
});

export default withMDX(config);
