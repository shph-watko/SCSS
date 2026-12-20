interface Env { ASSETS: Fetcher; GEMINI_API_KEY?: string; }
const categories = ['it','wallet','keys','personal','other'] as const;
function json(data: unknown, status = 200): Response {
 return new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Cross-Origin-Opener-Policy':'same-origin-allow-popups','Referrer-Policy':'strict-origin-when-cross-origin'}});
}
async function categorize(request: Request, env: Env): Promise<Response> {
 let body: {title?:unknown;description?:unknown};
 try { body = await request.json(); } catch { return json({error:'ข้อมูลคำขอไม่ถูกต้อง'},400); }
 const title = typeof body.title==='string' ? body.title.trim() : '';
 const description = typeof body.description==='string' ? body.description.trim() : '';
 if(title.length<2 || title.length>120) return json({error:'กรุณาระบุชื่อสิ่งของความยาว 2–120 ตัวอักษร'},400);
 if(!env.GEMINI_API_KEY) return json({error:'ระบบ AI ยังไม่ได้ตั้งค่า GEMINI_API_KEY'},503);
 const prompt = description ? `ชื่อสิ่งของ: "${title}"\nรายละเอียดเพิ่มเติม: "${description.slice(0,300)}"` : `ชื่อสิ่งของ: "${title}"`;
 const instruction = 'คุณคือผู้ช่วยจัดหมวดหมู่ของหาย-เก็บได้สำหรับมหาวิทยาลัย เลือก category เพียง 1 ค่าที่ตรงที่สุด: it = อุปกรณ์ไอที/อิเล็กทรอนิกส์; wallet = บัตรและกระเป๋าสตางค์; keys = กุญแจทุกชนิด; personal = ของใช้ส่วนตัว; other = สิ่งของอื่น ๆ ที่ไม่เข้า 4 หมวดข้างต้น ตอบกลับเป็น JSON เท่านั้น มี category และ reason ภาษาไทยสั้น ๆ ไม่เกิน 10 คำ';
 try {
  const upstream=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({systemInstruction:{parts:[{text:instruction}]},contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',responseSchema:{type:'OBJECT',properties:{category:{type:'STRING',enum:[...categories]},reason:{type:'STRING'}},required:['category','reason']},maxOutputTokens:120}})});
  if(!upstream.ok){console.error('Gemini upstream status',upstream.status);return json({error:'บริการ AI ไม่พร้อมใช้งานในขณะนี้'},502);}
  const result=await upstream.json() as {candidates?:Array<{content?:{parts?:Array<{text?:string}>}}>} ;
  const text=result.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('').trim();
  if(!text) return json({error:'AI ไม่สามารถจัดหมวดหมู่ได้ในขณะนี้'},502);
  const parsed=JSON.parse(text) as {category?:string;reason?:string};
  if(!categories.includes(parsed.category as typeof categories[number])) return json({error:'ผลลัพธ์หมวดหมู่จาก AI ไม่ถูกต้อง'},502);
  return json({category:parsed.category,reason:typeof parsed.reason==='string'?parsed.reason.trim().slice(0,80):''});
 } catch(error){console.error('AI categorize error',error);return json({error:'เกิดข้อผิดพลาดในการเชื่อมต่อ AI'},502);}
}
export default { async fetch(request:Request,env:Env):Promise<Response> {
 const url=new URL(request.url);
 if(url.pathname==='/api/health' && request.method==='GET') return json({ok:true,timestamp:Date.now()});
 if(url.pathname==='/api/ai/categorize' && request.method==='POST') return categorize(request,env);
 if(url.pathname.startsWith('/api/')) return json({error:'API endpoint not found'},404);
 return env.ASSETS.fetch(request);
}};
