import { APP_CONFIG, isSupabaseConfigured } from '../config.js';

/**
 * Qəbz, yağ dəyişmə kartonu və ya pribor şəklini sıxıb
 * Buludda (Supabase Edge Function) və ya lokal Gemini Vision API ilə JSON formatına çevirən servis.
 */
export class AIScannerService {
  constructor() {
    this.endpoint =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
  }

  /**
   * Şəkli maksimum ölçüyə salıb JPEG kimi sıxır (LocalStorage və sürət üçün vacibdir).
   */
  async compressImage(file, maxWidth = 900, quality = 0.68) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Şəkil oxunmadı.'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Düzgün şəkil formatı deyil.'));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Sıxılmış şəkildən yürüşü, məbləği, tarixi və kateqoriyanı çıxarır.
   * Bulud sessiyası varsa server Edge Function işlənir (istifadəçidən açar istənilmir).
   */
  async analyzeReceiptOrOdometer(base64DataUrl, apiKey, cloudAccessToken = null) {
    if (isSupabaseConfigured() && cloudAccessToken) {
      return this.#analyzeViaEdgeFunction(base64DataUrl, cloudAccessToken);
    }

    if (!apiKey || !apiKey.trim()) {
      throw new Error(
        isSupabaseConfigured()
          ? 'AI Skaner üçün Pasport bölməsindən hesaba daxil olun (və ya şəxsi Gemini API açarı yazın).'
          : 'AI Skaner üçün Pasport > Ayarlar bölməsinə pulsuz Gemini API açarını daxil et.'
      );
    }

    const base64Body = base64DataUrl.split(',')[1];
    const prompt = `Sən avtomobil servis qəbzlərini, yağ dəyişmə kartonlarını və avtomobil priborlarını (odometer) oxuyan ekspertsən.
Bu şəkli analiz et və YALNIZ aşağıdakı struktura uyğun təmiz JSON qaytar (başqa heç bir mətn və ya markdown yazma):
{
  "scanType": "receipt" | "odometer",
  "category": "oil" | "brakes" | "repair" | "fuel" | "document",
  "title": "Qısa başlıq (Azərbaycan dilində)",
  "km": 0,
  "costAzn": 0,
  "fuelLiters": 0,
  "serviceDate": "YYYY-MM-DD",
  "notes": "Əlavə qeydlər (yağ markası, servis adı və s.)"
}
Əgər hər hansı sahə şəkildə görünmürsə, rəqəm üçün 0, mətn üçün "" (tarix üçün boş string) qoy.`;

    const response = await fetch(`${this.endpoint}?key=${encodeURIComponent(apiKey.trim())}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: base64Body,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `AI xətası (Kod: ${response.status})`);
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('AI şəkildən məlumat oxuya bilmədi.');
    }

    const cleaned = rawText.replace(/```json|```/g, '').trim();
    return JSON.parse(cleaned);
  }

  async #analyzeViaEdgeFunction(base64DataUrl, accessToken) {
    const fnUrl = `${APP_CONFIG.SUPABASE_URL.trim().replace(/\/+$/, '')}/functions/v1/ai-scan`;
    const response = await fetch(fnUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        apikey: APP_CONFIG.SUPABASE_ANON_KEY.trim(),
      },
      body: JSON.stringify({ imageBase64: base64DataUrl }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error || `Server AI xətası (Kod: ${response.status})`);
    }
    return payload.result;
  }
}