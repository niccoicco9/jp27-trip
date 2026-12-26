// Dati del viaggio, estratti dal piano Wanderlog "Viaggio a Japan" (partenza 20/2, in Giappone 21/2 – 7/3/2027).
// Campi luogo: id, n (nome), jp (nome giapponese), z (zona), lat, lng, c (categoria),
// d (descrizione), dur (durata), pren (prenotare in anticipo), chiuso, eur (costo stimato a persona), note, out (scartato)
// eurG: costo dalla stima Google di Tokyo (BUDGET_TOKYO, 1 € = 174,5 ¥), non da Wanderlog

window.TRIP = {
  titolo: "Giappone 2027",
  partenza: "2027-02-20",   // volo da Roma (si arriva a Narita il 21 alle 15:10)
  inizio: "2027-02-21",     // primo giorno in Giappone
  fine: "2027-03-07",       // ultimo giorno: volo da Kansai alle 9:00
  viaggiatori: ["Niccolò", "Antonella", "Miriam", "Paolo"],
  mapsKey: "AIzaSyBwcY9sg8fPJvxad05hlcvIdade0aQserA",
  notifyUrl: "https://jp27-notifiche.niccoicco9.workers.dev",   // servizio notifiche (Cloudflare Worker); vuoto = notifiche nascoste
};

window.ZONE = [
  { id: "tokyo",    nome: "Tokyo",            colore: "#c8402f" },
  { id: "vicino",   nome: "Vicino Tokyo",     colore: "#d9822b" },
  { id: "kyoto",    nome: "Kyoto",            colore: "#7b4fa0" },
  { id: "osaka",    nome: "Osaka",            colore: "#2e6fb0" },
  { id: "nara",     nome: "Nara",             colore: "#4f8a3c" },
  { id: "fuji",     nome: "Hakone / Fuji",    colore: "#1f9488" },
  { id: "kanazawa", nome: "Kanazawa",         colore: "#b8860b" },
  { id: "altre",    nome: "Altre località",   colore: "#6b6b6b" },
];

window.CATEGORIE = {
  tempio: "🛕", santuario: "⛩️", parco: "🌳", museo: "🏛️", quartiere: "🏮",
  shopping: "🛍️", divertimento: "🎢", natura: "🗻", vista: "🏙️", cibo: "🍜",
  castello: "🏯", onsen: "♨️", esperienza: "✨",
};

