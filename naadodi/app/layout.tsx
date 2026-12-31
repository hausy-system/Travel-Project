import "@fontsource/anton/latin-400.css";
import "@fontsource/noto-sans-malayalam/malayalam-600.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/fraunces/latin-600.css";
import "@fontsource/fraunces/latin-500-italic.css";
import "@fontsource/caveat/latin-600.css";
import "./style.css";
export const metadata = {
  title: "Naadodi — A Kerala Travel Journal",
  description:
    "Explore Kerala through local discoveries across all 14 districts.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
