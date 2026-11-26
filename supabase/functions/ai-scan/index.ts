// Supabase Edge Function: AI Qəbz və Pribor Skaneri
// Deploy: supabase functions deploy ai-scan
// Secret: supabase secrets set GEMINI_API_KEY=AIzaSy...

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const FREE_MONTHLY_LIMIT = 5;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Daxil olmaq tələb olunur.' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY');

    if (!geminiApiKey) {
      return jsonResponse({ error: 'Serverdə GEMINI_API_KEY təyin edilməyib.' }, 500);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData?.user) {
      return jsonResponse({ error: 'Sessiya etibarsızdır.' }, 401);
    }

    const userId = userData.user.id;
    const currentPeriod = new Date().toISOString().slice(0, 7);

    // Profil və aylıq skan limitini yoxla
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('plan, plan_expires_at, ai_scans_month, ai_scans_period')
      .eq('id', userId)
      .maybeSingle();

    const rawPlan = profile?.plan || 'free';
    const isPaidActive =
      (rawPlan === 'pro' || rawPlan === 'business') &&
      (!profile?.plan_expires_at || new Date(profile.plan_expires_at).getTime() > Date.now());
    const plan = isPaidActive ? rawPlan : 'free';
    const currentCount = profile?.ai_scans_period === currentPeriod ? profile.ai_scans_month : 0;

    if (plan === 'free' && currentCount >= FREE_MONTHLY_LIMIT) {
      return jsonResponse(
        {
          error: `Pulsuz planda aylıq ${FREE_MONTHLY_LIMIT} AI skan limiti bitib. Limitsiz istifadə üçün Pro plana keçin.`,
        },
        429
      );
    }

    const body = await req.json();
    const mode = body?.mode === 'obd' ? 'obd' : body?.mode === 'dashboard' ? 'dashboard' : 'receipt';

    let parts: unknown[] = [];

    if (mode === 'obd') {
      const obdCode = String(body?.obdCode || '').trim().toUpperCase();
      if (!/^[PCBU][0-9A-F]{4}$/.test(obdCode)) {
        return jsonResponse({ error: 'Düzgün OBD-II xəta kodu göndərilməyib.' }, 400);
      }
      const carCtx = String(body?.vehicleInfo || 'Avtomobil').slice(0, 120);
      parts = [
        {
          text: `Sən təcrübəli azərbaycanlı avtoelektrik və diaqnostika ustasısan.
Avtomobil: ${carCtx}
OBD-II Xəta kodu: ${obdCode}
Bu xəta kodunu sadə Azərbaycan dilində izah et və YALNIZ aşağıdakı JSON formatını qaytar:
{
  "title": "Xətanın qısa adı",
  "severity": "Kritik" | "Orta" | "Yüngül",
  "causes": "Bu modeldə ən çox rast gəlinən 2-3 səbəb",
  "driveAdvice": "Sürmək təhlükəlidirmi və ilk nəyi yoxlamaq lazımdır",
  "estimatedCostAzn": "Bakıda təxmini təmir aralığı (məs: 30-80 AZN)"
}`,
        },
      ];
    } else if (mode === 'dashboard') {
      const { imageBase64 } = body;
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        return jsonResponse({ error: 'Şəkil göndərilməyib.' }, 400);
      }
      const base64Body = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const carCtx = String(body?.vehicleInfo || 'Avtomobil').slice(0, 120);
      parts = [
        {
          text: `Sən təcrübəli azərbaycanlı avtoelektrik və diaqnostika ustasısan.
Avtomobil: ${carCtx}
Şəkildəki avtomobil pribor panelində yanan xəbərdarlıq işıqlarını və ya xəta mesajını analiz et.
YALNIZ aşağıdakı JSON formatını qaytar:
{
  "title": "Yanan əsas işığın adı (məs: Check Engine, ABS, Airbag, Soyutma və s.)",
  "severity": "Kritik" | "Orta" | "Yüngül",
  "causes": "Bu işığın yanmasının əsas səbəbləri (Azərbaycan dilində)",
  "driveAdvice": "Bu vəziyyətdə maşını sürmək olar ya dayandırmaq lazımdır",
  "estimatedCostAzn": "Bakıda təxmini yoxlama/təmir aralığı"
}`,
        },
        { inlineData: { mimeType: 'image/jpeg', data: base64Body } },
      ];
    } else {
      const { imageBase64 } = body;
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        return jsonResponse({ error: 'Şəkil göndərilməyib.' }, 400);
      }

      const base64Body = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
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

      parts = [
        { text: prompt },
        { inlineData: { mimeType: 'image/jpeg', data: base64Body } },
      ];
    }

    const geminiResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: mode === 'obd' ? 0.2 : 0.1,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!geminiResp.ok) {
      const errBody = await geminiResp.json().catch(() => ({}));
      return jsonResponse(
        { error: errBody?.error?.message || `AI servisi xətası (${geminiResp.status})` },
        502
      );
    }

    const geminiData = await geminiResp.json();
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return jsonResponse({ error: 'AI şəkildən məlumat oxuya bilmədi.' }, 422);
    }

    const parsed = JSON.parse(rawText.replace(/```json|```/g, '').trim());

    // İstifadə sayğacını RPC ilə artır
    await supabase.rpc('increment_ai_scan_count');

    return jsonResponse({ result: parsed, remainingFreeScans: plan === 'free' ? FREE_MONTHLY_LIMIT - (currentCount + 1) : null }, 200);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Gözlənilməz server xətası' }, 500);
  }
});

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
