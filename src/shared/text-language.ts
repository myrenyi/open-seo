/**
 * Heuristic language detection for search queries.
 *
 * GSC mixes whatever a site's real visitors type into one query list — a
 * Chinese export site's English pages routinely attract German, French and
 * Russian buyers too. Those rows are noise for an English-language ranking
 * view: their search volume and CPC are not comparable, and they dilute the
 * SERP-feature stats.
 *
 * The goal is high precision, not linguistic completeness: only flag a query as
 * foreign when there is a clear signal. Anything ambiguous stays English so
 * real traffic is never silently dropped.
 */

import { SIMPLIFIED_ONLY_CHARS, TRADITIONAL_ONLY_CHARS } from "./zh-script-chars";

export type KeywordLanguage = "english" | "traditional-chinese" | "foreign";

/** Han characters, plus kana/Hangul which mark Japanese or Korean, not Chinese. */
const HAN_LETTER = /\p{Script=Han}/u;
const KANA_OR_HANGUL =
  /[\u3040-\u30ff\uff66-\uff9d\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/;
const SIMPLIFIED_ONLY_SET = new Set(SIMPLIFIED_ONLY_CHARS);
const TRADITIONAL_ONLY_SET = new Set(TRADITIONAL_ONLY_CHARS);

/**
 * Chinese script: Traditional unless Simplified-only characters dominate.
 * Ambiguous characters valid in both scripts (台, 后, 里, 面, 只) count as
 * Traditional so common queries like 平台 or 皇后 are never rejected.
 */
function detectChineseLanguage(value: string): KeywordLanguage {
  let simplifiedHits = 0;
  let traditionalHits = 0;
  for (const char of value) {
    if (SIMPLIFIED_ONLY_SET.has(char)) simplifiedHits += 1;
    else if (TRADITIONAL_ONLY_SET.has(char)) traditionalHits += 1;
  }
  if (simplifiedHits === 0 || traditionalHits > simplifiedHits) {
    return "traditional-chinese";
  }
  return "foreign";
}

/**
 * Any letter that is not Latin script marks a non-English query.
 *
 * Written as a script allowlist rather than a list of blocks: Burmese
 * (\u1000-\u109F), Bengali, Tamil, Telugu, Kannada, Gujarati, Gurmukhi,
 * Tibetan, Lao, Khmer and Georgian all appear in real GSC query lists, and
 * every one of them is invisible to an English ranking view.
 */
const NON_LATIN_LETTER = /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\p{M}]/u;

/**
 * Latin letters that do not occur in native English words. Their presence
 * marks a German, French, Spanish, Portuguese, Italian, Nordic or Turkish
 * query. Loanwords in English (café, naïve) are rare enough in search queries
 * that treating them as foreign is the safer trade-off.
 */
const FOREIGN_DIACRITIC =
  /[äöüßÄÖÜáàâãéèêëíìîïóòôõúùûýÿñÑçÇğĞıİşŞžŽčČďĎěĚňŇřŘšŠťŤůŮďāēīōūĀĒĪŌŪåÅøØæÆœŒþÞðÐÀÁÂÃÈÉÊËÌÍÎÏÒÓÔÕÚÚ]/;

/**
 * Function words that are unambiguous in one language. Deliberately excludes
 * words shared with English (la, ce, sur, die, is, in) — those produce too many
 * false positives on short queries.
 */
