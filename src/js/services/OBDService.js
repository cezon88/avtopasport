import { APP_CONFIG, isSupabaseConfigured } from '../config.js';

/**
 * OBD-II Xəta Kodları (Check Engine) və BLE ELM327 Oxuyucu Servisi
 */
export class OBDService {
  static COMMON_CODES = {
    P0300: {
      title: 'Silindrlərdə təsadüfi/çoxsaylı alışma buraxılışı (Misfire)',
      severity: 'Kritik',
      driveAdvice: 'Mühərriki yüksək dövrdə sürməyin, katalizatora zərər verə bilər.',
      causes: 'Şamlar (sveça), babinlər, farsunka çirklənməsi və ya hava sızması.',
    },
    P0301: {
      title: '1-ci silindrdə alışma buraxılışı',
      severity: 'Orta',
      driveAdvice: 'Yaxın vaxtda yoxlatdırın.',
      causes: '1-ci silindrin şamı, babini və ya yanacaq injektoru.',
    },
    P0302: {
      title: '2-ci silindrdə alışma buraxılışı',
      severity: 'Orta',
      driveAdvice: 'Yaxın vaxtda yoxlatdırın.',
      causes: '2-ci silindrin şamı, babini və ya yanacaq injektoru.',
    },
    P0303: {
      title: '3-cü silindrdə alışma buraxılışı',
      severity: 'Orta',
      driveAdvice: 'Yaxın vaxtda yoxlatdırın.',
      causes: '3-cü silindrin şamı, babini və ya yanacaq injektoru.',
    },
    P0304: {
      title: '4-cü silindrdə alışma buraxılışı',
      severity: 'Orta',
      driveAdvice: 'Yaxın vaxtda yoxlatdırın.',
      causes: '4-cü silindrin şamı, babini və ya yanacaq injektoru.',
    },
    P0420: {
      title: 'Katalizator səmərəliliyi normadan aşağıdır (Bank 1)',
      severity: 'Yüngül',
      driveAdvice: 'Sürmək olar, lakin yanacaq sərfiyyatı arta bilər.',
      causes: 'Katalizatorun köhnəlməsi, keyfiyyətsiz benzin və ya arxa lambda zond (O2 sensor).',
    },
    P0171: {
      title: 'Yanacaq qarışığı çox kasıbdır — hava çoxdur (Bank 1)',
      severity: 'Orta',
      driveAdvice: 'Sürmək olar, amma dartma zəifləyə və sərfiyyat arta bilər.',
      causes: 'Vakum şlanqlarında hava sızması, MAF (hava ölçən) çirklənməsi və ya benzonasos zəifliyi.',
    },
    P0172: {
      title: 'Yanacaq qarışığı çox zəngindir — benzin çoxdur (Bank 1)',
      severity: 'Orta',
      driveAdvice: 'Sərfiyyat yüksələcək, yaxın zamanda yoxlatdırın.',
      causes: 'Axıdan farsunka, ön O2 sensor xətası, hava filtrinin tutulması.',
    },
    P0101: {
      title: 'Hava axını sensoru (MAF) diapazon/performans xətası',
      severity: 'Orta',
      driveAdvice: 'Ehtiyatla sürün, sərfiyyat arta bilər.',
      causes: 'MAF sensorunun çirklənməsi, hava filtrinin qutusunda boşluq.',
    },
    P0113: {
      title: 'Giriş havası temperatur sensoru (IAT) yüksək siqnal',
      severity: 'Yüngül',
      driveAdvice: 'Sürmək olar, soketi yoxlayın.',
      causes: 'Sensor fişinin çıxması və ya naqil qırılması.',
    },
    P0118: {
      title: 'Mühərrik soyutma mayesi temperatur sensoru (ECT) yüksək siqnal',
      severity: 'Orta',
      driveAdvice: 'Soyutma səviyyəsini yoxlayın, ventilyator daim işləyə bilər.',
      causes: 'Antifriz temperatur datçikinin xarab olması və ya kontakt problemi.',
    },
    P0128: {
      title: 'Termostat temperaturu normaya çatmır',
      severity: 'Yüngül',
      driveAdvice: 'Sürmək olar, amma qışda peç zəif istilədəcək və yanacaq çox gedəcək.',
      causes: 'Termostatın açıq vəziyyətdə ilişməsi.',
    },
    P0130: {
      title: 'Oksigen sensoru (Lambda zond, Bank 1 Sensor 1) dövrə xətası',
      severity: 'Orta',
      driveAdvice: 'Yanacaq sərfiyyatı arta bilər.',
      causes: 'Ön lambda zondun ölməsi və ya naqil zədəsi.',
    },
    P0135: {
      title: 'Lambda zond qızdırıcı dövrəsi xətası (Bank 1 Sensor 1)',
      severity: 'Yüngül',
      driveAdvice: 'Sürmək olar, soyuq mühərrikdə sərfiyyat bir az artar.',
      causes: 'Lambda zond daxili qızdırıcı spiralının yanması və ya qoruyucu (predoxranitel).',
    },
    P0335: {
      title: 'Dirsəkli val (Kolenval) sensoru dövrə xətası',
      severity: 'Kritik',
      driveAdvice: 'Maşın qəfil sönə və ya xoda düşməyə bilər — təcili ustaya göstərin!',
      causes: 'Kolenval datçiki, fiş boşluğu və ya naqil.',
    },
    P0340: {
      title: 'Paylayıcı val (Raspredval) sensoru xətası',
      severity: 'Orta',
      driveAdvice: 'Mühərrik gec xoda düşə və dartma azala bilər.',
      causes: 'Raspredval datçiki və ya sep/remen metkasının sürüşməsi.',
    },
    P0401: {
      title: 'EGR klapanı axını zəifdir (tutulub)',
      severity: 'Yüngül',
      driveAdvice: 'Sürmək olar, təmizlənməsi tövsiyə olunur.',
      causes: 'EGR klapanının his/qurum bağlaması.',
    },
    P0442: {
      title: 'EVAP yanacaq buxarı sistemində kiçik sızma',
      severity: 'Yüngül',
      driveAdvice: 'Sürmək təhlükəsizdir — əvvəlcə benzin bakının qapağını sıx bağlayın.',
      causes: 'Bak qapağının rezin sıxacının köhnəlməsi və ya EVAP şlanqı.',
    },
    P0455: {
      title: 'EVAP yanacaq buxarı sistemində böyük sızma',
      severity: 'Yüngül',
      driveAdvice: 'Sürmək olar, bak qapağını və EVAP klapanını yoxlayın.',
      causes: 'Açıq/zədəli bak qapağı və ya EVAP purge klapanı.',
    },
    P0500: {
      title: 'Avtomobil sürət sensoru (VSS) xətası',
      severity: 'Orta',
      driveAdvice: 'Spidometr işləməyə və sürətlər qutusu sərt keçə bilər.',
      causes: 'ABS/sürət sensoru və ya naqil xətası.',
    },
    P0700: {
      title: 'Avtomatik sürətlər qutusu idarəetmə bloku (TCM) xəta sorğusu',
      severity: 'Kritik',
      driveAdvice: 'Qutu qəza rejiminə keçə bilər — karobka ustasına göstərin.',
      causes: 'Sürətlər qutusu sensoru, yağı və ya solenoid xətası (dəqiq kod TCM-də oxunmalıdır).',
    },
    U0100: {
      title: 'Mühərrik bloku (ECM/PCM) ilə CAN şəbəkə əlaqəsi kəsilib',
      severity: 'Kritik',
      driveAdvice: 'Akkumulyator klemalarını və kütlə naqillərini yoxlayın.',
      causes: 'Zəif akkumulyator, oksidləşmiş kontakt və ya CAN xətti problemi.',
    },
  };

