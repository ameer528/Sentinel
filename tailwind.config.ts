import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: { 950: "#050a18", 900: "#0a1128", 800: "#0f1a38", 700: "#16254d" },
        accent: { cyan: "#22d3ee", teal: "#2dd4bf" },
      },
    },
  },
  plugins: [],
};
export default config;
