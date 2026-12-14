GPSA BIN CARD GENERATOR  (v2.4.0)  - Chrome Extension
=======================================================

KUWEKA (INSTALL)
1. Toa (extract) zip hii kwenye folder, mfano:  C:\bincard-extension
2. Fungua Chrome  ->  chrome://extensions
3. Washa "Developer mode" (juu kulia)
4. Bonyeza "Load unpacked"  ->  chagua folder la bincard-extension
5. Fungua https://gimis.gpsa.go.tz , login kama kawaida, na ufungue ukurasa
   wa  INVENTORY > BIN CARD  mara moja (ili extension ione muunganisho).
6. Utaona ikoni ya duara ya kijani "BIN CARD" ikielea kwenye skrini - bonyeza kuifungua.

MATUMIZI
1. Chagua aina ya fuel (Diesel / Petrol / Other) - orodha ya items inapakiwa kutoka GIMIS
   (kama haijapakia, bonyeza "Load items from GIMIS").
2. Chagua Item, kisha FROM na TO (tarehe).
3. Bonyeza "Generate BIN CARD (Excel)" - faili la .xlsx linashuka lenyewe.

EXCEL INAYOTOKEA (v2.0.0)
- Kila sehemu ina: "BIN CARD <ITEM>" juu, mstari wa 2: DEPOT (kushoto) | FROM..TO (katikati) | ITEM NO (kulia), kisha vichwa DATE | VOUCHER NO | RECEIPT | ISSUES | BALANCE.
- Mstari wa kwanza wa sehemu: "Bal C/F" (opening balance) - mstari mzima nyekundu.
- Kisha rows 41 za details; row ya 42 ni "Bal B/F" (closing balance) - mstari mzima nyekundu.
- Closing ya sehemu moja ndiyo opening ("Bal C/F") ya sehemu inayofuata; titles zinarudiwa na kila sehemu inaanza ukurasa mpya wa print. Hivyo hivyo hadi data ya tarehe ulizochagua iishe.
- Mstari wa ISSUE: tarehe, token, issues, balance ni BLUE; RECEIPT: nyekundu. Font: Ink Free.
- Opening ya kwanza inachukuliwa kutoka salio la GIMIS kabla ya FROM.

IKIWA KUNA TATIZO
Nitumie picha ya skrini na ujumbe unaoonekana kwenye panel.

MABADILIKO v2.0.0
- Kisanduku "Item code on card" (juu kulia kwenye card, mfano SOS.46) - unaweza kubadilisha, kinakumbukwa kwa kila item.
- Chaguo "Include tokens in VOUCHER NO column?": Yes = tokens zinajazwa; No = safu ya VOUCHER NO inabaki tupu (na ripoti ya tokens haivutwi).

MABADILIKO v2.0.0 - CHAGUO LA DEPOT
- Kwenye panel kuna orodha ya "Depot": "My depot (default)" au depot yoyote kutoka GIMIS. Ukichagua depot, items zake zinapakiwa na ripoti inavutwa kutoka depot hiyo.
- Chaguo lako la depot linakumbukwa.
- Tokens za VOUCHER NO zinatoka ripoti ya depot yako mwenyewe. Kwa depot nyingine tokens hujazwa tu kama zinalingana kwa tracking number; vinginevyo VOUCHER NO inabaki tupu (hakuna tokens za kubahatisha).
- Kuona depot nyingine, akaunti yako lazima iruhusiwe na GIMIS. Ikiwa haijaruhusiwa utaona ujumbe.

MABADILIKO v2.0.0
- Kipindi (FROM .. TO ..) sasa kiko katikati, chini ya title ya BIN CARD.
- Bin card ya kifaa/item YOYOTE ndani ya GIMIS (si mafuta tu): kuna orodha ya "Category" (item groups zote za depot) na kisanduku cha kutafuta item kwa jina au code.
- "Item code on card": Diesel = SOS.46 (unaweza kubadilisha); items nyingine zinaanza na code ya GIMIS. Kila code inakumbukwa kwa kila item.

MABADILIKO v2.0.0
- Item no juu kulia kwenye card sasa ni otomatiki: "SOS." + code ya item kutoka GIMIS ya depot uliyochagua (mfano code 22 -> SOS.22). Kisanduku cha kuandika code kimeondolewa.

