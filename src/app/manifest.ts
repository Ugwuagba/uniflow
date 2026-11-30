import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "UniFlow — Learn • Submit • Track • Thrive",
    short_name: "UniFlow",
    description:
      "Removing friction from university life — smooth assignment submissions, seamless live classes, and hassle-free textbook and result tracking.",
    start_url: "/login",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#8B0000",
    icons: [
      {
        src: "/brand/Glossy UniFlow Maroon App Icon.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/uniflow-favicon.png",
        sizes: "192x192",
        type: "image/png",
      },
    ],
  };
}