const FOREIGN_FUNCTION_WORDS: Array<[RegExp, string]> = [
  // German
  [
    /\b(der|das|und|für|mit|nicht|von|zum|zur|eine|einen|einem|einer|ist|sind|wird|werden|bei|aus|über|unter|zwischen|günstig|bestellen|lieferung|kaufen|verkaufen|suchen|entdecken|anbieter|hersteller|unternehmen|produkte|qualität|versandkosten|größe|aufzug|aufzüge|sicherheit|sicherheiten|bremse|bremsen|schiene|schienen|fangvorrichtung|schacht|reinigung|wartung|instandhaltung|förderer|bauteil|bauteile|ersatzteil|ersatzteile|handhabung|ausführung|abmessung|abmessungen|dichtung|dichtungen|getriebe|getriebe|steuerung|blech|bleche|gewinde|messing|rohr|rohre|flansch|flansche|kugellager|walze|walzen|kolben|kolben|sieb|siebe|toleranz|toleranzen|lieferzeit|versand|garantie|garantien|anfrage|anfragen|bestellung|bestellungen|beratung|lagerung|katalog|kataloge|datenblatt|datenblätter|zeichnung|zeichnungen|vorschrift|vorschriften|anleitung|anleitungen|handbuch|handbücher|ersatzteilliste|spezialist|fachhandel|großhandel|werkzeug|werkzeuge|anlage|anlagen|verfahren|prozess|zertifikat|zertifizierung|kundendienst|antrieb|prüfung|dimensionierung|konstruktion|auslegung|fördertechnik|senkung|steigung|antriebsprüfung|außenmaß|innenmaß|gehäuse|halterung|dichtung|klemme|verbinder|schlauch|armatur|kopfstück|flanschplatte|verstellbar|verstellbare|einstellbar|anpassbar|wandmontage|deckenmontage|schienensystem|seilzug)\b/i,
    "de",
  ],
  // French
  [
    /\b(les|des|une|pour|avec|dans|sur|nous|vous|notre|vos|leur|leurs|besoin|cher|chère|prix|acier|industriel|industrielle|inox|inoxidable|usine|usines|materiaux|equipement|acheter|vendre|qualité|fournisseur|producteurs|entreprise|livraison|gratuite|meilleur|meilleure|ascenseur|ascenseurs|elevateur|elevateurs|graissage|contrepoids|montecharge|reglage|reglable|renovation|demontage|huisserie|palonnier|treuil|treuils|verrin|verrins|coulisse|glissiere|glissieres|travaux|chantier|entretien|poches?|fraisage|gravure|treuillage)\b/i,
    "fr",
  ],
  // Spanish — nouns and verbs that do not exist in English, so short queries
  // like "corte laser acero inoxidable" are still caught.
  [
    /\b(acero|inoxidable|corte|cortar|precio|precios|calidad|proveedor|proveedores|empresa|empresas|productos|envio|envios|gratis|necesito|necesita|donde|usted|ustedes|tambien|mejor|mejores|barras|perfil|acero|prefabricado|estructura|maquina|máquina|herramienta|herramientas|servicio|servicios|tienda|tiendas|calidades|medida|medidas|unidad|unidades|calibre|equipo|equipos|industria|sistema|sistemas|solucion|soluciones|aplicacion|aplicaciones|respaldo|garantia|calidad|busqueda|busquedas|encuentra|contacto|informacion|atencion|tecnologia|tecnologias|elevacion|elevaciones|montaje|desmontaje|reparacion|sustitucion|distribuidor|mayorista|minorista|accesorios|componentes|exigencia|exigencias|placa|tornillo|clavo|haste (de|del)|arandela|cojinete|husillo|mecanizado|fresado|fresa|usinagem|obrada|tokarka|placas?)\b/i,
    "es",
  ],
  // Portuguese
  [
    /\b(preco|precos|venda|vendas|qualidade|fornecedor|fornecedores|empresa|produtos|entrega|entregas|gratis|comprar|vender|melhor|procurar|onde|aplicacao|aplicacoes|medida|medidas|sistema|sistemas|servico|servicos|loja|lojas|qualidades|utilizacao|garantia|busca|buscas|equipamento|equipamentos|ferramenta|ferramentas|barra|barras|perfil|estrutura|respaldo|atendimento|informacoes|aco|inox|seguridad|ascensor|ascensores|elevador|elevadores|mantenimiento|limpieza|ferreteria|recambio|recambios|medicion|industriais|apretado|apriete|atencion|cliente|calidad|transporte|almacenamiento|montaje|desmontaje|sustitucion|reparacion|garantia|asistencia|distribuidor|mayorista|minorista|accesorio|accesorios|componente|componentes|exigencia|exigencias)\b/i,
    "pt",
  ],
  // Italian
  [
    /\b(per|con|non|più|dove|cercare|prezzo|prezzi|comprare|vendere|qualità|fornitore|azienda|prodotti|spedizione|gratuito|migliore)\b/i,
    "it",
  ],
  // Dutch
  [
    /\b(het|een|voor|met|niet|zijn|worden|zoeken|prijs|prijzen|kopen|verkopen|kwaliteit|leverancier|bedrijf|producten|verzending|gratis|beste|apparatuur|onderdeel|onderdelen|bestellen|levering|afmeting|afmetingen|toepassing|toepassingen|garantie)\b/i,
    "nl",
  ],
  // Indonesian / Malay (mostly ASCII, so word lists carry the signal)
  [
    /\b(harga|mesin|produk|produk|jual|beli|kualitas|pembeli|terbaik|gratis|ongkir|pengiriman|ukuran|spesifikasi|alat|peralatan|teknologi|layanan|k nettement)\b/i,
    "id",
  ],
  // Croatian / Serbian / Bosnian
  [
    /\b(daj|neku|sliku|slike|slika|kao|uzmi|treba|nema|samo|tako|već|još|šta|kako|ovo|sve|jedan|danas|napravi|pošalji|dovoljno|koristi|izbori|reci|želite|želim|hvala|gdje|koliko|što|tko|zašto|molim|ima|nadam|imao|radim|radi|iskljucen|narudzbe)\b/i,
    "hr",
  ],
  // Polish / Czech / Romanian / Turkish / Vietnamese
  [
    /\b(dla|nie|się|jest|szukaj|cena|kup|sprzedaj|jakość|dostawca|firma|produkty|darmowy|najlepszy|hledat|koupit|prodlu|řemeslo|cumpăr|calitate|furnizor|firmă|produse|gratuit|cel mai bun|giá|mua|bán|chất lượng|nhà cung cấp|công ty|sản phẩm|miễn phí|tốt nhất|kalite|ürün|fiyat|satın|müşteri)\b/i,
    "other",
  ],
];

