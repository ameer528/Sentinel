import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 950: "#07060c", 900: "#0c0a14", 800: "#12101c", 700: "#1a1728" },
        violet: { soft: "#b9a4fb", main: "#8b6cf0", deep: "#5b3fc4" },
        up: "#34d399",
        down: "#f87171",
      },
    },
  },
  plugins: [],
};
export default config;