window.LUOGHI = [
  // ——— TOKYO ———
  { id: "t1", n: "Serra dello Shinjuku Gyoen", jp: "新宿御苑 大温室", z: "tokyo", lat: 35.6838, lng: 139.7116, c: "parco", d: "Grande serra con piante tropicali, orchidee e cactus dentro il giardino nazionale.", dur: "30 min", note: "inclusa nel biglietto dello Shinjuku Gyoen" },
  { id: "t2", n: "Tokyo DisneySea", jp: "東京ディズニーシー", z: "tokyo", lat: 35.6267, lng: 139.8851, c: "divertimento", d: "Il parco Disney più amato: 7 \"porti\" a tema con attrazioni, spettacoli e ristoranti.", dur: "tutto il giorno", pren: true, eur: 56.73, eurG: true },
  { id: "t3", n: "Zoo di Ueno", jp: "上野動物園", z: "tokyo", lat: 35.7165, lng: 139.7713, c: "parco", d: "Zoo ottocentesco con oltre 400 specie e una pagoda a 5 piani. I panda non ci sono più: sono tornati in Cina a gennaio 2026.", dur: "2-3 h", pren: true, chiuso: "lun", eur: 4 },
  { id: "t4", n: "Shibuya Scramble Crossing", jp: "渋谷スクランブル交差点", z: "tokyo", lat: 35.6595, lng: 139.7005, c: "quartiere", d: "L'incrocio pedonale più famoso del mondo. Il top è al tramonto." },
  { id: "t5", n: "Testa di Godzilla", jp: "ゴジラヘッド（ホテルグレイスリー新宿）", z: "tokyo", lat: 35.6951, lng: 139.7020, c: "quartiere", d: "La testa di Godzilla sporge dall'Hotel Gracery a Kabukichō." },
  { id: "t6", n: "Akihabara", jp: "秋葉原", z: "tokyo", lat: 35.6984, lng: 139.7731, c: "quartiere", d: "Il quartiere di elettronica, anime, manga, videogiochi e maid café." },
  { id: "t7", n: "Nakano (Nakano Broadway)", jp: "中野ブロードウェイ", z: "tokyo", lat: 35.7092, lng: 139.6658, c: "shopping", d: "Centro commerciale pieno di negozietti di manga, figure e collezionismo vintage." },
  { id: "t8", n: "Mercato di Ameyoko", jp: "アメ横商店街", z: "tokyo", lat: 35.7101, lng: 139.7745, c: "cibo", d: "Vivace via-mercato sotto la ferrovia tra Ueno e Okachimachi: street food e bancarelle." },
  { id: "t9", n: "Statua di Hachikō", jp: "忠犬ハチ公像", z: "tokyo", lat: 35.6590, lng: 139.7006, c: "quartiere", d: "La statua del cane fedele Hachikō, classico punto d'incontro a Shibuya." },
  { id: "t10", n: "Sensō-ji", jp: "浅草寺", z: "tokyo", lat: 35.7148, lng: 139.7967, c: "tempio", d: "Il tempio più antico di Tokyo (645 d.C.) ad Asakusa, dedicato a Kannon." },
  { id: "t11", n: "Meiji Jingu Gyoen", jp: "明治神宮御苑", z: "tokyo", lat: 35.6745, lng: 139.6977, c: "parco", d: "Giardino tranquillo dentro il Meiji Jingu, con stagno, casa del tè e il pozzo Kiyomasa." },
  { id: "t12", n: "Tempio Gōtokuji", jp: "豪徳寺", z: "tokyo", lat: 35.6489, lng: 139.6474, c: "tempio", d: "Tempio buddhista del periodo Edo con migliaia di maneki-neko, i gatti portafortuna." },
  { id: "t13", n: "Tempio Jindaiji", jp: "深大寺", z: "tokyo", lat: 35.6703, lng: 139.5465, c: "tempio", d: "Tempio fondato nel 733, immerso nel verde. Famoso per la soba nelle botteghe intorno." },
  { id: "t14", n: "Parco di Ueno", jp: "上野恩賜公園", z: "tokyo", lat: 35.7148, lng: 139.7731, c: "parco", d: "Grande parco cittadino con laghetto, barche, zoo e diversi musei." },
  { id: "t15", n: "Shinjuku Gyoen", jp: "新宿御苑", z: "tokyo", lat: 35.6852, lng: 139.7100, c: "parco", d: "Ex tenuta imperiale di 58 ettari con giardini giapponese, inglese e francese.", pren: true, chiuso: "lun", eur: 2.87, eurG: true },
  { id: "t16", n: "Parco di Yoyogi", jp: "代々木公園", z: "tokyo", lat: 35.6717, lng: 139.6949, c: "parco", d: "Ampio parco pubblico con laghetti, fontane e alberi maturi, accanto a Harajuku." },
  { id: "t17", n: "Fiume Meguro", jp: "目黒川", z: "tokyo", lat: 35.6440, lng: 139.6990, c: "quartiere", d: "Passeggiata lungo il canale di Nakameguro, tra caffè e negozi. È uno dei viali di ciliegi più belli della città." },
  { id: "t18", n: "Nittele Tower (orologio Ghibli)", jp: "日テレ大時計", z: "tokyo", lat: 35.6643, lng: 139.7603, c: "esperienza", d: "Il gigantesco orologio meccanico disegnato da Miyazaki a Shiodome. Si anima più volte al giorno." },
  { id: "t19", out: true, n: "Art Aquarium Museum Ginza", jp: "アートアクアリウム美術館 GINZA", z: "tokyo", lat: 35.6714, lng: 139.7655, c: "museo", d: "Chiuso per sempre dal 6 gennaio 2027, prima del vostro viaggio. Erano installazioni di vasche di pesci rossi illuminate a colori.", eur: 15 },
  { id: "t20", n: "Small Worlds", jp: "スモールワールズ", z: "tokyo", lat: 35.6355, lng: 139.7928, c: "museo", d: "Museo di miniature animate: centro spaziale, aeroporto, Evangelion e altro.", pren: true, eur: 20 },
  { id: "t21", n: "Arashio-beya (allenamento sumo)", jp: "荒汐部屋", z: "tokyo", lat: 35.6896, lng: 139.7880, c: "esperienza", d: "Scuderia di sumo dove spesso si può guardare l'allenamento del mattino dalla vetrina, verso le 7:30-9:00. Da fine febbraio la scuderia si sposta a Osaka per il torneo di marzo: prima di andare guardate il calendario su arashio.net." },
  { id: "t22", n: "GiGO Akihabara 3", jp: "GiGO秋葉原3号館", z: "tokyo", lat: 35.6993, lng: 139.7712, c: "divertimento", d: "Sala giochi su più piani: UFO catcher, rhythm game e purikura." },
  { id: "t23", n: "Oedo Antique Market", jp: "大江戸骨董市", z: "tokyo", lat: 35.6768, lng: 139.7639, c: "shopping", d: "Mercato dell'antiquariato al Tokyo International Forum. Si tiene solo alcune domeniche al mese: durante il viaggio c'è solo domenica 21 febbraio, il giorno dell'arrivo, dalle 9:00 alle 16:00." },
  { id: "t24", n: "teamLab Planets", jp: "チームラボプラネッツ", z: "tokyo", lat: 35.6491, lng: 139.7898, c: "museo", d: "Arte digitale immersiva a Toyosu, a piedi nudi e in parte nell'acqua.", pren: true, eur: 30 },
  { id: "t25", n: "teamLab Borderless", jp: "チームラボボーダレス", z: "tokyo", lat: 35.6605, lng: 139.7400, c: "museo", d: "Museo di arte digitale senza confini ad Azabudai Hills. Foto spettacolari.", pren: true, eur: 33.24, eurG: true },
  { id: "t26", n: "Warner Bros. Studio Tour – Harry Potter", jp: "ワーナー ブラザース スタジオツアー東京", z: "tokyo", lat: 35.7437, lng: 139.6488, c: "museo", d: "Il backstage dei film di Harry Potter a Toshimaen, con set originali e Diagon Alley.", pren: true, eur: 41.83, eurG: true },
  { id: "t27", n: "Harry Potter Stairs & Time Turner", jp: "ハリー・ポッター カフェ（赤坂）", z: "tokyo", lat: 35.6721, lng: 139.7364, c: "esperienza", d: "Scalinata e giratempo a tema Harry Potter ad Akasaka, vicino all'Harry Potter Cafe. Lo spettacolo teatrale finisce il 27 dicembre 2026: prima di andarci controllate che scala e café ci siano ancora." },
  { id: "t28", n: "Shibuya Sky", jp: "渋谷スカイ", z: "tokyo", lat: 35.6584, lng: 139.7022, c: "vista", d: "Terrazza panoramica all'aperto a 360° in cima allo Shibuya Scramble Square. Prenota l'orario del tramonto.", pren: true, eur: 19.48, eurG: true },
  { id: "t29", n: "Golden Gai", jp: "新宿ゴールデン街", z: "tokyo", lat: 35.6939, lng: 139.7046, c: "quartiere", d: "Viuzze strettissime piene di minuscoli bar da 6-8 posti. Alcuni chiedono un coperto." },
  { id: "t30", n: "Roppongi", jp: "六本木", z: "tokyo", lat: 35.6628, lng: 139.7314, c: "quartiere", d: "Vita notturna, ristoranti, arte (Mori Art Museum) e vista dal Roppongi Hills." },
  { id: "t31", n: "Chopsticks Studio Ginza", jp: "箸 工房 銀座", z: "tokyo", lat: 35.6694, lng: 139.7641, c: "esperienza", d: "Laboratorio per creare le proprie bacchette.", dur: "1 h", pren: true, eur: 24 },
  { id: "t32", n: "Capcom Store Tokyo", jp: "カプコンストア東京（渋谷PARCO）", z: "tokyo", lat: 35.6620, lng: 139.6987, c: "shopping", d: "Lo store ufficiale Capcom (Street Fighter, Monster Hunter) dentro Shibuya PARCO." },
  { id: "t33", n: "Tokyo Tower", jp: "東京タワー", z: "tokyo", lat: 35.6586, lng: 139.7454, c: "vista", d: "L'iconica torre rossa e bianca ispirata alla Tour Eiffel, con osservatori.", pren: true, eur: 8.6, eurG: true },
  { id: "t34", n: "Santuario Kanda Myōjin", jp: "神田明神", z: "tokyo", lat: 35.7020, lng: 139.7679, c: "santuario", d: "Santuario shintoista vermiglio e oro, molto amato dagli appassionati di tecnologia di Akihabara." },
  { id: "t35", n: "Santuario Meiji Jingu", jp: "明治神宮", z: "tokyo", lat: 35.6764, lng: 139.6993, c: "santuario", d: "Grande santuario immerso nella foresta, a due passi da Harajuku." },
  { id: "t36", n: "UNIQLO Tokyo Station Yaesu", jp: "ユニクロ 東京駅八重洲地下街店", z: "tokyo", lat: 35.6802, lng: 139.7695, c: "shopping", d: "Uniqlo nel centro commerciale sotterraneo della stazione di Tokyo." },
  { id: "t37", n: "Porta Kaminarimon", jp: "雷門", z: "tokyo", lat: 35.7111, lng: 139.7964, c: "tempio", d: "La porta d'ingresso al Sensō-ji con la famosa lanterna rossa alta 3,9 metri." },
  { id: "t38", n: "Kabukichō", jp: "歌舞伎町", z: "tokyo", lat: 35.6950, lng: 139.7030, c: "quartiere", d: "Il quartiere a luci rosse e dell'intrattenimento notturno di Shinjuku: neon, izakaya, karaoke." },
  { id: "t39", n: "WeWork Iceberg", jp: "WeWork アイスバーグ", z: "tokyo", lat: 35.6655, lng: 139.7045, c: "quartiere", d: "Edificio a forma di iceberg di vetro a Jingumae, un'icona architettonica." },
  { id: "t40", n: "Mercato esterno di Tsukiji", jp: "築地場外市場", z: "tokyo", lat: 35.6654, lng: 139.7707, c: "cibo", d: "Le bancarelle intorno al vecchio mercato del pesce: sushi, tamagoyaki e frutti di mare. Meglio andarci la mattina." },
  { id: "t41", n: "Prada Tokyo Aoyama", jp: "プラダ 青山店", z: "tokyo", lat: 35.6631, lng: 139.7128, c: "shopping", d: "Edificio-cristallo di Herzog & de Meuron, capolavoro di architettura su Omotesandō." },
  { id: "t42", n: "Showa Kinen Park", jp: "国営昭和記念公園", z: "tokyo", lat: 35.7055, lng: 139.4013, c: "parco", d: "Enorme parco nazionale a Tachikawa, con piste ciclabili, giardini e boschi." },

  // ——— VICINO TOKYO (Nikko, Kamakura, Kusatsu) ———
  { id: "v1", n: "Santuario Tōshō-gū di Nikko", jp: "日光東照宮", z: "vicino", lat: 36.7580, lng: 139.5989, c: "santuario", d: "Opulento complesso del Seicento dedicato al primo shogun, pieno di intagli e colori (Patrimonio UNESCO).", eur: 10 },
  { id: "v2", n: "Rinnō-ji – Casa del tesoro", jp: "輪王寺 宝物殿", z: "vicino", lat: 36.7550, lng: 139.6000, c: "tempio", d: "Complesso buddhista fondato nel 766, con museo e giardino classico di epoca Edo. D'inverno chiude alle 16:00.", eur: 2 },
  { id: "v3", n: "Lago Chūzenji", jp: "中禅寺湖", z: "vicino", lat: 36.7380, lng: 139.4990, c: "natura", d: "Lago panoramico sopra Nikko, con le cascate Kegon a due passi. I battelli si fermano dal 1° dicembre alla primavera: durante il viaggio niente crociera.", note: "crociera (non in questa stagione)" },
  { id: "v4", n: "Kōtoku-in (Grande Buddha)", jp: "高徳院（鎌倉大仏）", z: "vicino", lat: 35.3167, lng: 139.5358, c: "tempio", d: "Il Grande Buddha di Kamakura, statua di bronzo all'aperto alta 11 metri.", eur: 1.72, eurG: true },
  { id: "v5", n: "Hase-dera", jp: "長谷寺", z: "vicino", lat: 35.3125, lng: 139.5332, c: "tempio", d: "Tempio dell'VIII secolo a Kamakura con un'enorme Kannon di legno e vista sul mare.", pren: true, eur: 2.29, eurG: true },
  { id: "v6", n: "Tsurugaoka Hachimangū", jp: "鶴岡八幡宮", z: "vicino", lat: 35.3260, lng: 139.5563, c: "santuario", d: "Il santuario principale di Kamakura, fondato nell'XI secolo." },
  { id: "v7", n: "Komachi-dōri", jp: "小町通り", z: "vicino", lat: 35.3205, lng: 139.5527, c: "cibo", d: "Via pedonale di Kamakura con street food, dolci e negozietti." },
  { id: "v8", n: "Edo Wonderland Nikko Edomura", jp: "江戸ワンダーランド日光江戸村", z: "vicino", lat: 36.7925, lng: 139.6966, c: "divertimento", d: "Parco a tema periodo Edo: staff in costume, ninja, spettacoli e laboratori. D'inverno aperto dalle 9:30 alle 16:00, circa 5.800 ¥.", pren: true, chiuso: "mar e mer", eur: 34 },
  { id: "v9", n: "Kanmangafuchi Abyss", jp: "憾満ヶ淵", z: "vicino", lat: 36.7487, lng: 139.5859, c: "natura", d: "Gola vulcanica a Nikko, con un sentiero costeggiato da statue jizō col berrettino rosso." },
  { id: "v10", n: "Santuario Sasuke Inari", jp: "佐助稲荷神社", z: "vicino", lat: 35.3207, lng: 139.5413, c: "santuario", d: "Piccolo santuario nel bosco di Kamakura, con torii rossi e statuette di volpi." },
  { id: "v11", n: "Spiaggia di Yuigahama", jp: "由比ヶ浜海岸", z: "vicino", lat: 35.3110, lng: 139.5420, c: "natura", d: "La lunga spiaggia sabbiosa di Kamakura." },
  { id: "v12", n: "Yubatake (Kusatsu Onsen)", jp: "草津温泉 湯畑", z: "vicino", lat: 36.6227, lng: 138.5964, c: "onsen", d: "Il cuore fumante di Kusatsu: vasca di acqua termale circondata da bagni e ryokan." },

  // ——— KYOTO ———
  { id: "k1", n: "Fushimi Inari-taisha", jp: "伏見稲荷大社", z: "kyoto", lat: 34.9671, lng: 135.7727, c: "santuario", d: "Migliaia di torii vermigli che salgono sul monte Inari. Andateci presto la mattina.", dur: "2-3 h" },
  { id: "k2", n: "Kinkaku-ji (Padiglione d'oro)", jp: "金閣寺", z: "kyoto", lat: 35.0394, lng: 135.7292, c: "tempio", d: "Il tempio ricoperto di foglia d'oro che si specchia nello stagno. La vista sul padiglione è dentro il giardino a pagamento (500 ¥).", note: "fare solo la foto dal parco", eur: 3 },
  { id: "k3", n: "Kiyomizu-dera", jp: "清水寺", z: "kyoto", lat: 34.9949, lng: 135.7850, c: "tempio", d: "Tempio iconico sul monte Otowa, con una grande terrazza di legno panoramica.", dur: "1-2 h", eur: 4 },
  { id: "k4", n: "Santuario Yasaka", jp: "八坂神社", z: "kyoto", lat: 35.0037, lng: 135.7785, c: "santuario", d: "Santuario del 656 a Gion, bellissimo la sera con le lanterne accese." },
  { id: "k5", n: "Ryōan-ji", jp: "龍安寺", z: "kyoto", lat: 35.0345, lng: 135.7182, c: "tempio", d: "Il giardino zen di pietre più famoso del Giappone.", eur: 4 },
  { id: "k6", n: "Tenryū-ji", jp: "天龍寺", z: "kyoto", lat: 35.0157, lng: 135.6739, c: "tempio", d: "Tempio zen ad Arashiyama con un giardino magnifico ai piedi dei monti.", dur: "1 h", eur: 5 },
  { id: "k7", n: "Santuario Kifune", jp: "貴船神社", z: "kyoto", lat: 35.1217, lng: 135.7630, c: "santuario", d: "Santuario di montagna con la scalinata di lanterne rosse. Si combina bene con Kurama.", dur: "1-2 h" },
  { id: "k8", n: "Adashino Nenbutsu-ji", jp: "化野念仏寺", z: "kyoto", lat: 35.0262, lng: 135.6684, c: "tempio", d: "Tempio sulla collina di Arashiyama con migliaia di statuine di pietra.", dur: "45 min", eur: 3 },
  { id: "k9", n: "Otagi Nenbutsu-ji", jp: "愛宕念仏寺", z: "kyoto", lat: 35.0300, lng: 135.6620, c: "tempio", d: "Oltre 1.200 statuette rakan di pietra, ognuna con un'espressione diversa. Simpaticissimo. Aperto dalle 9:00 alle 16:00, ingresso 1.000 ¥.", dur: "45 min", chiuso: "mer e sab", eur: 6 },
  { id: "k10", n: "Tenju-an", jp: "天授庵", z: "kyoto", lat: 35.0110, lng: 135.7943, c: "tempio", d: "Sotto-tempio del Nanzen-ji con stagno di carpe koi e giardini curatissimi.", dur: "30-45 min", eur: 4 },
  { id: "k11", n: "Sanjūsangen-dō", jp: "三十三間堂", z: "kyoto", lat: 34.9879, lng: 135.7718, c: "tempio", d: "1.001 statue di Kannon a grandezza naturale in un'unica sala lunghissima.", dur: "1 h", eur: 4 },
  { id: "k12", n: "Kurama-dera", jp: "鞍馬寺", z: "kyoto", lat: 35.1155, lng: 135.7700, c: "tempio", d: "Tempio di montagna con funicolare. Si può proseguire a piedi fino a Kifune.", dur: "2-3 h", eur: 4 },
  { id: "k13", n: "Palazzo Imperiale Sentō", jp: "仙洞御所", z: "kyoto", lat: 35.0222, lng: 135.7650, c: "castello", d: "Giardini e stagni del palazzo seicentesco. Si visita solo con un tour guidato gratuito, prenotato o con i 50 biglietti del giorno (dalle 8:40). Solo maggiorenni, con un documento.", pren: true, chiuso: "lun" },
  { id: "k14", n: "Foresta di bambù di Arashiyama", jp: "嵐山 竹林の小径", z: "kyoto", lat: 35.0170, lng: 135.6717, c: "natura", d: "Il sentiero tra i bambù altissimi. Prima delle 8 è quasi deserto. Il sentiero è gratuito." },
  { id: "k15", n: "Gion", jp: "祇園", z: "kyoto", lat: 35.0036, lng: 135.7750, c: "quartiere", d: "Il quartiere delle geisha: case di legno, Hanamikoji e Shirakawa. Non fotografate le geiko da vicino." },
  { id: "k16", n: "Mercato Nishiki", jp: "錦市場", z: "kyoto", lat: 35.0050, lng: 135.7649, c: "cibo", d: "\"La cucina di Kyoto\": 400 anni di bancarelle di cibo. Non si mangia camminando." },
  { id: "k17", n: "Nintendo Museum", jp: "ニンテンドーミュージアム", z: "kyoto", lat: 34.8926, lng: 135.7842, c: "museo", d: "Il museo ufficiale Nintendo a Uji. Biglietti solo tramite lotteria online, mesi prima.", pren: true, chiuso: "mar" },
  { id: "k18", n: "Round One Kyoto Kawaramachi", jp: "ラウンドワン 京都河原町店", z: "kyoto", lat: 35.0021, lng: 135.7681, c: "divertimento", d: "Bowling, karaoke, sale giochi e sport in un unico edificio." },
  { id: "k19", n: "Uji", jp: "宇治", z: "kyoto", lat: 34.8892, lng: 135.8077, c: "quartiere", d: "La città del tè matcha, con il Byōdō-in (quello sulla moneta da 10 yen)." },
  { id: "k20", n: "Prefettura di Shiga (Lago Biwa)", jp: "滋賀県 琵琶湖", z: "kyoto", lat: 35.0045, lng: 135.8686, c: "natura", d: "Il lago più grande del Giappone, a est di Kyoto: Otsu, Hikone e il suo castello." },

  // ——— OSAKA ———
  { id: "o1", n: "Umeda Sky Building", jp: "梅田スカイビル", z: "osaka", lat: 34.7053, lng: 135.4906, c: "vista", d: "Due grattacieli uniti in cima da un osservatorio all'aperto (Floating Garden). Ingresso 2.000 ¥, aperto fino alle 22:30.", pren: true, eur: 12 },
  { id: "o2", n: "Shitennō-ji", jp: "四天王寺", z: "osaka", lat: 34.6536, lng: 135.5164, c: "tempio", d: "Uno dei templi più antichi del Giappone (593), con pagoda a 5 piani e stagno delle tartarughe. D'inverno il recinto centrale chiude alle 16:00: 500 ¥, più 300 ¥ per il giardino.", eur: 3 },
  { id: "o4", n: "Parco di Minoh", jp: "箕面公園", z: "osaka", lat: 34.8450, lng: 135.4710, c: "natura", d: "Passeggiata nel bosco lungo il fiume fino alla cascata. Assaggiate le foglie d'acero fritte (momiji tempura)." },
  { id: "o5", n: "Hoshi no Buranko", jp: "星のブランコ", z: "osaka", lat: 34.7528, lng: 135.6853, c: "natura", d: "Ponte sospeso pedonale di 280 m sopra le cime degli alberi (Katano). Aperto dalle 9:30 alle 16:30; alcune zone del parco sono chiuse, controllate il sito prima di andare." },
  { id: "o6", n: "Castello di Osaka", jp: "大阪城", z: "osaka", lat: 34.6873, lng: 135.5262, c: "castello", d: "Il castello del 1597 (ricostruito) con museo e un parco enorme intorno.", pren: true, eur: 7 },
  { id: "o7", n: "Dōtonbori", jp: "道頓堀", z: "osaka", lat: 34.6687, lng: 135.5013, c: "quartiere", d: "Canale di neon, insegne giganti, takoyaki e okonomiyaki. Da vedere la sera." },
  { id: "o8", n: "Magic Cafe & Bar Shinsekai", jp: "マジックカフェ＆バー 新世界", z: "osaka", lat: 34.6520, lng: 135.5060, c: "esperienza", d: "Bar con spettacoli di magia dal vivo nel quartiere retrò di Shinsekai." },
  { id: "o9", n: "Universal Studios Japan", jp: "ユニバーサル・スタジオ・ジャパン", z: "osaka", lat: 34.6654, lng: 135.4323, c: "divertimento", d: "Super Nintendo World, Harry Potter e altro. Valutate l'Express Pass e l'ingresso a orario per Nintendo World. Il 4 marzo sono chiuse Hollywood Dream The Backdrop, Jaws, Sesame Street 4-D e Shrek.", dur: "tutto il giorno", pren: true, eur: 70 },
  { id: "o10", n: "Abeno Harukas", jp: "あべのハルカス", z: "osaka", lat: 34.6459, lng: 135.5138, c: "vista", d: "Il grattacielo più alto di Osaka, con l'osservatorio Harukas 300. Ingresso 2.200 ¥, 1.980 ¥ online in anticipo.", note: "osservatorio gratuito al 16° piano", pren: true, eur: 13 },
  { id: "o11", n: "Tempio Hōzen-ji", jp: "法善寺", z: "osaka", lat: 34.6683, lng: 135.5030, c: "tempio", d: "Piccolo tempio in un vicolo, con la statua di Fudō Myōō ricoperta di muschio. Si bagna con l'acqua per esprimere un desiderio." },
  { id: "o12", n: "Namba Yasaka Jinja", jp: "難波八阪神社", z: "osaka", lat: 34.6614, lng: 135.4973, c: "santuario", d: "Il santuario con il palco a forma di gigantesca testa di leone." },
  { id: "o13", n: "Mercato Kuromon", jp: "黒門市場", z: "osaka", lat: 34.6654, lng: 135.5066, c: "cibo", d: "Mercato coperto con street food, pesce fresco, wagyu e frutta." },
  { id: "o14", n: "Nijigen no Mori – Naruto & Boruto", jp: "ニジゲンノモリ NARUTO&BORUTO 忍里", z: "osaka", lat: 34.5446, lng: 134.9156, c: "divertimento", d: "Parco a tema Naruto sull'isola di Awaji: percorsi ninja e attrazioni.", pren: true },
  { id: "o15", n: "Acquario Kaiyūkan", jp: "海遊館", z: "osaka", lat: 34.6545, lng: 135.4290, c: "museo", d: "Uno degli acquari più grandi del mondo, con lo squalo balena." },
  { id: "o16", n: "Round1 Stadium Sennichimae", jp: "ラウンドワンスタジアム 千日前店", z: "osaka", lat: 34.6662, lng: 135.5040, c: "divertimento", d: "Bowling, karaoke, sala giochi e Spo-Cha a Namba." },
  { id: "o17", n: "Namba Parks", jp: "なんばパークス", z: "osaka", lat: 34.6617, lng: 135.5022, c: "shopping", d: "Centro commerciale con il giardino pensile a terrazze." },
  { id: "o18", n: "Pokémon Center Osaka DX", jp: "ポケモンセンターオーサカDX", z: "osaka", lat: 34.6744, lng: 135.5016, c: "shopping", d: "Il Pokémon Center più grande, con il Pokémon Café (si prenota)." },
  { id: "o19", n: "Insegna Glico", jp: "グリコサイン", z: "osaka", lat: 34.6688, lng: 135.5010, c: "quartiere", d: "L'omino Glico che corre, dal 1935, visto dal ponte Ebisubashi. Spento il 30 novembre 2026 e coperto per lavori: quello nuovo arriva nella primavera 2027, senza una data precisa. A inizio marzo potreste non vederlo." },
  { id: "o20", n: "Donguri Kyōwakoku (Ghibli Store)", jp: "どんぐり共和国", z: "osaka", lat: 34.6745, lng: 135.5015, c: "shopping", d: "La catena ufficiale di negozi Studio Ghibli. Ce ne sono diversi in città." },
  { id: "o21", n: "Parco Nakanoshima", jp: "中之島公園", z: "osaka", lat: 34.6927, lng: 135.5070, c: "parco", d: "Il primo parco pubblico di Osaka (1891), su un'isola fluviale con roseto e biblioteca." },
  { id: "o22", n: "Cascata di Minoh", jp: "箕面大滝", z: "osaka", lat: 34.8618, lng: 135.4721, c: "natura", d: "Cascata di 33 m in fondo alla passeggiata nel parco di Minoh." },
  { id: "o23", n: "Museum Meiji-Mura", jp: "博物館明治村", z: "osaka", lat: 35.3366, lng: 136.9861, c: "museo", d: "Museo all'aperto di edifici storici, inclusa la hall dell'Imperial Hotel di Frank Lloyd Wright. È a Inuyama, vicino a Nagoya." },
  { id: "a7", n: "Meitokuan (ryokan a Minoh)", jp: "こもれびの宿 明徳庵", z: "osaka", lat: 34.8400, lng: 135.4715, c: "esperienza", d: "Piccolo ryokan di 3 camere nel parco di Minoh, sulla strada per la cascata. Cerimonia del tè, kimono, bonsai ed escursioni guidate. A circa 40 min di treno dal centro di Osaka.", note: "posizione approssimativa (Minoh 2-27)" },

  // ——— NARA ———
  { id: "n1", n: "Parco di Nara", jp: "奈良公園", z: "nara", lat: 34.6851, lng: 135.8430, c: "parco", d: "Il parco dei cervi che fanno l'inchino: comprate i shika senbei per dar loro da mangiare." },
  { id: "n2", n: "Tōdai-ji", jp: "東大寺", z: "nara", lat: 34.6890, lng: 135.8398, c: "tempio", d: "Il Grande Buddha di bronzo nella sala di legno più grande del mondo.", note: "anche visita notturna" },
  { id: "n3", n: "Santuario Kasuga Taisha", jp: "春日大社", z: "nara", lat: 34.6815, lng: 135.8484, c: "santuario", d: "Santuario vermiglio del 768 con migliaia di lanterne di pietra e bronzo.", pren: true, eur: 4 },
  { id: "n4", n: "Giardino Yoshiki-en", jp: "吉城園", z: "nara", lat: 34.6862, lng: 135.8355, c: "parco", d: "Giardino giapponese classico con casa del tè, lungo un torrente." },
  { id: "n5", n: "Giardino botanico Man'yō", jp: "萬葉植物園", z: "nara", lat: 34.6818, lng: 135.8458, c: "parco", d: "Giardino dedicato alle piante citate nell'antica poesia del Man'yōshū.", chiuso: "mar", eur: 4 },
  { id: "n6", n: "Padiglione Ukimidō", jp: "浮見堂", z: "nara", lat: 34.6792, lng: 135.8400, c: "parco", d: "Gazebo sull'acqua raggiungibile con un ponticello. Le barchette si noleggiano solo da metà marzo a fine novembre: durante il viaggio sono ferme.", note: "giro in barca (non in questa stagione)" },
  { id: "n7", n: "Santuario delle coppie (Meoto Daikokusha)", jp: "夫婦大國社", z: "nara", lat: 34.6802, lng: 135.8495, c: "santuario", d: "Piccolo santuario dentro il Kasuga Taisha, dedicato alle coppie: ema a forma di cuore. Perfetto per voi quattro!" },
  { id: "n8", n: "Tsubosaka-dera", jp: "壺阪寺", z: "nara", lat: 34.4290, lng: 135.8240, c: "tempio", d: "Tempio del 717 con influenze indiane e un grande Buddha tra i ciliegi.", pren: true },
  { id: "n9", n: "Tanzan Jinja", jp: "談山神社", z: "nara", lat: 34.4644, lng: 135.8536, c: "santuario", d: "Santuario sulle colline con una rara pagoda a 13 piani." },
  { id: "n10", n: "Hōzan-ji (Ikoma Shōten)", jp: "宝山寺", z: "nara", lat: 34.6912, lng: 135.6840, c: "tempio", d: "Tempio del 1678 aggrappato alla parete del monte Ikoma, con scalinate e lanterne." },
  { id: "o3", out: true, n: "Ikoma Sanjō Yūenchi", jp: "生駒山上遊園地", z: "nara", lat: 34.6787, lng: 135.6779, c: "divertimento", d: "Chiuso per l'inverno fino a metà marzo 2027, quindi per tutto il viaggio. Luna park retrò in cima al monte Ikoma, con vista sulla piana di Osaka.", chiuso: "gio" },
  { id: "n11", n: "Santuario Uneme", jp: "采女神社", z: "nara", lat: 34.6810, lng: 135.8302, c: "santuario", d: "Il curioso santuario \"girato di spalle\" sullo stagno Sarusawa." },
  { id: "n12", n: "Collina Wakakusa", jp: "若草山", z: "nara", lat: 34.6870, lng: 135.8520, c: "natura", d: "Collina erbosa con vista su tutta Nara. D'inverno il prato è chiuso e riapre il terzo sabato di marzo: durante il viaggio si guarda solo dal basso.", chiuso: "fino al 19 marzo", chiusoFino: "2027-03-19" },

  // ——— HAKONE / FUJI ———
  { id: "h1", n: "Hakone Open-Air Museum", jp: "彫刻の森美術館", z: "fuji", lat: 35.2445, lng: 139.0505, c: "museo", d: "Parco di sculture all'aperto, padiglione Picasso e pediluvio termale. Ingresso 2.000 ¥, 1.800 ¥ online.", pren: true, eur: 12 },
  { id: "h2", n: "Ryokan Senkyoro", jp: "仙郷楼", z: "fuji", lat: 35.2639, lng: 139.0149, c: "onsen", d: "Ryokan a Sengokuhara con cena kaiseki e bagno termale.", note: "prenotato per la notte del 26 febbraio", pren: true, eur: 150 },
  { id: "h3", n: "Pagoda Chūreitō", jp: "忠霊塔", z: "fuji", lat: 35.5012, lng: 138.8016, c: "vista", d: "La cartolina del Giappone: pagoda rossa con il Fuji dietro. Ci sono 398 gradini." },
  { id: "h4", n: "Fuji-Q Highland", jp: "富士急ハイランド", z: "fuji", lat: 35.4870, lng: 138.7800, c: "divertimento", d: "Montagne russe da record e casa stregata, ai piedi del Fuji.", pren: true },
  { id: "h5", n: "Fuji-Honchō Main Street", jp: "富士吉田 本町通り", z: "fuji", lat: 35.4950, lng: 138.8040, c: "quartiere", d: "La strada di Fujiyoshida con il Fuji in fondo, famosa sui social. Attenzione al traffico mentre fate le foto." },
  { id: "h6", n: "Saiko Iyashi-no-Sato Nenba", jp: "西湖いやしの里根場", z: "fuji", lat: 35.5032, lng: 138.6613, c: "museo", d: "Villaggio tradizionale ricostruito con case dal tetto di paglia. Si possono noleggiare i kimono. Da dicembre a marzo chiude il mercoledì.", chiuso: "mer", eur: 2 },
  { id: "h7", n: "Saiko Nenba-hama", jp: "西湖 根場浜", z: "fuji", lat: 35.5005, lng: 138.67, c: "natura", d: "Riva del lago Saiko con vista sul Fuji." },
  { id: "h8", n: "Fujisan Yume no Ōhashi", jp: "富士山夢の大橋", z: "fuji", lat: 35.1614, lng: 138.6766, c: "vista", d: "Ponte stradale a Fuji City: dalla scalinata sembra di salire verso il Fuji. Restate sul marciapiede, mai in mezzo alla strada per la foto." },
  { id: "h9", n: "Momiji Tunnel", jp: "もみじ回廊", z: "fuji", lat: 35.5256, lng: 138.7624, c: "natura", d: "Galleria di aceri sul lago Kawaguchi. A febbraio è spoglia ma suggestiva." },
  { id: "h10", n: "Parco Ōishi", jp: "大石公園", z: "fuji", lat: 35.5245, lng: 138.7440, c: "parco", d: "Parco sul lago Kawaguchi con una delle viste più belle sul Fuji." },

  // ——— KANAZAWA ———
  { id: "z1", n: "Kenroku-en", jp: "兼六園", z: "kanazawa", lat: 36.5622, lng: 136.6625, c: "parco", d: "Uno dei 3 giardini perfetti del Giappone. D'inverno ci sono i yukitsuri, le corde che proteggono i pini dalla neve.", eur: 2 },
  { id: "z2", n: "Higashi Chaya", jp: "ひがし茶屋街", z: "kanazawa", lat: 36.5724, lng: 136.6666, c: "quartiere", d: "Quartiere di case da tè dove si esibiscono le geisha. Assaggiate il gelato con foglia d'oro." },
  { id: "z3", n: "Castello di Kanazawa", jp: "金沢城", z: "kanazawa", lat: 36.5650, lng: 136.6590, c: "castello", d: "Castello ricostruito del XVI secolo con un grande parco, accanto al Kenroku-en.", eur: 2 },
  { id: "z4", n: "Nagamachi (samurai)", jp: "長町武家屋敷跡", z: "kanazawa", lat: 36.5627, lng: 136.6500, c: "quartiere", d: "Vicoli acciottolati con le antiche case dei samurai." },

  // ——— ALTRE LOCALITÀ ———
  { id: "a1", n: "Shirakawa-gō", jp: "白川郷", z: "altre", lat: 36.2574, lng: 136.9061, c: "quartiere", d: "Villaggio UNESCO di case gasshō-zukuri, coi tetti di paglia a mani giunte. Sotto la neve è magico." },
  { id: "a2", n: "Takayama", jp: "高山", z: "altre", lat: 36.1408, lng: 137.2522, c: "quartiere", d: "Città di montagna con il centro storico Sanmachi di case di legno, sake e manzo di Hida." },
  { id: "a3", n: "Ghibli Park", jp: "ジブリパーク", z: "altre", lat: 35.1747, lng: 137.0890, c: "divertimento", d: "Il parco Ghibli a Nagakute, vicino a Nagoya. Biglietti a data fissa, in vendita mesi prima. Durante il viaggio è chiuso mercoledì 24 febbraio e martedì 2 marzo; martedì 23 febbraio, festa nazionale, è aperto.", pren: true, chiuso: "mar", apertoIl: ["2027-02-23"], chiusoIl: ["2027-02-24"] },
  { id: "a4", n: "Stagno di Monet", jp: "モネの池", z: "altre", lat: 35.6518, lng: 136.8214, c: "natura", d: "Laghetto limpidissimo con carpe koi a Seki (Gifu), simile ai quadri di Monet. D'inverno le ninfee non ci sono." },
  { id: "a5", n: "Oku-no-in (Kōyasan)", jp: "高野山 奥之院", z: "altre", lat: 34.2130, lng: 135.6050, c: "tempio", d: "Il cimitero-foresta più suggestivo del Giappone, con il mausoleo di Kōbō Daishi. Ci si può dormire in un tempio." },
  { id: "a6", n: "Minakami", jp: "みなかみ", z: "altre", lat: 36.7786, lng: 138.969, c: "onsen", d: "Cittadina termale di montagna nella prefettura di Gunma." },
  { id: "a8", n: "Castello di Gifu", jp: "岐阜城", z: "altre", lat: 35.4340, lng: 136.7820, c: "castello", d: "Castello a 4 piani sul monte Kinka. Si sale con la funivia.", note: "⚠️ chiuso per lavori antisismici dal 19 maggio 2026 a fine ottobre 2027 circa: la funivia e la vista dal monte Kinka restano aperte" },
  { id: "a9", n: "Shōbō-ji (Grande Buddha di Gifu)", jp: "正法寺 岐阜大仏", z: "altre", lat: 35.4300, lng: 136.7720, c: "tempio", d: "Grande Buddha del 1832 fatto di vimini, carta e lacca." },
  { id: "a10", n: "Kawaramachi (Gifu)", jp: "川原町", z: "altre", lat: 35.4335, lng: 136.7750, c: "quartiere", d: "Stradina storica di case di legno lungo il fiume Nagara." },

  // ——— SCARTATI ———
  { id: "x1", out: true, n: "MAGNET by SHIBUYA109", jp: "MAGNET by SHIBUYA109", z: "tokyo", lat: 35.6598, lng: 139.7006, c: "vista", d: "Centro commerciale con terrazza che dà sullo Scramble Crossing.", eur: 11 },
  { id: "x2", out: true, n: "Ginza", jp: "銀座", z: "tokyo", lat: 35.6717, lng: 139.7650, c: "quartiere", d: "Lo shopping di lusso. Nel weekend Chuo-dori diventa pedonale." },
  { id: "x3", out: true, n: "Harajuku", jp: "原宿", z: "tokyo", lat: 35.6702, lng: 139.7027, c: "quartiere", d: "Takeshita-dori, moda giovane, crêpes e cosplay." },
  { id: "x4", out: true, n: "Ebisu", jp: "恵比寿", z: "tokyo", lat: 35.6467, lng: 139.7101, c: "quartiere", d: "Quartiere elegante con buoni ristoranti e l'Ebisu Yokocho." },
  { id: "x5", out: true, n: "Parco Momijiyama", jp: "紅葉山公園", z: "tokyo", lat: 35.7060, lng: 139.6650, c: "parco", d: "Parco cittadino con una locomotiva a vapore esposta." },
  { id: "x6", out: true, n: "Tokyo Skytree", jp: "東京スカイツリー", z: "tokyo", lat: 35.7101, lng: 139.8107, c: "vista", d: "La torre più alta del Giappone, con osservatori a 350 e 450 m.", pren: true, eur: 18 },
  { id: "x7", out: true, n: "HANA·BIYORI", jp: "HANA・BIYORI", z: "tokyo", lat: 35.6267, lng: 139.5180, c: "parco", d: "Serra-giardino con fiori e proiezioni digitali, a Yomiuriland.", eur: 5 },
  { id: "x8", out: true, n: "TAITO Station", jp: "タイトーステーション", z: "tokyo", lat: 35.6982, lng: 139.7731, c: "divertimento", d: "Catena di sale giochi." },
  { id: "x9", out: true, n: "Nishihara", jp: "西原", z: "tokyo", lat: 35.6780, lng: 139.6760, c: "quartiere", d: "Quartiere residenziale di Shibuya." },
  { id: "x10", out: true, n: "Shimokitazawa", jp: "下北沢", z: "tokyo", lat: 35.6614, lng: 139.6680, c: "quartiere", d: "Vintage, vinili, caffè e teatrini: l'anima hipster di Tokyo." },
  { id: "x11", out: true, n: "Kichijōji", jp: "吉祥寺", z: "tokyo", lat: 35.7030, lng: 139.5795, c: "quartiere", d: "Quartiere vivace con il parco Inokashira (e il Museo Ghibli vicino)." },
  { id: "x12", out: true, n: "Harmonica Yokochō", jp: "ハモニカ横丁", z: "tokyo", lat: 35.7035, lng: 139.5800, c: "cibo", d: "Vicoli di minuscoli bar e izakaya a Kichijōji." },
  { id: "x13", out: true, n: "Jinbōchō", jp: "神保町", z: "tokyo", lat: 35.6960, lng: 139.7577, c: "quartiere", d: "Il quartiere delle librerie e degli antiquari." },
  { id: "x14", out: true, n: "Hozugawa River Boat", jp: "保津川下り", z: "kyoto", lat: 35.0170, lng: 135.5870, c: "natura", d: "Discesa in barca tra rapide e gole fino ad Arashiyama.", pren: true },
  { id: "x15", out: true, n: "Ōhara", jp: "大原", z: "kyoto", lat: 35.1190, lng: 135.8340, c: "natura", d: "Valle rurale a nord di Kyoto, con il tempio Sanzen-in." },
  { id: "x16", out: true, n: "Hirakata Park", jp: "ひらかたパーク", z: "osaka", lat: 34.8090, lng: 135.6400, c: "divertimento", d: "Parco divertimenti storico tra Osaka e Kyoto.", pren: true, chiuso: "gio" },
  { id: "x17", out: true, n: "Grande santuario Sumiyoshi", jp: "住吉大社", z: "osaka", lat: 34.6125, lng: 135.4930, c: "santuario", d: "Santuario antichissimo con il celebre ponte ad arco rosso." },
  { id: "x18", out: true, n: "Okunoin Nōkotsu-dō", jp: "奥之院 納骨堂", z: "altre", lat: 34.2135, lng: 135.6085, c: "tempio", d: "Columbario a Kōyasan." },
  { id: "x19", out: true, n: "Tempozan Park", jp: "天保山公園", z: "osaka", lat: 34.6560, lng: 135.4300, c: "parco", d: "Parchetto sul porto vicino al Kaiyūkan." },
  { id: "x20", out: true, n: "teamLab Botanical Garden Osaka", jp: "チームラボ ボタニカルガーデン 大阪", z: "osaka", lat: 34.6115, lng: 135.5175, c: "museo", d: "Arte digitale all'aperto, di sera, nel giardino botanico di Nagai." },
  { id: "x21", out: true, n: "Harvest Hill", jp: "ハーベストの丘", z: "osaka", lat: 34.4547, lng: 135.5125, c: "parco", d: "Fattoria-parco con animali e attività.", pren: true },
  { id: "x22", out: true, n: "Parco Hattori Ryokuchi", jp: "服部緑地", z: "osaka", lat: 34.7780, lng: 135.4790, c: "parco", d: "Parco con museo delle case rurali giapponesi." },
  { id: "x23", out: true, n: "Expo '70 Park", jp: "万博記念公園", z: "osaka", lat: 34.8094, lng: 135.5325, c: "parco", d: "Il parco dell'Expo 1970 con la Torre del Sole.", chiuso: "mer", pren: true },
  { id: "x24", out: true, n: "Spaworld", jp: "スパワールド", z: "osaka", lat: 34.6490, lng: 135.5050, c: "onsen", d: "Mega-spa a tema mondiale a Shinsekai.", pren: true },
  { id: "x25", out: true, n: "Murō Art Forest", jp: "室生山上公園芸術の森", z: "nara", lat: 34.5340, lng: 136.0300, c: "parco", d: "Parco di land art.", chiuso: "mar" },
  { id: "x26", out: true, n: "Lago Ashi", jp: "芦ノ湖", z: "fuji", lat: 35.2145, lng: 139.002, c: "natura", d: "Crociera sul lago di Hakone sul galeone pirata.", note: "crociera", eur: 12, pren: true },
  { id: "x27", out: true, n: "Cascate Shiraito", jp: "白糸の滝", z: "fuji", lat: 35.3126, lng: 138.5870, c: "natura", d: "Cascate a velo larghe 150 m.", eur: 3 },
  { id: "x28", out: true, n: "Lago Yamanaka", jp: "山中湖", z: "fuji", lat: 35.4170, lng: 138.8750, c: "natura", d: "Il più grande dei 5 laghi del Fuji." },
  { id: "x29", out: true, n: "Odawara", jp: "小田原", z: "fuji", lat: 35.2510, lng: 139.1540, c: "castello", d: "Città con castello, porta d'ingresso a Hakone." },
  { id: "x30", out: true, n: "Castello di Himeji", jp: "姫路城", z: "altre", lat: 34.8394, lng: 134.6939, c: "castello", d: "Il castello originale più bello del Giappone: l'Airone Bianco.", pren: true },
  { id: "x31", out: true, n: "Valle di Kiso", jp: "木曽路", z: "altre", lat: 35.8400, lng: 137.6900, c: "natura", d: "La valle della vecchia via Nakasendō." },
  { id: "x32", out: true, n: "Tsumago-juku", jp: "妻籠宿", z: "altre", lat: 35.5770, lng: 137.5960, c: "quartiere", d: "Villaggio di posta di epoca Edo perfettamente conservato." },
  { id: "x33", out: true, n: "Daichi-ji", jp: "大池寺", z: "altre", lat: 34.9832, lng: 136.1719, c: "tempio", d: "Tempio a Kōka (Shiga) con il giardino di azalee potate a forma di nave." },
  { id: "x34", out: true, n: "Dorogawa Onsen", jp: "洞川温泉", z: "altre", lat: 34.2600, lng: 135.8800, c: "onsen", d: "Villaggio termale di montagna con lanterne." },
  { id: "x35", out: true, n: "Shinra Yōrō Valley", jp: "森羅 養老渓谷", z: "altre", lat: 35.2600, lng: 140.1500, c: "onsen", d: "Ryokan con onsen nella valle di Yōrō (Chiba)." },
  { id: "x36", out: true, n: "Kashima Jingū", jp: "鹿島神宮", z: "altre", lat: 35.9690, lng: 140.6310, c: "santuario", d: "Santuario storico con parco dei cervi." },
];