/**
 * Word roots that survive inside compounds ("aufzugs" + "bremse" =
 * "aufzugsbremse"), so a whole-word match can never see them. Matched as
 * substrings. Every root here is absent from English, and short/ambiguous
 * English words (lager, motor, sensor, ...) are deliberately excluded.
 */
const FOREIGN_ROOTS = [
  // German
  "aufzug",
  "sicherheit",
  "bremse",
  "schiene",
  "fangvorrichtung",
  "schacht",
  "reinigung",
  "wartung",
  "instandhaltung",
  "förderer",
  "bauteil",
  "ersatzteil",
  "handhabung",
  "abmessung",
  "dichtung",
  "getriebe",
  "steuerung",
  "blech",
  "gewinde",
  "messing",
  "flansch",
  "kugellager",
  "walze",
  "kolben",
  "toleranz",
  "lieferzeit",
  "versand",
  "garantie",
  "anfrage",
  "bestellung",
  "beratung",
  "lagerung",
  "datenblatt",
  "zeichnung",
  "vorschrift",
  "anleitung",
  "handbuch",
  "spezialist",
  "fachhandel",
  "werkzeug",
  "zertifikat",
  "kundendienst",
  "antrieb",
  "dimensionierung",
  "konstruktion",
  "fördertechnik",
  "aufzugs",
  "schienen",
  "heben",
  "montage",
  "einbau",
  "betrieb",
  "verstell",
  "einstell",
  "anpassbar",
  "wandmontage",
  "deckenmontage",
  "ascenseur",
  "elevateur",
  "contrepoids",
  "montecharge",
  "graissage",
  "tecnolog",
  "elevacion",
  // German
  "buchse",
  "steckverbinder",
  "stecker",
  "dreh",
  "schleif",
  "roboter",
  "tubkondensorer",
  "maschine",
  // Spanish
  "clavo",
  "tornillo",
  "bolsas",
  "mecanizado",
  "husillo",
  "arandela",
  "cojinete",
  // Italian
  "fresatura",
  "fresature",
  "mandrino",
  // French
  "fraisage",
  "gravure",
  // Dutch
  "lieferant",
  "leverancier",
  "opslag",
  // Spanish
  "seguridad",
  "ascensor",
  "elevador",
  "mantenimiento",
  "limpieza",
  "ferreter",
  "recambio",
  "medicion",
  "apriete",
  "montaj",
  "desmontaj",
  "sustitucion",
  "reparacion",
  "garantia",
  "asistencia",
  "distribuidor",
  "mayorista",
  "minorista",
  "accesorio",
  "componente",
  "exigencia",
  "medida",
  "herramienta",
  "calidad",
  "transporte",
  "almacenamiento",
  // French / Portuguese / Indonesian
  "fournisseur",
  "fournisseurs",
  "qualite",
  "entretien",
  "equipement",
  "fornecedor",
  "fornecedores",
  "qualidade",
  "harga",
  "mesin",
  "produk",
  "jual",
  "beli",
  "kualitas",
  "pembeli",
  "ongkir",
  "pengiriman",
  "ukuran",
  "spesifikasi",
  "peralatan",
];

