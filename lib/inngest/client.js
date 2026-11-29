import { Inngest } from "inngest";

export const inngest = new Inngest({
  id: "sarthi", // Unique app ID
  name: "Sarthi",
  credentials: {
    gemini: {
      apiKey: process.env.GEMINI_API_KEY,
    },
  },
});