// Quando prenotare (ricerca di ottobre 2026, da ricontrollare sui siti ufficiali).
// da = quando aprono le vendite / da quando muoversi, entro = ultimo giorno utile prima di rischiare il tutto esaurito
// (date italiane; le vendite giapponesi alle 14:00 JST = 6:00 in Italia d'inverno). come = cosa fare
// prima = le vendite aprono N giorni prima della visita: da ed entro si spostano con il giorno in programma
// mesi = aprono lo stesso giorno N mesi prima (primo: il 1° del mese; ieri: in Italia è ancora il giorno prima), giorni = da "da" a "entro"
// ora = a che ora italiana aprono il giorno "da" (se si sa): il servizio notifiche avvisa la sera prima e un'ora prima
// entroOra = a che ora italiana chiudono il giorno "entro" (se si sa)
// fare: cosa da fare, non un posto da prenotare (scaduta, niente «controllate se c'è ancora posto»)
// cassa: si compra anche all'ingresso, quindi niente promemoria di prenotazione (l'app lo mostra comunque)
window.PRENOTA = {
  h2:  { da: "2026-11-10", entro: "2026-11-30", come: "Già prenotato: Ryokan Senkyoro a Sengokuhara, notte di venerdì 26 febbraio, 4 persone con cena kaiseki. Check-in dalle 15:00 alle 18:00 (con la cena l'ultimo check-in è alle 18): da Kawaguchiko si cambia bus a Gotemba e servono 2-2,5 ore. Segnatelo come prenotato" },
  "treno-kyoto": { da: "2027-01-27", ora: "02:00", entro: "2027-02-20", mesi: 1, giorni: 24, come: "Shinkansen Hikari Odawara → Kyoto di sabato 27 febbraio, 4 posti vicini. Da Odawara l'Hikari passa ogni 2 ore (nel weekend alle 12:07 e alle 14:07; alle 14:30 non c'è): controllate l'orario su SmartEX. I posti si aprono 1 mese prima alle 10:00 giapponesi (2:00 italiane). Con valigie grandi (oltre 160 cm sommando i lati) va prenotato il posto con spazio bagagli" },
  "rapit": { da: "2027-02-07", entro: "2027-03-05", come: "Il Rapi:t delle 6:00 da Namba per il volo delle 9:00 (di domenica c'è): posto riservato, si compra da 1 mese prima e almeno il giorno prima (sito Nankai o in stazione). Va bene se l'hotel di Osaka è vicino a Namba; da Umeda conviene l'Haruka o il bus per l'aeroporto" },
  "bus-fuji": { da: "2027-01-26", entro: "2027-02-05", mesi: 1, giorni: 10, come: "Bus dal Busta Shinjuku per Kawaguchiko, venerdì 26 febbraio, 4 posti. Alle 7:00 esatte non c'è più: nell'orario di ottobre 2026 ci sono le 6:55 e le 7:05, del Fujikyū (arrivo 8:30 e 8:40). Dal 1° ottobre 2026 quelle del Fujikyū si prenotano su FUJIYAMA CONNECT, quelle del Keio (es. 7:35) su highwaybus.com. Si apre lo stesso giorno di 1 mese prima: prenotate subito e ricontrollate l'orario di febbraio" },
  k17: { da: "2026-12-01", entro: "2026-12-31", entroOra: "15:59", come: "Lotteria sul sito Nintendo (serve un Nintendo Account e una carta con 3D Secure): per le visite di marzo iscrizioni dal 1° dicembre fino alle 15:59 italiane del 31 (23:59 giapponesi), esito il 1° gennaio, pagamento entro il 7 gennaio alle 15:59 italiane. Chiuso il martedì: mercoledì 3 marzo, il giorno di Uji, è aperto" },
  a3:  { da: "2026-12-10", ora: "06:00", entro: "2026-12-10", come: "In vendita il 10 del mese alle 14:00 giapponesi (6:00 in Italia) per le visite di due mesi dopo: 10 dicembre per febbraio, 10 gennaio per marzo. Finiscono in poche ore, quindi va comprato il giorno stesso" },
  k13: { da: "2026-10-31", ora: "21:00", entro: "2026-11-14", mesi: 3, primo: true, ieri: true, giorni: 14, come: "Visita guidata gratuita, solo su prenotazione dal sito dell'Agenzia della Casa Imperiale (sankan.kunaicho.go.jp). Si apre il 1° del mese 3 mesi prima, alle 5:00 giapponesi (21:00 italiane del giorno prima): per febbraio dal 1° novembre, per marzo dal 30 novembre alle 21. Solo maggiorenni, al massimo 4 per domanda, chiuso il lunedì. Ci sono anche 50 biglietti del giorno, dalle 8:40 sul posto. Il giorno dell'arrivo da Hakone, con le valigie, è difficile arrivare in tempo" },
  t26: { da: "2026-11-21", entro: "2026-12-20", come: "Solo online, con orario d'ingresso, non rimborsabile. Weekend e festivi finiscono 1-3 mesi prima: martedì 23 febbraio è festa nazionale in Giappone (compleanno dell'Imperatore), quindi controllate subito sul sito" },
  t2:  { da: "2026-12-24", ora: "06:00", entro: "2026-12-31", mesi: 2, giorni: 7, come: "Biglietti a data fissa, in vendita alle 14:00 giapponesi (6:00 italiane) dello stesso giorno di 2 mesi prima. Non si comprano all'ingresso: prendeteli appena si apre la vostra data. Compratene 4 insieme con un solo account MyDisney sul sito o nell'app ufficiale: così sono già tutti sullo stesso account per fare il gruppo. Se il sito rifiuta la carta europea, prendeteli da un rivenditore autorizzato (es. Klook) e poi scansionate i 4 QR nell'app. Non sono rimborsabili, ma la data si sposta online gratis (il parco no)" },
  "disney-orari": { da: "2027-01-08", entro: "2027-01-15", fare: true, come: "Verso l'8 gennaio esce il calendario ufficiale con gli orari di tutti gli spettacoli di febbraio, compreso Believe! Sea of Dreams: guardatelo per organizzare la serata a DisneySea" },
  "disney-ristorante": { da: "2027-01-24", ora: "02:00", entro: "2027-01-24", mesi: 1, come: "Solo se volete un ristorante con servizio al tavolo (Magellan's, Ristorante di Canaletto, S.S. Columbia Dining Room, The Teddy Roosevelt Lounge, Horizon Bay): il Priority Seating è gratis e apre 1 mese esatto prima alle 10:00 giapponesi, cioè alle 2:00 di notte italiane. Se resta posto si prenota fino alle 20:59 giapponesi del giorno prima (12:59 italiane). Se mangiate nei ristoranti veloci (es. quelli di Fantasy Springs) con il Mobile Order potete saltarlo e segnarlo come fatto" },
  "disney-gruppo": { da: "2027-02-22", entro: "2027-02-23", prima: 2, fare: true, come: "Entro la sera prima: nell'app Tokyo Disney Resort controllate che i 4 biglietti siano nello stesso gruppo e salvate la carta di credito, così appena entrati pagate i Disney Premier Access (DPA) in un attimo" },
  o9:  { da: "2027-01-01", entro: "2027-01-06", come: "Per giovedì 4 marzo. Biglietto ed Express Pass con Super Nintendo World escono circa 2 mesi prima (il giorno esatto varia): controllate dal 1° gennaio e comprate appena c'è la vostra data, l'Express Pass finisce. Quel giorno sono chiuse Hollywood Dream The Backdrop, Jaws, Sesame Street 4-D e Shrek: controllate che non siano nell'Express Pass" },
  t24: { da: "2026-12-01", entro: "2026-12-15", mesi: 2, primo: true, giorni: 14, come: "Le date escono il 1° del mese, circa 2 mesi prima: il 1° dicembre per febbraio, il 1° gennaio per marzo. I weekend finiscono anche in pochi minuti" },
  t25: { da: "2026-12-01", entro: "2026-12-15", mesi: 2, primo: true, giorni: 14, come: "Escono intorno al 1° del mese, 2 mesi prima (il 1° dicembre per febbraio), sul sito teamLab. Martedì 23 febbraio è festa nazionale in Giappone (compleanno dell'Imperatore): i posti finiscono come nel weekend; su Klook a volte restano posti" },
  t28: { da: "2027-02-10", ora: "16:00", entro: "2027-02-10", prima: 15, come: "Si apre 14 giorni prima a mezzanotte giapponese, cioè alle 16:00 italiane del giorno prima: siate puntuali, l'orario del tramonto finisce in pochi minuti. Dal 19 novembre 2026 all'ingresso serve il passaporto originale di ognuno, con i dati uguali alla prenotazione" },
  t31: { da: "2027-01-20", entro: "2027-02-07", come: "Laboratorio a orari fissi con pochi posti: 2-3 settimane prima" },
  t20: { da: "2027-01-25", entro: "2027-02-14", come: "Biglietto a orario online, 1-2 settimane prima (nei weekend prima)" },
  o14: { da: "2027-02-01", entro: "2027-02-25", cassa: true, come: "Online sul sito del parco, qualche giorno prima. Si vende anche sul posto se non è esaurito. È sull'isola di Awaji, 1h15-1h30 da Osaka: senza auto prenotate anche il bus da Osaka o Kobe, ritorno compreso (le ultime corse partono presto)" },
  h4:  { da: "2027-02-01", entro: "2027-02-25", cassa: true, come: "Pass giornaliero online qualche giorno prima, oppure in cassa" },
  v8:  { da: "2027-02-01", entro: "2027-02-25", cassa: true, come: "Online o in cassa, raramente esaurito (chiuso martedì e mercoledì)" },
  t33: { da: "2027-02-01", entro: "2027-02-20", come: "Il Main Deck (150 m) si compra in cassa; il Top Deck Tour (250 m) è a orario: prenotatelo online qualche giorno prima, soprattutto di festa o al tramonto" },
  o1:  { da: "2027-02-01", entro: "2027-02-28", cassa: true, come: "In cassa o online qualche giorno prima" },
  o10: { da: "2027-02-01", entro: "2027-02-28", cassa: true, come: "In cassa o online qualche giorno prima (l'osservatorio al 16° piano è gratis)" },
  o6:  { da: "2027-02-01", entro: "2027-02-28", cassa: true, come: "Online per saltare la fila alla cassa, anche il giorno stesso" },
  h1:  { da: "2027-02-01", entro: "2027-02-25", cassa: true, come: "In cassa o online qualche giorno prima" },
  n3:  { da: "2027-02-01", entro: "2027-03-01", cassa: true, come: "Ingresso al santuario interno in cassa" },
  n8:  { da: "2027-02-01", entro: "2027-03-01", cassa: true, come: "Ingresso in cassa" },
  v5:  { da: "2027-02-01", entro: "2027-02-25", cassa: true, come: "Ingresso in cassa" },
  t3:  { da: "2027-02-01", entro: "2027-02-20", cassa: true, come: "In cassa; nei weekend conviene il biglietto online qualche giorno prima" },
  t15: { da: "2027-02-01", entro: "2027-02-20", cassa: true, come: "Online o in cassa, anche il giorno stesso (chiuso il lunedì)" },
};

