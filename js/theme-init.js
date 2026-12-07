import { loadTheme } from "./storage.js";

const systemTheme = () => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

document.documentElement.dataset.theme = loadTheme() ?? systemTheme();