  normalizeCode(rawCode) {
    return String(rawCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }

  isValidCode(code) {
    return /^[PCBU][0-9A-F]{4}$/.test(code);
  }

  lookupLocalCode(rawCode) {
    const code = this.normalizeCode(rawCode);
    if (!this.isValidCode(code)) {
      throw new Error('Düzgün OBD-II xəta kodu yazın (məs: P0300, P0420, P0171).');
    }
    return {
      code,
      known: Boolean(OBDService.COMMON_CODES[code]),
      info: OBDService.COMMON_CODES[code] || null,
    };
  }

  /**
   * Gemini (Bulud Edge Function və ya lokal API açarı) ilə avtomobilə özəl dərin izah alır.
   */
  async explainWithAI(rawCode, vehicle, apiKey, cloudAccessToken = null) {
    const code = this.normalizeCode(rawCode);
    if (!this.isValidCode(code)) {
      throw new Error('Düzgün OBD-II xəta kodu yazın (məs: P0300).');
    }

    if (isSupabaseConfigured() && cloudAccessToken) {
      const fnUrl = `${APP_CONFIG.SUPABASE_URL.trim().replace(/\/+$/, '')}/functions/v1/ai-scan`;
      const resp = await fetch(fnUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cloudAccessToken}`,
          apikey: APP_CONFIG.SUPABASE_ANON_KEY.trim(),
        },
        body: JSON.stringify({
          mode: 'obd',
          obdCode: code,
          vehicleInfo: vehicle ? `${vehicle.fullName} (${vehicle.engine || ''}, ${vehicle.fuelType})` : '',
        }),
      });
      const payload = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(payload?.error || `Server AI xətası (${resp.status})`);
      return payload.result;
    }

    if (!apiKey || !apiKey.trim()) {
      throw new Error(
        'AI Usta izahı üçün Pasport bölməsinə Gemini API açarı yazın (və ya bulud hesabına daxil olun).'
      );
    }

    const carContext = vehicle
      ? `${vehicle.fullName}, mühərrik: ${vehicle.engine || 'qeyd edilməyib'}, yanacaq: ${vehicle.fuelType}`
      : 'Avtomobil';

    const prompt = `Sən təcrübəli azərbaycanlı avtoelektrik və diaqnostika ustasısan.
Avtomobil: ${carContext}
OBD-II Xəta kodu: ${code}
Bu xəta kodunu sadə Azərbaycan dilində izah et və YALNIZ aşağıdakı JSON formatını qaytar:
{
  "title": "Xətanın qısa adı",
  "severity": "Kritik" | "Orta" | "Yüngül",
  "causes": "Bu modeldə ən çox rast gəlinən 2-3 səbəb",
  "driveAdvice": "Sürmək təhlükəlidirmi və ilk nəyi yoxlamaq lazımdır",
  "estimatedCostAzn": "Bakıda təxmini təmir aralığı (məs: 30-80 AZN)"
}`;

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
      }
    );

    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `AI xətası (Kod: ${resp.status})`);
    }

    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('AI cavab qaytarmadı.');
    return JSON.parse(text.replace(/```json|```/g, '').trim());
  }

  get hasNativeClassicBluetooth() {
    return Boolean(window.Capacitor?.Plugins?.Elm327);
  }

  async listNativePairedDevices() {
    if (!this.hasNativeClassicBluetooth) {
      throw new Error('Klassik Bluetooth yalnız Android tətbiqində (.apk) aktivdir.');
    }
    const res = await window.Capacitor.Plugins.Elm327.listPairedDevices();
    return res?.devices || [];
  }

  async readFromNativeElm327(address) {
    if (!this.hasNativeClassicBluetooth) {
      throw new Error('Klassik Bluetooth yalnız Android tətbiqində (.apk) aktivdir.');
    }
    return window.Capacitor.Plugins.Elm327.readTroubleCodes({ address });
  }

  /**
   * Pribor panelində yanan xəbərdarlıq işıqlarının (Check Engine, ABS, Airbag, Batareya və s.)
   * şəklini AI ilə analiz edib Azərbaycan dilində izah edir.
   */
  async explainDashboardPhoto(base64DataUrl, vehicle, apiKey, cloudAccessToken = null) {
    if (!base64DataUrl) throw new Error('Pribor şəkli seçilməyib.');

    if (isSupabaseConfigured() && cloudAccessToken) {
      const fnUrl = `${APP_CONFIG.SUPABASE_URL.trim().replace(/\/+$/, '')}/functions/v1/ai-scan`;
      const resp = await fetch(fnUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cloudAccessToken}`,
          apikey: APP_CONFIG.SUPABASE_ANON_KEY.trim(),
        },
        body: JSON.stringify({
          mode: 'dashboard',
          imageBase64: base64DataUrl,
          vehicleInfo: vehicle ? `${vehicle.fullName} (${vehicle.engine || ''}, ${vehicle.fuelType})` : '',
        }),
      });
      const payload = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(payload?.error || `Server AI xətası (${resp.status})`);
      return payload.result;
    }

    if (!apiKey || !apiKey.trim()) {
      throw new Error(
        'Pribor işığı analizi üçün Pasport bölməsinə Gemini API açarı yazın (və ya bulud hesabına daxil olun).'
      );
    }

    const base64Body = base64DataUrl.split(',')[1];
    const carContext = vehicle
      ? `${vehicle.fullName} (${vehicle.engine || ''}, ${vehicle.fuelType})`
      : 'Avtomobil';

    const prompt = `Sən təcrübəli azərbaycanlı avtoelektrik və diaqnostika ustasısan.
Avtomobil: ${carContext}
Şəkildəki avtomobil pribor panelində (spidometr/tablo) yanan xəbərdarlıq işıqlarını və ya xəta mesajını analiz et.
YALNIZ aşağıdakı JSON formatını qaytar:
{
  "title": "Yanan əsas işığın adı (məs: Check Engine, ABS, Airbag, Soyutma və s.)",
  "severity": "Kritik" | "Orta" | "Yüngül",
  "causes": "Bu işığın yanmasının əsas səbəbləri (Azərbaycan dilində)",
  "driveAdvice": "Bu vəziyyətdə maşını sürmək olar ya dayandırmaq lazımdır",
  "estimatedCostAzn": "Bakıda təxmini yoxlama/təmir aralığı"
}`;

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType: 'image/jpeg', data: base64Body } },
              ],
            },
          ],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
      }
    );

    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `AI xətası (Kod: ${resp.status})`);
    }

    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('AI şəkildəki işığı tanıya bilmədi.');
    return JSON.parse(text.replace(/```json|```/g, '').trim());
  }

  /**
   * BLE ELM327 adapterinə Web Bluetooth ilə qoşulub saxlanılan DTC xətalarını oxumağa çalışır.
   */
  async readFromBleElm327() {
    if (!navigator.bluetooth) {
      throw new Error(
        'Bu brauzerdə Bluetooth (BLE) dəstəyi yoxdur və ya adapteriniz Classic Bluetooth-dur. Xəta kodunu (məs: P0300) əllə daxil edin.'
      );
    }

    const SERVICE_UUIDS = ['0000fff0-0000-1000-8000-00805f9b34fb', '0000ffe0-0000-1000-8000-00805f9b34fb'];
    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: SERVICE_UUIDS,
    });

    const server = await device.gatt.connect();
    try {
      let rxChar = null;
      let txChar = null;

      for (const svcUuid of SERVICE_UUIDS) {
        try {
          const svc = await server.getPrimaryService(svcUuid);
          const chars = await svc.getCharacteristics();
          for (const ch of chars) {
            if (ch.properties.notify || ch.properties.indicate) rxChar = ch;
            if (ch.properties.write || ch.properties.writeWithoutResponse) txChar = ch;
          }
          if (rxChar && txChar) break;
        } catch {
          // növbəti servisi yoxla
        }
      }

      if (!rxChar || !txChar) {
        throw new Error('Adapter BLE ELM327 xidmətini dəstəkləmir. Kodu əllə yazın.');
      }

      let buffer = '';
      await rxChar.startNotifications();
      rxChar.addEventListener('characteristicvaluechanged', (ev) => {
        buffer += new TextDecoder().decode(ev.target.value);
      });

      const sendCmd = async (cmd) => {
        buffer = '';
        await txChar.writeValue(new TextEncoder().encode(`${cmd}\r`));
        await new Promise((r) => setTimeout(r, 450));
        return buffer;
      };

      await sendCmd('ATZ');
      await sendCmd('ATE0');
      await sendCmd('ATSP0');
      const rawDtc = await sendCmd('03');

      const codes = this.#parseMode03Response(rawDtc);
      return { deviceName: device.name || 'ELM327 BLE', codes };
    } finally {
      if (device.gatt.connected) device.gatt.disconnect();
    }
  }

  #parseMode03Response(rawText) {
    const hexTokens = String(rawText || '')
      .toUpperCase()
      .replace(/[^0-9A-F\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((t) => /^[0-9A-F]{2}$/.test(t));

    const startIdx = hexTokens.indexOf('43');
    if (startIdx < 0) return [];

    const firstCharMap = {
      '0': 'P0', '1': 'P1', '2': 'P2', '3': 'P3',
      '4': 'C0', '5': 'C1', '6': 'C2', '7': 'C3',
      '8': 'B0', '9': 'B1', 'A': 'B2', 'B': 'B3',
      'C': 'U0', 'D': 'U1', 'E': 'U2', 'F': 'U3',
    };

    const after = hexTokens.slice(startIdx + 1);
    const start = after.length % 2 === 1 ? 1 : 0; // CAN formatda say baytını ötür

    const found = [];
    for (let i = start; i + 1 < after.length; i += 2) {
      const pair = `${after[i]}${after[i + 1]}`;
      if (pair === '0000') continue;
      const prefix = firstCharMap[pair[0]];
      if (prefix) {
        found.push(`${prefix}${pair.slice(1)}`);
      }
    }
    return [...new Set(found)];
  }
}
