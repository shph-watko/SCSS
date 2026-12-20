import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_CATEGORIES = ['it', 'wallet', 'keys', 'personal', 'other'] as const;
type AllowedCategory = (typeof ALLOWED_CATEGORIES)[number];

let cachedAi: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('ไม่พบ GEMINI_API_KEY ในการตั้งค่าระบบ (Settings > Secrets)');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/favicon.ico', (_req: Request, res: Response) => {
    res.redirect(302, '/assets/aistudio/_________________________________________97f1c9ca.png');
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.post('/api/ai/categorize', async (req: Request, res: Response) => {
    try {
      const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const rawDesc = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

      if (rawTitle.length < 2 || rawTitle.length > 120) {
        res.status(400).json({ error: 'กรุณาระบุชื่อสิ่งของความยาว 2–120 ตัวอักษร' });
        return;
      }

      const ai = getAiClient();
      const promptText = rawDesc
        ? `ชื่อสิ่งของ: "${rawTitle}"\nรายละเอียดเพิ่มเติม: "${rawDesc.slice(0, 300)}"`
        : `ชื่อสิ่งของ: "${rawTitle}"`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          systemInstruction:
            'คุณคือผู้ช่วยจัดหมวดหมู่ของหาย-เก็บได้สำหรับมหาวิทยาลัย เลือก category เพียง 1 ค่าที่ตรงที่สุดจาก:\n' +
            '- "it": อุปกรณ์ไอที/อิเล็กทรอนิกส์ (มือถือ, iPad, แท็บเล็ต, โน้ตบุ๊ก, หูฟัง, สายชาร์จ, พาวเวอร์แบงค์, นาฬิกาสมาร์ตวอทช์, แฟลชไดรฟ์)\n' +
            '- "wallet": บัตรและกระเป๋าสตางค์ (กระเป๋าสตางค์, บัตรนักศึกษา, บัตรประชาชน, บัตร ATM/ธนาคาร, คีย์การ์ด, ซองใส่บัตร)\n' +
            '- "keys": กุญแจทุกชนิด (กุญแจรถ, กุญแจหอพัก, รีโมทรถยนต์, พวงกุญแจ)\n' +
            '- "personal": ของใช้ส่วนตัว (กระบอกน้ำ, แก้วน้ำ, ร่ม, แว่นตา, เสื้อกันหนาว, หมวก, กระเป๋าสะพาย, นาฬิกาข้อมือ, เครื่องสำอาง)\n' +
            '- "other": อื่นๆ ที่ไม่เข้า 4 หมวดข้างต้น (หนังสือ, ชีทเรียน, เอกสาร, อุปกรณ์กีฬา)\n' +
            'ตอบกลับเป็น JSON ตาม schema เท่านั้น และระบุ reason เป็นภาษาไทยสั้นๆ ไม่เกิน 10 คำ',
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                description: 'Exact category key: it, wallet, keys, personal, or other',
              },
              reason: {
                type: Type.STRING,
                description: 'Short Thai reason (max 10 words)',
              },
            },
          },
        },
      });

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'AI ไม่สามารถจัดหมวดหมู่ได้ในขณะนี้' });
        return;
      }

      const parsed = JSON.parse(rawJson) as { category?: string; reason?: string };
      const category = ALLOWED_CATEGORIES.find((c) => c === parsed.category) as
        | AllowedCategory
        | undefined;

      if (!category) {
        res.status(502).json({ error: 'ผลลัพธ์หมวดหมู่จาก AI ไม่ถูกต้อง' });
        return;
      }

      res.json({
        category,
        reason: typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 80) : '',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อ AI';
      console.error('AI categorize error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const useProdDist = process.env.NODE_ENV === 'production' && fs.existsSync(distIndexPath);

  if (!useProdDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath, { index: 'index.html' }));
    app.use((req: Request, res: Response, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const ext = path.extname(req.path);
      if (ext && ext !== '.html') {
        res.status(404).end();
        return;
      }
      res.sendFile(distIndexPath);
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`PNRU Lost & Found server running on http://0.0.0.0:${port}`);
  });
}

startServer();
