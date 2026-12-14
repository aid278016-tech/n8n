const express = require('express');
const multer = require('multer');
const pdf = require('pdf-parse');
const mammoth = require('mammoth');
const path = require('path');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const N8N = process.env.N8N_BASE_URL; // https://cheetahforge.app.n8n.cloud/webhook
const ADMIN = process.env.ADMIN_PASSWORD;
const MAX_CHARS = 100000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

async function extractText(file) {
  const name = file.originalname.toLowerCase();
  if (name.endsWith('.pdf')) return (await pdf(file.buffer)).text;
  if (name.endsWith('.docx')) return (await mammoth.extractRawText({ buffer: file.buffer })).value;
  if (name.endsWith('.txt') || name.endsWith('.md')) return file.buffer.toString('utf8');
  throw new Error('Unsupported file type. Use PDF, DOCX, TXT or MD.');
}

app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!ADMIN || req.body.password !== ADMIN) return res.status(401).json({ error: 'Wrong admin password' });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    let text = (await extractText(req.file)).replace(/[ \t]+\n/g, '\n').trim();
    if (!text) return res.status(400).json({ error: 'No readable text found in this file' });
    const truncated = text.length > MAX_CHARS;
    text = text.slice(0, MAX_CHARS);
    const r = await fetch(`${N8N}/college-policy-upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_name: req.file.originalname, policy_text: text }),
    });
    if (!r.ok) throw new Error('n8n returned ' + r.status);
    res.json({ ok: true, file_name: req.file.originalname, chars: text.length, truncated });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const { question, sessionId } = req.body || {};
    if (!question || !question.trim()) return res.status(400).json({ error: 'Empty question' });
    const r = await fetch(`${N8N}/college-policy-chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question.slice(0, 2000), sessionId: sessionId || 'web' }),
    });
    if (!r.ok) throw new Error('n8n returned ' + r.status);
    const data = await r.json();
    res.json({ answer: data.answer || 'Sorry, I could not get an answer.' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Listening on ' + PORT));
