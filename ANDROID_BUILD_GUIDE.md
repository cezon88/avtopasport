# AvtoPasport — Android (.apk / .aab) və Play Store Bələdçisi

Bu layihə **Capacitor 6** və `@capacitor/local-notifications` ilə Android üçün hazır vəziyyətə gətirilib.

> **Qeyd:** Hazırda bu kompüterdə **Java JDK** və **Android SDK** quraşdırılmadığı üçün `.apk` / `.aab` faylını kompilyasiya etmək üçün aşağıdakı 1-ci addımı bir dəfə yerinə yetirmək lazımdır.

---

## 1. Lazımi Alətlərin Quraşdırılması (Bir dəfə)
1. **Android Studio** yükləyib quraşdırın: [developer.android.com/studio](https://developer.android.com/studio)
   - Quraşdırma zamanı **Android SDK** və **Android SDK Platform-Tools** seçili qalsın.
2. **JDK 17** (Android Studio-nun daxilindəki JBR də işləyir) və `ANDROID_HOME` mühit dəyişəninin təyin edildiyinə əmin olun (adətən `C:\Users\<ISTIFADECI>\AppData\Local\Android\Sdk`).

---

## 2. Kodu Yenilədikdə Sinxronizasiya
`index.html`, `passport.html` və ya `src/` qovluğunda hər hansı dəyişiklik etdikdən sonra bu əmri işə salın:

```bash
npm run cap:sync
```

Bu əmr əvvəlcə `www/` qovluğunu yeniləyir, sonra dəyişiklikləri `android/` layihəsinə köçürür.

---

## 3. Android İcazələri (`AndroidManifest.xml`)
`android/app/src/main/AndroidManifest.xml` faylında aşağıdakı icazələrin olduğunu yoxlayın (Android 13+ cihazlarda bildirişlər və kamera üçün lazımdır):

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
```

---

## 4. `.apk` (Öz Telefonunuzda Test) və `.aab` (Play Store) Çıxarmaq

### Variant A: Android Studio ilə (Ən rahat)
```bash
npm run cap:open
```
Android Studio açıldıqdan və Gradle sinxronizasiyası bitdikdən sonra:
- **Test `.apk` üçün:** `Build > Build Bundle(s) / APK(s) > Build APK(s)`
- **Play Store `.aab` üçün:** `Build > Generate Signed Bundle / APK... > Android App Bundle` seçib Keystore faylı yaradın (bu `.jks` açar faylını və şifrəsini itirməyin!).

### Variant B: Terminal (Gradle) ilə
```bash
cd android
.\gradlew.bat assembleDebug      # Debug APK: android/app/build/outputs/apk/debug/app-debug.apk
.\gradlew.bat bundleRelease      # Release AAB: android/app/build/outputs/bundle/release/app-release.aab
```

---

## 5. Google Play Store Yayım Addımları
1. [play.google.com/console](https://play.google.com/console) üzərindən developer hesabı açın (**\$25 birdəfəlik rüsum**).
2. Yeni şəxsi hesablar üçün **Closed Testing** mərhələsində **ən azı 12 testçi ilə 14 gün** aktiv test tələbi var.
3. **Data Safety** bölməsində tətbiqin kamera/qalereya (qəbz şəkli) və isteğe bağlı bulud girişindən (Supabase/Google) istifadə etdiyini qeyd edin.
