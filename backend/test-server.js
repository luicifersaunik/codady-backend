const express = require('express');
const axios = require('axios');
require('dotenv').config();

const app = express();
app.use(express.json());

app.post('/ask-ai', async (req, res) => {
  const prompt = req.body.prompt || "Hello AI!";

  try {
    const HF_TOKEN = process.env.HF_TOKEN; // from .env file
    const MODEL = "gpt2"; // change if you want another model

    const response = await axios.post(
      `https://api-inference.huggingface.co/models/${MODEL}`,
      { inputs: prompt },
      { headers: { Authorization: `Bearer ${HF_TOKEN}` } }
    );

    res.json(response.data);
  } catch (err) {
    console.error("Hugging Face Error:", err.response?.data || err.message);
    res.status(500).json({ error: err.response?.data || err.message });
  }
});

app.listen(5000, () => {
  console.log("Test backend running on http://localhost:5000");
});
