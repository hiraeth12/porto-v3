import type { NextConfig } from "next";

const supabaseHostname = (() => {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return "mmiojdixifizwiaoqrkm.supabase.co";
  try {
    return new URL(raw).hostname;
  } catch {
    return "mmiojdixifizwiaoqrkm.supabase.co";
  }
})();

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: supabaseHostname,
        port: "",
        pathname: "/storage/v1/object/public/portfolio-assets/**",
        search: "",
      },
    ],
  },
};

export default nextConfig;