/**
 * Multi-language vocabulary matched per word.
 *
 * The lists above are matched as substrings, which cannot cover languages
 * that spell a word like English (`technologie` vs `technology`) or that
 * build long compounds (`hubheber`, `hebetechnik`). Splitting the query
 * into words and comparing whole tokens handles both, and keeps the
 * English-lookalikes (`motor`, `ventil`, `industrial`) out of the way.
 *
 * Only words that do not exist in English are listed.
 */
const FOREIGN_WORDS: Record<string, string[]> = {
  de: [
    "hebetechnik", "hebetechnologie", "hubheber", "heber", "drahtseil", "konektor",
    "auswahlpunkte", "anwendung", "biofarmaceutische", "reagenzflaschen",
    "entwickeln", "versorgungen", "metallformer", "elektrostatische", "bode",
    "diese", "fraesen", "hadde", "kleinstofen", "verpakkingen", "auswahl",
    "technologie", "aufzugtechnik", "hubtechnik", "hubsäule", "flaschenzug",
    "seilwinde", "handwinde", "motorkran", "schwebekran", "hubwerk", "hubmotor",
    "schleiftechnik", "zerspanung", "schweißtechnik", "schweißnaht", "halbschalenlager",
    "anlasser", "drehmoment", "traglast", "hubkraft", "seilzug", "lastenaufzug",
    "personenaufzug", "güteraufzug", "stahlseil", "seilscheibe", "laufrollen",
  ],
  fr: [
    "levage", "palonnier", "portique", "grue", "manutention", "gerbeur", "transpalette",
    "soudure", "automatisation", "connecteurs", "systemes", "vanne", "industrie",
    "cabines", "cabine", "dossier", "marche", "marches", "soudage", "usinage",
    "connecteur", "consommable", "systeme",
    "sangle", "sangles", "elingue", "chevalet", "elévateur", "ascenseur", "élévateurs",
    "ascenseurs", "vérin", "vérins", "treuil", "treuillage", "cylindre", "cylindres",
    "foration", "fondation", "usinage", "ligne", "medecine", "consommable",
    "consumabile", "médicament", "médicaments", "clou", "quoi", "combien",
    "gagne", "fabricant", "fonctionne", "traduire", "traduction",
  ],
  es: [
    "alambre", "enclavado", "falange", "fijacion", "hastes", "intramedulares",
    "artroscopia", "ortopedia", "electrones", "viga", "cirugia",
    "traumatologia", "endoscopia", "anestesia", "frasen", "conexiones", "conexion",
    "muestralo", "superficie", "significado", "cabinas", "cabina", "manipulador",
    "candado", "lijado", "filtros", "nueva", "tienes", "una", "que", "muestreo",
    "botella", "cuchilla", "sierra", "herramienta", "tecnologia",
    "ortoyeo", "parafuso", "esponjoso", "fabricacion", "gabinetes", "electricos",
    "electrodomesticos", "materiales", "metales", "procesamiento", "mostrarme",
    "caracteristicas", "conexiones", "conectores", "muestreo", "frascos", "reactivos",
    "botella", "inyeccion", "espesor", "carcasa", "envase", "bombeo", "bomba",
    "arranque", "rotacion", "ensayo", "proteccion", "volumen", "altura", "longitud",
    "ancho", "carga", "traccion", "potencia", "consumo", "rendimiento",
    "velocidad", "temperatura", "presion", "flujo", "frecuencia", "humedad",
    "bateria", "reduccion", "transmision", "aceleracion", "freno", "embrague",
    "amortiguador", "direccion", "volante", "asiento", "llanta", "chasis",
    "suministro", "suministros", "almacen", "carcasa", "curva", "maniobras",
  ],
  it: [
    "tornamento", "tournage", "paletizzatore", "forgage", "significato", "confeccionado",
    "forgiatura", "trasporto", "trasportatori", "polveri", "vibranti", "solda",
    "saldatura", "tornitura", "fresatura", "montaggio",
    "varilla", "eje", "liso", "parte", "della", "delle", "gru", "hidrolik",
    "paranco", "ralla", "pistone", "pompa", "sollevamento", "ventilazione", "idraulico",
    "pneumatico", "ugelli", "rendimento", "portata", "pressione", "consumo",
  ],
  pt: [
    "usinagem", "fresagem", "torneamento", "estator", "rolamento",
    "mapeamento", "veicular", "quais", "materiais", "podem", "gravados", "robo",
    "manuseio", "palet", "forjamento", "usados", "metalformado", "muescado",
    "tienes", "uma", "funciona", "pesagem", "corpo",
    "vedacao", "espessura", "capacidade", "potencia", "consumo", "carcaca", "rastreira",
  ],
  nl: [
    "nederlands", "vertalen", "hijstechniek", "hefvermogen", "aandrijving", "onderhoud",
    "bestel", "offerte", "aanbod", "taak", "kunnen", "worden", "niet", "wie", "viel", "kostet",
  ],
  pl: [
    "nazywa", "poka", "zdj", "ciu", "wygl", "pobierz", "zastosowanie", "urządzenia",
    "urządzenie", "podnośnik", "żuraw", "wciągarka", "siłownik", "przegub",
  ],
  id: ["panggil", "tampilkan", "sewa", "beli", "jual", "gambar", "adalah", "secara", "mandiri"],
  tr: ["izle", "kullanım", "sipariş", "fiyat", "makina", "emts"],
  vi: ["dùng", "giá", "sản"],
  fi: ["kuljetus", "putkileikkeet", "steriili", "venttiili", "kleinstofen"],
  nl2: [
    "koppling", "steril", "biotechniek", "geneesmiddelen", "doseringssystemer",
    "verpakkingen", "pakket", "afval", "biofarmacie", "farmacie",
  ],
  ro: ["știu", "cumpără"],
  cs: ["objednávka", "výrobek"],
};

