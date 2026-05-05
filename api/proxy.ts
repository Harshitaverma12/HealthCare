import { GoogleGenAI } from "@google/genai";
import express from "express";

const app = express();
app.use(express.json());

const genAI = new GoogleGenAI(process.env.GEMINI_API_KEY || "");

app.post("/api/gemini", async (req, res) => {
  try {
    const { model, contents, config } = req.body;
    
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "GEMINI_API_KEY not configured on server" });
    }

    const modelInstance = genAI.getGenerativeModel({ model });
    
    // Support both standard content and specific tool outputs if needed
    // However, the SDK usually handles this.
    // We'll pass the contents directly.
    
    const result = await modelInstance.generateContent({
      contents,
      generationConfig: config,
      tools: config?.tools,
    });

    const response = await result.response;
    res.json({
      text: response.text(),
      candidates: response.candidates,
    });
  } catch (error: any) {
    console.error("Gemini Proxy Error:", error);
    res.status(500).json({ error: error.message || "Internal Server Error" });
  }
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", environment: "vercel-function" });
});

export default app;
