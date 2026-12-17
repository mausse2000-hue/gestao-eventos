/** @type {import('tailwindcss').Config} */
export default {
  content: ["./app/index.html", "./app/src/**/*.{ts,tsx}", "./simples/index.html", "./simples/src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#fbf3f6", 100: "#f6e4eb", 200: "#ebc6d4", 300: "#d99bb2", 400: "#c06b8c", 500: "#a64a6e", 600: "#8e3755", 700: "#752a46", 800: "#5e233a", 900: "#4b1e30", 950: "#2c0e1b" },
        gold: { 100: "#f7efd9", 300: "#e2c57f", 400: "#cfa647", 500: "#b88b2e", 700: "#7d5c1c" },
        ivory: "#fbf9f6",
      },
      boxShadow: { card: "0 1px 2px rgba(44,14,27,.04), 0 4px 16px -6px rgba(44,14,27,.08)" },
      fontFamily: { sans: ["var(--font-sans)", "system-ui", "sans-serif"], serif: ["var(--font-serif)", "Georgia", "serif"] },
    },
  },
  plugins: [],
};
