# GPSA BIN CARD - App (simu, tablet, kompyuta)

App hii inafungua ukurasa halisi wa login wa GIMIS (https://gimis.gpsa.go.tz/login).
User anaingia (login) kama kawaida; baada ya login, mfumo wa BIN CARD unafunguka wenyewe
kwa skrini nzima: chagua depot/category/item/tarehe, bonyeza **Generate BIN CARD (Excel)**.

- Password haihifadhiwi na app; login inafanyika kwenye ukurasa wa GIMIS wenyewe.
- Mfumo ni ule ule wa Chrome extension (v2.4.0), kwa hiyo matokeo ya Excel ni yale yale.
- Simu/tablet: faili la Excel linatoka kwenye "share sheet" (Save to Files / Drive / Excel / WhatsApp...).
- Kompyuta: faili linahifadhiwa kwenye folder la Downloads na kufunguka lenyewe.
- Ukitaka kuona GIMIS yenyewe: bonyeza kitufe cha "minimize" kwenye header ya software.

## Kuweka kwenye GitHub (hatua kwa hatua)

1. Toa (extract) zip hii kwenye folder, mfano `C:\bincard_app`.
2. Kwenye github.com bonyeza **New repository**, mpe jina (mfano `bincard-app`), bonyeza **Create repository**.
3. Fungua Command Prompt ndani ya folder la `bincard_app` kisha:

       git init
       git add .
       git commit -m "GPSA BIN CARD app v1.0.0"
       git branch -M main
       git remote add origin https://github.com/JINA_LAKO/bincard-app.git
       git push -u origin main

4. Kwenye GitHub fungua kichupo cha **Actions**. Build inaanza yenyewe (dakika 10-15 hivi).
   Ikiwa haijaanza: **Build GPSA BIN CARD app > Run workflow**.
5. Ikimaliza, bonyeza run hiyo, chini kuna **Artifacts**:
   - `GPSA-BIN-CARD-android-apk` -> `app-release.apk` (simu na tablet za Android)
   - `GPSA-BIN-CARD-windows` -> zip, toa na uendeshe `bincard_app.exe` (Windows 10/11)
   - `GPSA-BIN-CARD-macos` -> zip (Mac; mara ya kwanza: right-click > Open)

## Kuweka APK kwenye simu
Peleka `app-release.apk` kwenye simu, ifungue, ruhusu "Install unknown apps" ukiombwa.

## Toleo jipya (update)
- Badilisha code, kisha `git add . && git commit -m "update" && git push` - build mpya inaanza.
- Kutoa GitHub Release yenye faili tayari za kupakua: `git tag v1.0.1 && git push --tags`
  (APK + Windows + Mac zinaonekana kwenye kichupo cha **Releases**).
- APK mpya inaingia juu ya ya zamani bila kufuta app (saini ya `ci/debug.keystore` ni ile ile kila build). Usiifute folder `ci/`.

## Mambo ya kujua
- Android: kitufe cha Back kinarudi nyuma ndani ya GIMIS; kikiisha ukurasa wa kurudi, app inafungwa.
- iPhone/iPad: haiwezi kuwekwa bila akaunti ya Apple Developer (ada ya kila mwaka), kwa hiyo haikujumuishwa.
- Windows inahitaji "WebView2 Runtime" (ipo kwenye Windows 10/11 nyingi; ikikosekana, Microsoft inatoa bure).
- Build ya kwanza ikitoa kosa kwenye Actions, nitumie ujumbe wa kosa (au screenshot) nitarekebisha.
