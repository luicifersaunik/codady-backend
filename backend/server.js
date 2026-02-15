import express from "express";
import dotenv from "dotenv";
import cors from "cors";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

const extractJsonObject = (text) => {
  if (!text || typeof text !== "string") return null;
  const trimmed = text.trim();

  try {
    return JSON.parse(trimmed);
  } catch {}

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {}
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch {}
  }

  return null;
};

const stripCodeFences = (text) => {
  if (!text || typeof text !== "string") return "";
  return text
    .replace(/^```[a-zA-Z0-9_-]*\s*/i, "")
    .replace(/```$/i, "")
    .trim();
};

// Health check
app.get("/", (req, res) => {
  res.json({ status: "API is running" });
});

// AI endpoint
app.post("/ask-ai", async (req, res) => {
  const { prompt, html, css, js, message, language, code, userPrompt } = req.body;
  const hasCodeField = Object.prototype.hasOwnProperty.call(req.body || {}, "code");

  let finalPrompt = prompt || message || "";
  if (html || css || js) {
    const requestedChanges = String(userPrompt || "").trim();
    finalPrompt = `${requestedChanges ? `Requested changes:\n${requestedChanges}\n\n` : ""}HTML:\n${html || ""}\n\nCSS:\n${css || ""}\n\nJavaScript:\n${js || ""}`;
  }

  try {
    const normalizedLanguage =
      language === "xml" ? "html" :
      language === "javascript" ? "js" :
      language;

    const isSinglePanelRequest = Boolean(hasCodeField && normalizedLanguage);
    if (isSinglePanelRequest) {
      finalPrompt = String(code ?? "");
      if (!finalPrompt.trim()) {
        return res.status(400).json({ error: "Code is required" });
      }
    } else if (!finalPrompt.trim()) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    const systemInstruction = isSinglePanelRequest
      ? `You are a helpful AI code assistant.
Improve only the provided ${normalizedLanguage.toUpperCase()} snippet.
Return ONLY valid JSON in this exact shape:
{"code":""}
Rules:
- Put only improved ${normalizedLanguage.toUpperCase()} code inside "code".
- No markdown fences.
- No explanations.`
      : `You are a helpful AI code assistant.
The user will send code containing HTML, CSS, and JS.
Improve each part separately and return ONLY valid JSON in this exact shape:
{"html":"","css":"","js":""}
Rules:
- Return full improved code for each field.
- No markdown fences.
- No explanations.
- Do not return placeholder text.`;

    const model = process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini";

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: finalPrompt }
        ],
        temperature: 0.7
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Upstream AI request failed",
        raw: data
      });
    }

    const reply = data?.choices?.[0]?.message?.content;

    if (!reply) {
      return res.status(500).json({ error: "No response from AI", raw: data });
    }

    const parsed = extractJsonObject(reply);

    if (isSinglePanelRequest) {
      let improvedCode = typeof parsed?.code === "string" ? parsed.code : "";
      if (!improvedCode.trim()) {
        // Fallback: accept plain code replies for single-panel requests.
        improvedCode = stripCodeFences(reply);
      }
      if (!improvedCode.trim()) {
        return res.status(500).json({ error: "AI response did not contain improved code", raw: reply });
      }
      return res.json({ code: improvedCode });
    }

    if (!parsed) {
      return res.status(500).json({ error: "AI response was not valid JSON", raw: reply });
    }

    res.json({ suggestion: parsed });
  } catch (err) {
    console.error("AI API error:", err);
    res.status(500).json({ error: "Something went wrong" });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