// Cose da prenotare che non sono luoghi (bus, treni…): compaiono nella lista "Da prenotare" con i biglietti.
// giorno = quando si usa, link = dove si prenota
// luogo: il giorno è quello in cui il luogo è in programma (si sposta con lui); "giorno" vale se non è in programma
window.DA_PRENOTARE = [
  { id: "bus-fuji", n: "Bus Shinjuku → Kawaguchiko, 6:55 o 7:05", z: "fuji", giorno: "2027-02-26", link: "https://www.fujiyamaconnect.jp/bus/product/bus/" },
  { id: "treno-kyoto", n: "Shinkansen Odawara → Kyoto, Hikari 12:07 o 14:07", z: "fuji", giorno: "2027-02-27", link: "https://smart-ex.jp/en/" },
  { id: "rapit", n: "Rapi:t Namba → aeroporto Kansai, ore 6:00", z: "osaka", giorno: "2027-03-07" },
  { id: "disney-orari", n: "DisneySea: orari degli spettacoli di febbraio", z: "tokyo", luogo: "t2", giorno: "2027-02-24", link: "https://www.tokyodisneyresort.jp/en/" },
  { id: "disney-ristorante", n: "DisneySea: Priority Seating al ristorante (facoltativo)", z: "tokyo", luogo: "t2", giorno: "2027-02-24", link: "https://reserve.tokyodisneyresort.jp/" },
  { id: "disney-gruppo", n: "DisneySea: biglietti nel gruppo dell'app e carta per i DPA", z: "tokyo", luogo: "t2", giorno: "2027-02-24", link: "https://www.tokyodisneyresort.jp/en/" },
];