MABADILIKO v2.0.0
- Depot, Category na Item sasa ni masanduku ya kutafuta: bonyeza, andika (mfano "moro" au "diesel"), orodha inachujwa, kisha bonyeza chaguo au bonyeza Enter (mishale juu/chini inafanya kazi pia). Maneno mengi yanaruhusiwa (mfano "gpsa dod").

MABADILIKO v2.0.0
- Kitufe kimoja tu: "Generate BIN CARD (Excel)". Orodha ya items inapakiwa yenyewe (ukifungua panel, ukibadilisha depot, au ukibonyeza Generate bila orodha). "Reload items" ni kiungo kidogo cha dharura.
- Generate ni haraka zaidi: ripoti ya tokens inavutwa sambamba na miamala ya bin card.
- Extension inatambua depot ya akaunti uliyo-login nayo. Ukichagua depot hiyo hiyo, tokens zinajazwa kama kawaida; ukichagua depot nyingine, tokens zinajazwa tu zikilingana kwa tracking number, na ujumbe unaeleza sababu.
- Rangi ya ujumbe: KIJANI = kila kitu kimefanikiwa; MANJANO = imetoka lakini kuna jambo la kuangalia (mfano tokens hazikujazwa); NYEKUNDU = imeshindwa.

MABADILIKO v2.0.0
- VOUCHER NO kwa mistari ya ISSUE ina chaguo 3: "Tokens" (kutoka ripoti ya GIMIS), "Voucher numbers" (namba za RQ... kutoka kwenye miamala - zinafanya kazi kwa depot yoyote na ni za haraka), au "Empty" (tupu).
- Kasi: kurasa za data zinavutwa sambamba (6 kwa wakati mmoja); orodha ya items inavutwa mara moja tu na kuhifadhiwa, hivyo kubadilisha depot ni papo hapo ("Reload items" inaisafisha).
- Ripoti ndefu (mwaka mzima): Excel sasa inabanwa (compressed). Jaribio: rows 150,000 -> faili ya takribani 6 MB, ndani ya sekunde chache. Ujumbe wa maendeleo unaonekana wakati wa kuvuta data.

MABADILIKO v2.1.0
- Kitufe cha "Copy debug info" kimeondolewa.
- Mstari wa juu sasa unaonyesha jina la depot tu (mfano: "Depot: GPSA MOROGORO"); maneno ya "items loaded" na "depots available" yameondolewa.
- Kwa default extension inakaa kama IKONI inayoelea (haifunguki yenyewe tena). Ikoni inaweza kuburutwa (drag) mahali popote; inaenda kujiweka upande wa karibu na inakumbukwa.
- Ikibonyezwa, inafunguka FULL SCREEN kwenye kifaa chochote (computer, simu, tablet).
- Kama window ya kawaida: kitufe cha "Restore" kinaipunguza iwe dirisha; unaweza kuiburuta kwa title bar, na kuibadilisha ukubwa kwa kuvuta kingo zozote au pembe zozote (ndogo hadi full screen kubwa kabisa). Double-click kwenye title bar = badilisha full screen/dirisha. Kitufe cha "-" kinairudisha kwenye ikoni.


MABADILIKO v2.2.0
- Logo ya GPSA BIN CARD sasa imewekwa kwenye icon ya extension (Chrome) na kwenye duara linaloelea kwenye skrini.
- Ukibonyeza icon, software inafunguka juu kulia (dirisha), si full screen tena. Kitufe cha maximize bado kipo.
- Icon inayoelea inaanzia juu kulia.

MABADILIKO v2.3.0
- Picha ya background (bendera ya Tanzania, rangi laini) sasa ni background ya panel nzima ya software, iwe dirisha au full screen.

MABADILIKO v2.4.0
- Logo mpya ya BIN CARD (GPSA TANZANIA) kwenye icon ya extension, icon inayoelea, na kwenye header ya software (jina limesogezwa mbele kupisha logo).
- Full screen: sehemu za katikati (Depot, Category, Item, tarehe, vitufe) zimepanuliwa na herufi kubwa zaidi.
- Kasi: kurasa za data zinavutwa 10 kwa wakati mmoja (kila ukurasa unajaribiwa tena ukikwama), salio la mwanzo linavutwa sambamba, na uchakataji wa tarehe umeharakishwa - ripoti ya mwaka mmoja au miwili inatoka haraka.