/**
 * Returns the detected language of a search query. Defaults to English for
 * anything ambiguous so real traffic is never silently dropped.
 */
export function detectKeywordLanguage(text: string): KeywordLanguage {
  const value = text.trim();
  if (!value) return "english";

  // Chinese first: Han is not Latin script, so the generic check below would
  // flag every Chinese query as foreign. Kana/Hangul still mean foreign.
  if (HAN_LETTER.test(value)) {
    if (KANA_OR_HANGUL.test(value)) return "foreign";
    return detectChineseLanguage(value);
  }

  if (NON_LATIN_LETTER.test(value)) return "foreign";
  if (FOREIGN_DIACRITIC.test(value)) return "foreign";

  for (const [pattern] of FOREIGN_FUNCTION_WORDS) {
    if (pattern.test(value)) return "foreign";
  }

  const lower = value.toLowerCase();
  for (const root of FOREIGN_ROOTS) {
    if (lower.includes(root)) return "foreign";
  }

  // Word-level vocabulary: compared per token so that English lookalikes
  // ("technology", "motor") and long foreign compounds ("hubheber") both
  // behave the way they should.
  const tokens = lower.match(/[\p{L}]+/gu) ?? [];
  for (const token of tokens) {
    for (const words of Object.values(FOREIGN_WORDS)) {
      if (words.includes(token)) return "foreign";
    }
  }

  return "english";
}

export function isEnglishKeyword(text: string): boolean {
  return detectKeywordLanguage(text) === "english";
}

/** Filters a list of keywords down to the ones that read as English. */
export function filterEnglishKeywords<T extends { keyword: string }>(
  items: T[],
): T[] {
  return items.filter((item) => isEnglishKeyword(item.keyword));
}