// Il programma lo costruite voi: si parte con tutti i giorni vuoti.
window.BOZZA = {};

// Sincronizzazione del programma tra i 4 telefoni (Firebase Firestore).
// Lasciare null finché non è configurato: l'app funziona lo stesso (salvataggio locale + link di condivisione).
window.FIREBASE = {
  apiKey: "AIzaSyCAYgFLGGMTPXWW8w8UTTvJggeH15GnhKU",
  authDomain: "viaggio-in-giappone-da22c.firebaseapp.com",
  projectId: "viaggio-in-giappone-da22c",
  storageBucket: "viaggio-in-giappone-da22c.firebasestorage.app",
  messagingSenderId: "471616366612",
  appId: "1:471616366612:web:c20c574aac4f86e72c1f01",
};

// Budget Tokyo (21–25/2/2027), stima a persona di attrazioni e spostamenti (verifica Google, 27/11/2026, 1 € = 174,5 ¥).
// Valori in yen: [min, max]. Le altre città si aggiungono man mano.
window.BUDGET_TOKYO = {
  cambio: 174.5,
  attrazioni: [
    ["2027-02-23", "Shinjuku Gyoen", [500, 500]],
    ["2027-02-23", "Warner Bros. Studio Tour – Harry Potter", [6600, 7300], "festivo: preventivare 7.300 ¥"],
    ["2027-02-23", "teamLab Borderless", [4400, 5800], "prezzo dinamico, nei festivi 5.800 ¥"],
    ["2027-02-24", "Tokyo DisneySea (1-Day Passport)", [9900, 9900]],
    ["2027-02-25", "Kamakura: Grande Buddha (Kotoku-in)", [300, 350], "+50 ¥ per entrare nella statua"],
    ["2027-02-25", "Kamakura: Hase-dera", [400, 400]],
    ["2027-02-25", "Shibuya Sky (tramonto)", [3400, 3400], "online, dalle 15:00"],
  ],
  spostamenti: [
    ["2027-02-21", "Kabukicho, Golden Gai: a piedi", [0, 0]],
    ["2027-02-22", "Asakusa, Ueno, Akihabara", [775, 865]],
    ["2027-02-23", "Harajuku, Toshimaen, Azabudai, Tokyo Tower", [1090, 1550]],
    ["2027-02-24", "DisneySea (JR A/R + monorotaia)", [1480, 1560]],
    ["2027-02-25", "Kamakura (JR + Enoden) e Shibuya", [2385, 2775]],
  ],
  extra: [
    ["Tokyo Tower, Main Deck 150 m", [1500, 1500]],
    ["1–2 Disney Premier Access", [1500, 4000]],
  ],
  trasferimenti: [
    ["Narita → Shin-Okubo (Skyliner + JR)", [2520, 2790], "N'EX diretto: 3.330 ¥"],
    ["Bus Shinjuku → Kawaguchiko (26/2, verso le 7:00)", [2000, 2000], "tariffa web; 2.200 ¥ in biglietteria"],
  ],
};
